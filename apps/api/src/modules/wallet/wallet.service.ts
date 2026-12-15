import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import {
  Prisma,
  type Payment,
  type PromoCode,
  type Wallet,
  type WalletTransaction,
} from '@prisma/client';
import {
  PaymentStatus,
  PromoBonusType,
  WalletTransactionType,
  type AutoRechargeExecutionStatus,
  type PublicPromoSummary,
  type WalletPolicySummary,
} from '@astrodev/types';
import { normalizePagination } from '@astrodev/utils';
import type {
  AutoRechargeConfigInput,
  InitiateRechargeInput,
  VerifyPaymentInput,
  WalletTransactionsQueryInput,
} from '@astrodev/validations';
import { PrismaService } from '../../database/prisma.service';
import {
  PAYMENT_GATEWAY_PROVIDER,
  PaymentGatewayProvider,
} from '../../integrations/interfaces/providers.interface';
import { JobsService } from '../../jobs/jobs.module';

const DEFAULT_MIN_RECHARGE_INR = 199;
const ACTIVE_PAYMENT_STATUSES_FOR_PROMO = [
  PaymentStatus.INITIATED,
  PaymentStatus.AUTHORIZED,
  PaymentStatus.CAPTURED,
  PaymentStatus.PARTIALLY_REFUNDED,
  PaymentStatus.REFUNDED,
];

function isPrismaUniqueConstraintError(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    (err as { code?: unknown }).code === 'P2002'
  );
}

function getAutoRechargeExecutionState(): {
  executionAvailable: boolean;
  executionStatus: AutoRechargeExecutionStatus;
} {
  // No off-session recurring mandate (UPI Autopay / Razorpay Subscriptions) is configured yet.
  return {
    executionAvailable: false,
    executionStatus: 'PREFERENCE_ONLY_UNCONFIGURED',
  };
}

function computePromoBonusPaise(amountPaise: number, promo: Pick<PromoCode, 'bonusType' | 'bonusValue' | 'maxBonusPaise'>): number {
  const rawBonus =
    promo.bonusType === PromoBonusType.FLAT
      ? promo.bonusValue
      : Math.floor((amountPaise * promo.bonusValue) / 100);
  if (promo.maxBonusPaise !== null && promo.maxBonusPaise !== undefined) {
    return Math.max(0, Math.min(rawBonus, promo.maxBonusPaise));
  }
  return Math.max(0, rawBonus);
}

