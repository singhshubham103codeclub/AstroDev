import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { PaymentStatus, WalletTransactionType } from '@astrodev/types';
import { normalizePagination } from '@astrodev/utils';
import type { InitiateRechargeInput, VerifyPaymentInput } from '@astrodev/validations';
import { PrismaService } from '../../database/prisma.service';
import {
  PAYMENT_GATEWAY_PROVIDER,
  PaymentGatewayProvider,
} from '../../integrations/interfaces/providers.interface';
import { JobsService } from '../../jobs/jobs.module';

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
    const existing = await this.prisma.payment.findUnique({
      where: { idempotencyKey: input.idempotencyKey },
    });
    if (existing) {
      return existing;
    }

    const amountPaise = input.amountInr * 100;
    const bonusPaise = this.calculatePromoBonusPaise(amountPaise, input.promoCode);
    const gatewayOrder = await this.gateway.createOrder({
      amountPaise,
      currency: 'INR',
      receipt: `rcpt_${Date.now()}`,
      notes: { userId, promoCode: input.promoCode ?? '' },
    });

    return this.prisma.payment.create({
      data: {
        userId,
        provider: gatewayOrder.provider,
        gatewayOrderId: gatewayOrder.gatewayOrderId,
        amountPaise,
        bonusPaise,
        paymentMethod: input.paymentMethod,
        idempotencyKey: input.idempotencyKey,
        status: PaymentStatus.INITIATED,
        metadata: gatewayOrder.checkoutConfig as object,
      },
    });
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
      if (payment.status === PaymentStatus.CAPTURED) {
        const wallet = await tx.wallet.findUniqueOrThrow({ where: { userId } });
        return { payment, wallet, idempotentReplay: true };
      }

      const wallet = await tx.wallet.upsert({
        where: { userId },
        update: {},
        create: { userId, balancePaise: 0 },
      });

      const creditTotal = payment.amountPaise + payment.bonusPaise;
      const updatedWallet = await tx.wallet.update({
        where: { id: wallet.id },
        data: { balancePaise: { increment: creditTotal } },
      });

      const afterMainBalance = wallet.balancePaise + payment.amountPaise;
      await tx.walletTransaction.create({
        data: {
          walletId: wallet.id,
          userId,
          type: WalletTransactionType.RECHARGE_CREDIT,
          amountPaise: payment.amountPaise,
          balanceAfterPaise: afterMainBalance,
          referenceType: 'PAYMENT',
          referenceId: payment.id,
          description: `Dakshina Wallet Recharge (${payment.paymentMethod})`,
          idempotencyKey: `pay_credit_${payment.id}`,
        },
      });

      if (payment.bonusPaise > 0) {
        await tx.walletTransaction.create({
          data: {
            walletId: wallet.id,
            userId,
            type: WalletTransactionType.PROMO_BONUS,
            amountPaise: payment.bonusPaise,
            balanceAfterPaise: updatedWallet.balancePaise,
            referenceType: 'PAYMENT',
            referenceId: payment.id,
            description: 'Vedic Sanctuary Cashback Bonus',
            idempotencyKey: `pay_bonus_${payment.id}`,
          },
        });
      }

      const updatedPayment = await tx.payment.update({
        where: { id: payment.id },
        data: {
          status: PaymentStatus.CAPTURED,
          gatewayPaymentId: input.gatewayPaymentId,
          verifiedAt: new Date(),
        },
      });

      return { payment: updatedPayment, wallet: updatedWallet, idempotentReplay: false };
    });

    await this.jobs.enqueuePaymentReconciliation(result.payment.id);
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

    const eventId = payload.eventId ?? `evt_${Date.now()}`;
    const existingEvent = await this.prisma.paymentWebhookEvent.findUnique({ where: { eventId } });
    if (existingEvent) {
      return { processed: true, idempotentReplay: true };
    }

    await this.prisma.$transaction(async (tx) => {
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
          payload: payload as object,
          processedAt: new Date(),
          status: 'PROCESSED',
        },
      });

      if (payment && payment.status !== PaymentStatus.CAPTURED && payload.eventType === 'payment.captured') {
        const wallet = await tx.wallet.upsert({
          where: { userId: payment.userId },
          update: {},
          create: { userId: payment.userId, balancePaise: 0 },
        });
        const total = payment.amountPaise + payment.bonusPaise;
        const updatedWallet = await tx.wallet.update({
          where: { id: wallet.id },
          data: { balancePaise: { increment: total } },
        });
        await tx.walletTransaction.create({
          data: {
            walletId: wallet.id,
            userId: payment.userId,
            type: WalletTransactionType.RECHARGE_CREDIT,
            amountPaise: total,
            balanceAfterPaise: updatedWallet.balancePaise,
            referenceType: 'PAYMENT_WEBHOOK',
            referenceId: payment.id,
            description: 'Dakshina Wallet Recharge (Webhook Verified)',
            idempotencyKey: `webhook_credit_${payment.id}`,
          },
        });
        await tx.payment.update({
          where: { id: payment.id },
          data: {
            status: PaymentStatus.CAPTURED,
            gatewayPaymentId: payload.gatewayPaymentId ?? payment.gatewayPaymentId,
            verifiedAt: new Date(),
          },
        });
      }
    });

    return { processed: true, idempotentReplay: false };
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
    if (amountPaise < 0) {
      throw new BadRequestException({ code: 'INVALID_AMOUNT', message: 'Debit amount must be positive' });
    }
    if (amountPaise === 0) return null;

    return this.prisma.$transaction(async (tx) => {
      if (idempotencyKey) {
        const dup = await tx.walletTransaction.findUnique({ where: { idempotencyKey } });
        if (dup) return dup;
      }

      const updated = await tx.wallet.updateMany({
        where: { userId, balancePaise: { gte: amountPaise } },
        data: { balancePaise: { decrement: amountPaise } },
      });
      if (updated.count === 0) {
        throw new BadRequestException({
          code: 'INSUFFICIENT_WALLET_BALANCE',
          message: 'Insufficient wallet balance for this transaction.',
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
    });
  }
}
