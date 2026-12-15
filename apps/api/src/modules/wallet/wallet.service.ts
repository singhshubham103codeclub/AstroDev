import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { Prisma, type Payment, type Wallet, type WalletTransaction } from '@prisma/client';
import { PaymentStatus, WalletTransactionType } from '@astrodev/types';
import { normalizePagination } from '@astrodev/utils';
import type { InitiateRechargeInput, VerifyPaymentInput } from '@astrodev/validations';
import { PrismaService } from '../../database/prisma.service';
import {
  PAYMENT_GATEWAY_PROVIDER,
  PaymentGatewayProvider,
} from '../../integrations/interfaces/providers.interface';
import { JobsService } from '../../jobs/jobs.module';

function isPrismaUniqueConstraintError(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    (err as { code?: unknown }).code === 'P2002'
  );
}

@Injectable()
export class WalletService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jobs: JobsService,
    @Inject(PAYMENT_GATEWAY_PROVIDER) private readonly gateway: PaymentGatewayProvider,
  ) {}

  async getWalletSummary(userId: string) {
    const wallet = await this.prisma.wallet.upsert({
      where: { userId },
      update: {},
      create: { userId, balancePaise: 0 },
    });

    const recentTransactions = await this.prisma.walletTransaction.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 15,
    });

    return {
      ...wallet,
      availablePaise: Math.max(0, wallet.balancePaise - wallet.lockedPaise),
      recentTransactions,
    };
  }

  async listTransactions(userId: string, page?: number, limit?: number) {
    const pg = normalizePagination(page, limit);
    const [items, total] = await Promise.all([
      this.prisma.walletTransaction.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        skip: pg.skip,
        take: pg.limit,
      }),
      this.prisma.walletTransaction.count({ where: { userId } }),
    ]);

    return {
      items,
      meta: {
        page: pg.page,
        limit: pg.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / pg.limit)),
      },
    };
  }

  private calculatePromoBonusPaise(amountPaise: number, promoCode?: string): number {
    if (promoCode?.toUpperCase() === 'VEDIC150' && amountPaise >= 49900) {
      return 15000;
    }
    if (amountPaise >= 20000 && promoCode?.toUpperCase() === 'WELCOME100') {
      return Math.min(20000, amountPaise);
    }
    return 0;
  }

  async initiateRecharge(userId: string, input: InitiateRechargeInput) {
    const amountPaise = input.amountInr * 100;
    const existing = await this.prisma.payment.findUnique({
      where: { idempotencyKey: input.idempotencyKey },
    });
    if (existing) {
      if (existing.userId !== userId || existing.amountPaise !== amountPaise) {
        throw new ConflictException({
          code: 'IDEMPOTENCY_KEY_CONFLICT',
          message: 'Idempotency key already used for a different payment request.',
        });
      }
      return existing;
    }

    const bonusPaise = this.calculatePromoBonusPaise(amountPaise, input.promoCode);
    const gatewayOrder = await this.gateway.createOrder({
      amountPaise,
      currency: 'INR',
      receipt: `rcpt_${Date.now()}`,
      notes: { userId, promoCode: input.promoCode ?? '' },
    });

    try {
      return await this.prisma.payment.create({
        data: {
          userId,
          provider: gatewayOrder.provider,
          gatewayOrderId: gatewayOrder.gatewayOrderId,
          amountPaise,
          bonusPaise,
          paymentMethod: input.paymentMethod,
          idempotencyKey: input.idempotencyKey,
          status: PaymentStatus.INITIATED,
          metadata: gatewayOrder.checkoutConfig as Prisma.InputJsonValue,
        },
      });
    } catch (err) {
      if (isPrismaUniqueConstraintError(err)) {
        const concurrent = await this.prisma.payment.findUnique({
          where: { idempotencyKey: input.idempotencyKey },
        });
        if (concurrent && concurrent.userId === userId && concurrent.amountPaise === amountPaise) {
          return concurrent;
        }
        throw new ConflictException({
          code: 'IDEMPOTENCY_KEY_CONFLICT',
          message: 'Idempotency key conflict during concurrent payment initiation.',
        });
      }
      throw err;
    }
  }

  private async capturePaymentInTx(
    tx: Prisma.TransactionClient,
    payment: Payment,
    gatewayPaymentId: string | undefined,
    source: 'PAYMENT' | 'PAYMENT_WEBHOOK',
  ): Promise<{ payment: Payment; wallet: Wallet; idempotentReplay: boolean }> {
    const transitioned = await tx.payment.updateMany({
      where: {
        id: payment.id,
        status: { in: [PaymentStatus.INITIATED, PaymentStatus.AUTHORIZED] },
      },
      data: {
        status: PaymentStatus.CAPTURED,
        gatewayPaymentId: gatewayPaymentId ?? payment.gatewayPaymentId,
        verifiedAt: new Date(),
      },
    });

    if (transitioned.count === 0) {
      const current = await tx.payment.findUniqueOrThrow({ where: { id: payment.id } });
      if (current.status === PaymentStatus.CAPTURED) {
        const wallet = await tx.wallet.upsert({
          where: { userId: payment.userId },
          update: {},
          create: { userId: payment.userId, balancePaise: 0 },
        });
        return { payment: current, wallet, idempotentReplay: true };
      }
      throw new BadRequestException({
        code: 'PAYMENT_NOT_CAPTURABLE',
        message: `Payment in status ${current.status} cannot be captured.`,
      });
    }

    await tx.wallet.upsert({
      where: { userId: payment.userId },
      update: {},
      create: { userId: payment.userId, balancePaise: 0 },
    });

    const creditTotal = payment.amountPaise + payment.bonusPaise;
    const updatedWallet = await tx.wallet.update({
      where: { userId: payment.userId },
      data: { balancePaise: { increment: creditTotal } },
    });

    const balanceBefore = updatedWallet.balancePaise - creditTotal;
    const afterMainBalance = balanceBefore + payment.amountPaise;

    await tx.walletTransaction.create({
      data: {
        walletId: updatedWallet.id,
        userId: payment.userId,
        type: WalletTransactionType.RECHARGE_CREDIT,
        amountPaise: payment.amountPaise,
        balanceAfterPaise: afterMainBalance,
        referenceType: source,
        referenceId: payment.id,
        description:
          source === 'PAYMENT_WEBHOOK'
            ? `Dakshina Wallet Recharge (Webhook Verified)`
            : `Dakshina Wallet Recharge (${payment.paymentMethod})`,
        idempotencyKey: `pay_credit_${payment.id}`,
      },
    });

    if (payment.bonusPaise > 0) {
      await tx.walletTransaction.create({
        data: {
          walletId: updatedWallet.id,
          userId: payment.userId,
          type: WalletTransactionType.PROMO_BONUS,
          amountPaise: payment.bonusPaise,
          balanceAfterPaise: updatedWallet.balancePaise,
          referenceType: source,
          referenceId: payment.id,
          description: 'Vedic Sanctuary Cashback Bonus',
          idempotencyKey: `pay_bonus_${payment.id}`,
        },
      });
    }

    const updatedPayment = await tx.payment.findUniqueOrThrow({ where: { id: payment.id } });
    return { payment: updatedPayment, wallet: updatedWallet, idempotentReplay: false };
  }

  async verifyAndCaptureRecharge(userId: string, input: VerifyPaymentInput) {
    const isAuthentic = this.gateway.verifyPaymentSignature({
      gatewayOrderId: input.gatewayOrderId,
      gatewayPaymentId: input.gatewayPaymentId,
      gatewaySignature: input.gatewaySignature,
    });

    if (!isAuthentic) {
      throw new UnauthorizedException({
        code: 'PAYMENT_SIGNATURE_INVALID',
        message: 'Payment signature verification failed. Wallet was not credited.',
      });
    }

    const result = await this.prisma.$transaction(async (tx) => {
      const payment = await tx.payment.findFirst({
        where: {
          id: input.paymentId,
          userId,
          gatewayOrderId: input.gatewayOrderId,
        },
      });
      if (!payment) {
        throw new NotFoundException({ code: 'PAYMENT_NOT_FOUND', message: 'Payment order not found' });
      }

      return this.capturePaymentInTx(tx, payment, input.gatewayPaymentId, 'PAYMENT');
    });

    if (!result.idempotentReplay) {
      await this.jobs.enqueuePaymentReconciliation(result.payment.id);
    }
    return result;
  }

  async processWebhook(
    provider: string,
    rawBody: string,
    signature: string,
    payload: { eventId?: string; eventType?: string; gatewayOrderId?: string; gatewayPaymentId?: string },
  ) {
    if (!this.gateway.verifyWebhookSignature(rawBody, signature)) {
      throw new UnauthorizedException({
        code: 'WEBHOOK_SIGNATURE_INVALID',
        message: 'Invalid webhook HMAC signature',
      });
    }

    const eventId = payload.eventId?.trim();
    if (!eventId) {
      throw new BadRequestException({
        code: 'WEBHOOK_EVENT_ID_REQUIRED',
        message: 'Webhook payload must include a stable eventId for idempotency.',
      });
    }

    try {
      const outcome = await this.prisma.$transaction(async (tx) => {
        const existingEvent = await tx.paymentWebhookEvent.findUnique({ where: { eventId } });
        if (existingEvent) {
          return { processed: true, idempotentReplay: true };
        }

        const payment = payload.gatewayOrderId
          ? await tx.payment.findUnique({ where: { gatewayOrderId: payload.gatewayOrderId } })
          : null;

        await tx.paymentWebhookEvent.create({
          data: {
            paymentId: payment?.id,
            provider,
            eventId,
            eventType: payload.eventType ?? 'payment.captured',
            signature,
            payload: payload as Prisma.InputJsonValue,
            processedAt: new Date(),
            status: 'PROCESSED',
          },
        });

        if (payment && payload.eventType === 'payment.captured') {
          await this.capturePaymentInTx(tx, payment, payload.gatewayPaymentId, 'PAYMENT_WEBHOOK');
        }

        return { processed: true, idempotentReplay: false };
      });
      return outcome;
    } catch (err) {
      if (isPrismaUniqueConstraintError(err)) {
        return { processed: true, idempotentReplay: true };
      }
      throw err;
    }
  }

  async holdBalanceInTx(
    tx: Prisma.TransactionClient,
    userId: string,
    amountPaise: number,
    bookingId: string,
    description: string,
  ): Promise<WalletTransaction | null> {
    if (amountPaise < 0 || !Number.isInteger(amountPaise)) {
      throw new BadRequestException({ code: 'INVALID_AMOUNT', message: 'Hold amount must be a non-negative integer' });
    }
    if (amountPaise === 0) return null;

    const idempotencyKey = `booking_hold_${bookingId}`;
    const existing = await tx.walletTransaction.findUnique({ where: { idempotencyKey } });
    if (existing) return existing;

    await tx.wallet.upsert({
      where: { userId },
      update: {},
      create: { userId, balancePaise: 0, lockedPaise: 0 },
    });

    const affected = await tx.$executeRaw`
      UPDATE wallets
      SET locked_paise = locked_paise + ${amountPaise}, updated_at = NOW()
      WHERE user_id = ${userId}
        AND (balance_paise - locked_paise) >= ${amountPaise}
    `;

    if (affected === 0) {
      throw new BadRequestException({
        code: 'INSUFFICIENT_WALLET_BALANCE',
        message: `Minimum ₹${Math.ceil(amountPaise / 100)} available wallet balance required for this booking.`,
      });
    }

    const wallet = await tx.wallet.findUniqueOrThrow({ where: { userId } });
    return tx.walletTransaction.create({
      data: {
        walletId: wallet.id,
        userId,
        type: WalletTransactionType.BOOKING_HOLD,
        amountPaise: 0,
        balanceAfterPaise: wallet.balancePaise,
        referenceType: 'BOOKING',
        referenceId: bookingId,
        description: `${description} (Hold ₹${(amountPaise / 100).toFixed(2)})`,
        idempotencyKey,
      },
    });
  }

  async releaseHoldInTx(
    tx: Prisma.TransactionClient,
    userId: string,
    holdPaise: number,
    bookingId: string,
    description: string,
  ): Promise<WalletTransaction | null> {
    if (holdPaise <= 0) return null;

    const releaseKey = `booking_release_${bookingId}`;
    const existingRelease = await tx.walletTransaction.findUnique({ where: { idempotencyKey: releaseKey } });
    if (existingRelease) return existingRelease;

    const existingHold = await tx.walletTransaction.findUnique({
      where: { idempotencyKey: `booking_hold_${bookingId}` },
    });
    if (!existingHold) return null;

    await tx.$executeRaw`
      UPDATE wallets
      SET locked_paise = GREATEST(0, locked_paise - ${holdPaise}), updated_at = NOW()
      WHERE user_id = ${userId}
    `;

    const wallet = await tx.wallet.findUniqueOrThrow({ where: { userId } });
    return tx.walletTransaction.create({
      data: {
        walletId: wallet.id,
        userId,
        type: WalletTransactionType.BOOKING_RELEASE,
        amountPaise: 0,
        balanceAfterPaise: wallet.balancePaise,
        referenceType: 'BOOKING',
        referenceId: bookingId,
        description: `${description} (Released ₹${(holdPaise / 100).toFixed(2)})`,
        idempotencyKey: releaseKey,
      },
    });
  }

  async settleConsultationInTx(
    tx: Prisma.TransactionClient,
    userId: string,
    holdPaise: number,
    requestedChargePaise: number,
    sessionId: string,
    bookingId: string,
    description: string,
  ): Promise<{ actualChargedPaise: number; transaction: WalletTransaction | null }> {
    const billKey = `consult_bill_${sessionId}`;
    const existingBill = await tx.walletTransaction.findUnique({ where: { idempotencyKey: billKey } });
    if (existingBill) {
      return {
        actualChargedPaise: Math.abs(existingBill.amountPaise),
        transaction: existingBill,
      };
    }

    // Ensure wallet exists before locking/updating
    await tx.wallet.upsert({
      where: { userId },
      update: {},
      create: { userId, balancePaise: 0, lockedPaise: 0 },
    });

    // Release booking hold atomically first (also acquires row lock on wallet in Postgres)
    if (holdPaise > 0) {
      const existingHold = await tx.walletTransaction.findUnique({
        where: { idempotencyKey: `booking_hold_${bookingId}` },
      });
      const existingRelease = await tx.walletTransaction.findUnique({
        where: { idempotencyKey: `booking_release_${bookingId}` },
      });
      if (existingHold && !existingRelease) {
        await tx.$executeRaw`
          UPDATE wallets
          SET locked_paise = GREATEST(0, locked_paise - ${holdPaise}), updated_at = NOW()
          WHERE user_id = ${userId}
        `;
      }
    }

    const wallet = await tx.wallet.findUniqueOrThrow({ where: { userId } });
    const available = Math.max(0, wallet.balancePaise - wallet.lockedPaise);
    const debitAmount = Math.max(0, Math.min(requestedChargePaise, available));

    if (debitAmount === 0) {
      return { actualChargedPaise: 0, transaction: null };
    }

    const affected = await tx.$executeRaw`
      UPDATE wallets
      SET balance_paise = balance_paise - ${debitAmount}, updated_at = NOW()
      WHERE user_id = ${userId}
        AND (balance_paise - locked_paise) >= ${debitAmount}
    `;

    if (affected === 0) {
      throw new BadRequestException({
        code: 'INSUFFICIENT_WALLET_BALANCE',
        message: 'Insufficient available wallet balance to settle consultation.',
      });
    }

    const updatedWallet = await tx.wallet.findUniqueOrThrow({ where: { userId } });
    const transaction = await tx.walletTransaction.create({
      data: {
        walletId: updatedWallet.id,
        userId,
        type: WalletTransactionType.CONSULTATION_DEBIT,
        amountPaise: -debitAmount,
        balanceAfterPaise: updatedWallet.balancePaise,
        referenceType: 'CONSULTATION_SESSION',
        referenceId: sessionId,
        description,
        idempotencyKey: billKey,
      },
    });

    return { actualChargedPaise: debitAmount, transaction };
  }

  async debitWalletInTx(
    tx: Prisma.TransactionClient,
    userId: string,
    amountPaise: number,
    type: WalletTransactionType,
    referenceType: string,
    referenceId: string,
    description: string,
    idempotencyKey?: string,
  ): Promise<WalletTransaction | null> {
    if (amountPaise < 0 || !Number.isInteger(amountPaise)) {
      throw new BadRequestException({ code: 'INVALID_AMOUNT', message: 'Debit amount must be a non-negative integer' });
    }
    if (amountPaise === 0) return null;

    if (idempotencyKey) {
      const dup = await tx.walletTransaction.findUnique({ where: { idempotencyKey } });
      if (dup) return dup;
    }

    const affected = await tx.$executeRaw`
      UPDATE wallets
      SET balance_paise = balance_paise - ${amountPaise}, updated_at = NOW()
      WHERE user_id = ${userId}
        AND (balance_paise - locked_paise) >= ${amountPaise}
    `;

    if (affected === 0) {
      throw new BadRequestException({
        code: 'INSUFFICIENT_WALLET_BALANCE',
        message: 'Insufficient available wallet balance for this transaction.',
      });
    }

    const wallet = await tx.wallet.findUniqueOrThrow({ where: { userId } });
    return tx.walletTransaction.create({
      data: {
        walletId: wallet.id,
        userId,
        type,
        amountPaise: -amountPaise,
        balanceAfterPaise: wallet.balancePaise,
        referenceType,
        referenceId,
        description,
        idempotencyKey,
      },
    });
  }

  async debitWalletAtomic(
    userId: string,
    amountPaise: number,
    type: WalletTransactionType,
    referenceType: string,
    referenceId: string,
    description: string,
    idempotencyKey?: string,
  ) {
    if (amountPaise < 0 || !Number.isInteger(amountPaise)) {
      throw new BadRequestException({ code: 'INVALID_AMOUNT', message: 'Debit amount must be a non-negative integer' });
    }
    if (amountPaise === 0) return null;

    return this.prisma.$transaction((tx) =>
      this.debitWalletInTx(
        tx,
        userId,
        amountPaise,
        type,
        referenceType,
        referenceId,
        description,
        idempotencyKey,
      ),
    );
  }
}