@Injectable()
export class WalletService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jobs: JobsService,
    @Inject(PAYMENT_GATEWAY_PROVIDER) private readonly gateway: PaymentGatewayProvider,
  ) {}

  async getWalletPolicy(): Promise<WalletPolicySummary> {
    const setting = this.prisma.platformSetting
      ? await this.prisma.platformSetting.findUnique({ where: { id: 'global' } })
      : null;
    const minRechargeInr = setting?.minRechargeInr ?? DEFAULT_MIN_RECHARGE_INR;
    const now = new Date();
    const promoRows = this.prisma.promoCode
      ? await this.prisma.promoCode.findMany({
          where: {
            isActive: true,
            OR: [{ validUntil: null }, { validUntil: { gt: now } }],
          },
          orderBy: { minAmountPaise: 'asc' },
        })
      : [];

    const activePromos: PublicPromoSummary[] = promoRows.map((p) => ({
      code: p.code,
      minAmountPaise: p.minAmountPaise,
      bonusType: p.bonusType as PromoBonusType,
      bonusValue: p.bonusValue,
      maxBonusPaise: p.maxBonusPaise,
      description: p.description,
    }));

    return { minRechargeInr, activePromos };
  }

  async getWalletSummary(userId: string) {
    const [wallet, recentTransactions, policy] = await Promise.all([
      this.prisma.wallet.upsert({
        where: { userId },
        update: {},
        create: { userId, balancePaise: 0 },
      }),
      this.prisma.walletTransaction.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        take: 15,
      }),
      this.getWalletPolicy(),
    ]);

    return {
      ...wallet,
      availablePaise: Math.max(0, wallet.balancePaise - wallet.lockedPaise),
      recentTransactions,
      policy,
    };
  }

  async listTransactions(
    userId: string,
    pageOrQuery?: number | WalletTransactionsQueryInput,
    limitArg?: number,
  ) {
    const query: WalletTransactionsQueryInput =
      typeof pageOrQuery === 'object' && pageOrQuery !== null
        ? pageOrQuery
        : { page: pageOrQuery ?? 1, limit: limitArg ?? 20 };

    const pg = normalizePagination(query.page, query.limit);
    const where: Prisma.WalletTransactionWhereInput = { userId };

    if (query.type) {
      where.type = query.type;
    } else if (query.filter === 'REFUND') {
      where.type = WalletTransactionType.REFUND_CREDIT;
    } else if (query.filter === 'CREDIT') {
      where.amountPaise = { gt: 0 };
      where.type = { not: WalletTransactionType.REFUND_CREDIT };
    } else if (query.filter === 'DEBIT') {
      where.amountPaise = { lt: 0 };
    }

    const [items, total] = await Promise.all([
      this.prisma.walletTransaction.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: pg.skip,
        take: pg.limit,
      }),
      this.prisma.walletTransaction.count({ where }),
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

  async getAutoRechargeConfig(userId: string) {
    const [config, setting] = await Promise.all([
      this.prisma.autoRechargeConfig.findUnique({ where: { userId } }),
      this.prisma.platformSetting.findUnique({ where: { id: 'global' } }),
    ]);
    const minRechargeInr = setting?.minRechargeInr ?? DEFAULT_MIN_RECHARGE_INR;
    const defaultTopupInr = Math.max(minRechargeInr, 499);
    const thresholdPaise = config?.thresholdPaise ?? 10000;
    const topupPaise = config?.topupPaise ?? defaultTopupInr * 100;
    const paymentMethod = (config?.paymentMethod === 'CARD' ? 'CARD' : 'UPI') as 'UPI' | 'CARD';

    return {
      enabled: config?.enabled ?? false,
      thresholdInr: Math.round(thresholdPaise / 100),
      topupInr: Math.round(topupPaise / 100),
      thresholdPaise,
      topupPaise,
      paymentMethod,
      ...getAutoRechargeExecutionState(),
      updatedAt: (config?.updatedAt ?? new Date(0)).toISOString(),
    };
  }

  async updateAutoRechargeConfig(userId: string, input: AutoRechargeConfigInput) {
    const setting = await this.prisma.platformSetting.findUnique({ where: { id: 'global' } });
    const minRechargeInr = setting?.minRechargeInr ?? DEFAULT_MIN_RECHARGE_INR;
    if (input.topupInr < minRechargeInr) {
      throw new BadRequestException({
        code: 'RECHARGE_BELOW_MINIMUM',
        message: `Auto-recharge top-up must be at least ₹${minRechargeInr} per platform policy.`,
      });
    }

    const thresholdPaise = input.thresholdInr * 100;
    const topupPaise = input.topupInr * 100;
    const saved = await this.prisma.autoRechargeConfig.upsert({
      where: { userId },
      update: {
        enabled: input.enabled,
        thresholdPaise,
        topupPaise,
        paymentMethod: input.paymentMethod,
      },
      create: {
        userId,
        enabled: input.enabled,
        thresholdPaise,
        topupPaise,
        paymentMethod: input.paymentMethod,
      },
    });

    return {
      enabled: saved.enabled,
      thresholdInr: Math.round(saved.thresholdPaise / 100),
      topupInr: Math.round(saved.topupPaise / 100),
      thresholdPaise: saved.thresholdPaise,
      topupPaise: saved.topupPaise,
      paymentMethod: (saved.paymentMethod === 'CARD' ? 'CARD' : 'UPI') as 'UPI' | 'CARD',
      ...getAutoRechargeExecutionState(),
      updatedAt: saved.updatedAt.toISOString(),
    };
  }

  private async validateAndComputePromoBonus(
    db: Prisma.TransactionClient | PrismaService,
    userId: string,
    amountPaise: number,
    normalizedPromoCode: string,
  ): Promise<{ promoCode: string; bonusPaise: number }> {
    const promo = await db.promoCode.findUnique({ where: { code: normalizedPromoCode } });
    if (!promo || !promo.isActive) {
      throw new BadRequestException({
        code: 'PROMO_INVALID',
        message: `Promo code "${normalizedPromoCode}" is invalid or inactive.`,
      });
    }

    if (promo.validUntil && promo.validUntil.getTime() <= Date.now()) {
      throw new BadRequestException({
        code: 'PROMO_EXPIRED',
        message: `Promo code "${promo.code}" has expired.`,
      });
    }

    if (amountPaise < promo.minAmountPaise) {
      throw new BadRequestException({
        code: 'PROMO_MIN_AMOUNT_NOT_MET',
        message: `Promo code "${promo.code}" requires a minimum recharge of ₹${Math.ceil(promo.minAmountPaise / 100)}.`,
      });
    }

    if (promo.maxRedemptions !== null && promo.maxRedemptions !== undefined) {
      const usedCount = await db.payment.count({
        where: {
          promoCode: promo.code,
          status: { in: ACTIVE_PAYMENT_STATUSES_FOR_PROMO },
        },
      });
      if (usedCount >= promo.maxRedemptions) {
        throw new BadRequestException({
          code: 'PROMO_REDEMPTION_LIMIT_REACHED',
          message: `Promo code "${promo.code}" has reached its maximum redemption limit.`,
        });
      }
    }

    const userAlreadyRedeemed = await db.payment.findFirst({
      where: {
        userId,
        promoCode: promo.code,
        status: { in: ACTIVE_PAYMENT_STATUSES_FOR_PROMO },
      },
      select: { id: true },
    });
    if (userAlreadyRedeemed) {
      throw new ConflictException({
        code: 'PROMO_ALREADY_REDEEMED',
        message: `Promo code "${promo.code}" has already been used on your account.`,
      });
    }

    return {
      promoCode: promo.code,
      bonusPaise: computePromoBonusPaise(amountPaise, promo),
    };
  }

  private assertInitiationMatchesInput(
    existing: Payment,
    userId: string,
    amountPaise: number,
    paymentMethod: string,
    normalizedPromoCode: string | null,
  ): void {
    const existingPromo = existing.promoCode ?? null;
    if (
      existing.userId !== userId ||
      existing.amountPaise !== amountPaise ||
      existing.paymentMethod !== paymentMethod ||
      existingPromo !== normalizedPromoCode
    ) {
      throw new ConflictException({
        code: 'IDEMPOTENCY_KEY_CONFLICT',
        message: 'Idempotency key already used for a different payment request.',
      });
    }
  }

  async initiateRecharge(userId: string, input: InitiateRechargeInput) {
    const amountPaise = input.amountInr * 100;
    const normalizedPromo = input.promoCode?.trim().toUpperCase() ?? null;

    const existing = await this.prisma.payment.findUnique({
      where: { idempotencyKey: input.idempotencyKey },
    });
    if (existing) {
      this.assertInitiationMatchesInput(
        existing,
        userId,
        amountPaise,
        input.paymentMethod,
        normalizedPromo,
      );
      return existing;
    }

    const setting = await this.prisma.platformSetting.findUnique({ where: { id: 'global' } });
    const minRechargeInr = setting?.minRechargeInr ?? DEFAULT_MIN_RECHARGE_INR;
    if (input.amountInr < minRechargeInr) {
      throw new BadRequestException({
        code: 'RECHARGE_BELOW_MINIMUM',
        message: `Minimum recharge amount is ₹${minRechargeInr}.`,
      });
    }

    let approvedPromoCode: string | null = null;
    let bonusPaise = 0;
    if (normalizedPromo) {
      const evaluated = await this.validateAndComputePromoBonus(
        this.prisma,
        userId,
        amountPaise,
        normalizedPromo,
      );
      approvedPromoCode = evaluated.promoCode;
      bonusPaise = evaluated.bonusPaise;
    }

    const gatewayOrder = await this.gateway.createOrder({
      amountPaise,
      currency: 'INR',
      receipt: `rcpt_${Date.now()}`,
      notes: { userId, ...(approvedPromoCode ? { promoCode: approvedPromoCode } : {}) },
    });

    try {
      return await this.prisma.$transaction(async (tx) => {
        const insideExisting = await tx.payment.findUnique({
          where: { idempotencyKey: input.idempotencyKey },
        });
        if (insideExisting) {
          this.assertInitiationMatchesInput(
            insideExisting,
            userId,
            amountPaise,
            input.paymentMethod,
            normalizedPromo,
          );
          return insideExisting;
        }

        if (approvedPromoCode) {
          const revalidated = await this.validateAndComputePromoBonus(
            tx,
            userId,
            amountPaise,
            approvedPromoCode,
          );
          bonusPaise = revalidated.bonusPaise;
        }

        return tx.payment.create({
          data: {
            userId,
            provider: gatewayOrder.provider,
            gatewayOrderId: gatewayOrder.gatewayOrderId,
            amountPaise,
            bonusPaise,
            promoCode: approvedPromoCode,
            paymentMethod: input.paymentMethod,
            idempotencyKey: input.idempotencyKey,
            status: PaymentStatus.INITIATED,
            metadata: {
              checkoutConfig: gatewayOrder.checkoutConfig,
            } as Prisma.InputJsonValue,
          },
        });
      });
    } catch (err) {
      if (isPrismaUniqueConstraintError(err)) {
        const concurrent = await this.prisma.payment.findUnique({
          where: { idempotencyKey: input.idempotencyKey },
        });
        if (concurrent) {
          this.assertInitiationMatchesInput(
            concurrent,
            userId,
            amountPaise,
            input.paymentMethod,
            normalizedPromo,
          );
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

    const ownedPayment = await this.prisma.payment.findFirst({
      where: {
        id: input.paymentId,
        userId,
        gatewayOrderId: input.gatewayOrderId,
      },
    });
    if (!ownedPayment) {
      throw new NotFoundException({ code: 'PAYMENT_NOT_FOUND', message: 'Payment order not found' });
    }

    if (ownedPayment.status === PaymentStatus.CAPTURED) {
      if (ownedPayment.gatewayPaymentId && ownedPayment.gatewayPaymentId !== input.gatewayPaymentId) {
        throw new ConflictException({
          code: 'PAYMENT_MISMATCH',
          message: 'This payment order was already settled with a different gateway payment ID.',
        });
      }
      const wallet = await this.prisma.wallet.upsert({
        where: { userId: ownedPayment.userId },
        update: {},
        create: { userId: ownedPayment.userId, balancePaise: 0 },
      });
      return { payment: ownedPayment, wallet, idempotentReplay: true };
    }

    if (
      ownedPayment.status !== PaymentStatus.INITIATED &&
      ownedPayment.status !== PaymentStatus.AUTHORIZED
    ) {
      throw new BadRequestException({
        code: 'PAYMENT_NOT_CAPTURABLE',
        message: `Payment in status ${ownedPayment.status} cannot be captured.`,
      });
    }

    const usedElsewhere = await this.prisma.payment.findFirst({
      where: {
        gatewayPaymentId: input.gatewayPaymentId,
        id: { not: ownedPayment.id },
      },
      select: { id: true },
    });
    if (usedElsewhere) {
      throw new ConflictException({
        code: 'GATEWAY_PAYMENT_ALREADY_USED',
        message: 'Gateway payment ID is already linked to a different order.',
      });
    }

    const verifiedStatus = await this.gateway.verifyPaymentStatus({
      gatewayOrderId: ownedPayment.gatewayOrderId,
      gatewayPaymentId: input.gatewayPaymentId,
      expectedAmountPaise: ownedPayment.amountPaise,
      currency: ownedPayment.currency,
    });

    let result: { payment: Payment; wallet: Wallet; idempotentReplay: boolean };
    try {
      result = await this.prisma.$transaction(async (tx) => {
        const fresh = await tx.payment.findFirst({
          where: {
            id: input.paymentId,
            userId,
            gatewayOrderId: input.gatewayOrderId,
          },
        });
        if (!fresh) {
          throw new NotFoundException({ code: 'PAYMENT_NOT_FOUND', message: 'Payment order not found' });
        }

        return this.capturePaymentInTx(tx, fresh, verifiedStatus.gatewayPaymentId, 'PAYMENT');
      });
    } catch (err) {
      if (isPrismaUniqueConstraintError(err)) {
        throw new ConflictException({
          code: 'GATEWAY_PAYMENT_ALREADY_USED',
          message: 'Gateway payment ID has already been credited to another order.',
        });
      }
      throw err;
    }

    if (!result.idempotentReplay) {
      await this.jobs.enqueuePaymentReconciliation(result.payment.id);
    }
    return result;
  }

  async processWebhook(
    provider: string,
    rawBody: string,
    signature: string,
    payload: Record<string, unknown>,
    headers: Record<string, string | undefined> = {},
  ) {
    if (!this.gateway.verifyWebhookSignature(rawBody, signature)) {
      throw new UnauthorizedException({
        code: 'WEBHOOK_SIGNATURE_INVALID',
        message: 'Invalid webhook HMAC signature',
      });
    }

    const parsed = this.gateway.parseWebhookEvent({ provider, headers, payload });

    try {
      const outcome = await this.prisma.$transaction(async (tx) => {
        const existingEvent = await tx.paymentWebhookEvent.findUnique({
          where: { eventId: parsed.eventId },
        });
        if (existingEvent) {
          return { processed: true, idempotentReplay: true };
        }

        let payment = parsed.gatewayOrderId
          ? await tx.payment.findUnique({ where: { gatewayOrderId: parsed.gatewayOrderId } })
          : null;

        if (!payment && parsed.gatewayPaymentId) {
          payment = await tx.payment.findUnique({
            where: { gatewayPaymentId: parsed.gatewayPaymentId },
          });
        }

        const matchedRefund =
          parsed.gatewayRefundId && tx.refund
            ? await tx.refund.findFirst({ where: { gatewayRefundId: parsed.gatewayRefundId } })
            : null;
        if (!payment && matchedRefund?.paymentId) {
          payment = await tx.payment.findUnique({ where: { id: matchedRefund.paymentId } });
        }

        if (parsed.eventType === 'payment.captured' && payment) {
          if (
            parsed.amountPaise !== undefined &&
            parsed.amountPaise !== payment.amountPaise
          ) {
            throw new BadRequestException({
              code: 'PAYMENT_AMOUNT_MISMATCH',
              message: 'Webhook captured amount does not match stored payment amount.',
            });
          }
          if (
            parsed.currency !== undefined &&
            parsed.currency.toUpperCase() !== payment.currency.toUpperCase()
          ) {
            throw new BadRequestException({
              code: 'PAYMENT_CURRENCY_MISMATCH',
              message: 'Webhook currency does not match stored payment currency.',
            });
          }
          if (
            payment.status === PaymentStatus.INITIATED ||
            payment.status === PaymentStatus.AUTHORIZED
          ) {
            await this.capturePaymentInTx(
              tx,
              payment,
              parsed.gatewayPaymentId,
              'PAYMENT_WEBHOOK',
            );
          }
        } else if (parsed.eventType === 'payment.failed' && payment) {
          // Out-of-order safety: never downgrade a CAPTURED / REFUNDED payment to FAILED
          await tx.payment.updateMany({
            where: {
              id: payment.id,
              status: { in: [PaymentStatus.INITIATED, PaymentStatus.AUTHORIZED] },
            },
            data: { status: PaymentStatus.FAILED },
          });
        } else if (
          (parsed.eventType === 'refund.processed' ||
            parsed.eventType === 'refund.failed' ||
            parsed.eventType === 'refund.created') &&
          matchedRefund &&
          tx.refund
        ) {
          if (parsed.eventType === 'refund.processed') {
            await tx.refund.updateMany({
              where: { id: matchedRefund.id, status: { in: ['PENDING', 'PROCESSED'] } },
              data: { status: 'PROCESSED' },
            });
          } else if (parsed.eventType === 'refund.failed') {
            await tx.refund.updateMany({
              where: { id: matchedRefund.id, status: { in: ['PENDING'] } },
              data: { status: 'FAILED' },
            });
          }

          if (payment) {
            const agg = await tx.refund.aggregate({
              where: { paymentId: payment.id, status: 'PROCESSED' },
              _sum: { amountPaise: true },
            });
            const processedSum = agg._sum.amountPaise ?? 0;
            const nextStatus =
              processedSum >= payment.amountPaise
                ? PaymentStatus.REFUNDED
                : processedSum > 0
                  ? PaymentStatus.PARTIALLY_REFUNDED
                  : PaymentStatus.CAPTURED;
            await tx.payment.update({
              where: { id: payment.id },
              data: { status: nextStatus },
            });
          }
        }

        await tx.paymentWebhookEvent.create({
          data: {
            paymentId: payment?.id,
            provider: parsed.provider,
            eventId: parsed.eventId,
            eventType: parsed.eventType,
            signature,
            payload: payload as Prisma.InputJsonValue,
            processedAt: new Date(),
            status: 'PROCESSED',
          },
        });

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
