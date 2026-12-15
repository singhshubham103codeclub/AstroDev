import 'reflect-metadata';
import { PrismaClient } from '@prisma/client';
import {
  PaymentStatus,
  PromoBonusType,
  RefundTarget,
  UserRole,
  WalletTransactionType,
} from '@astrodev/types';
import * as crypto from 'crypto';
import { randomUUID } from 'crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaService } from './database/prisma.service';
import { HmacPaymentGatewayAdapter } from './integrations/adapters/default-providers.adapter';
import type { JobsService } from './jobs/jobs.module';
import { AdminController } from './modules/admin/admin.module';
import { AstrologyService } from './modules/astrology/astrology.service';
import { WalletService } from './modules/wallet/wallet.service';
import type { RedisService } from './database/redis.service';

const mockJobs = {
  enqueueNotification: async () => undefined,
  enqueuePaymentReconciliation: async () => undefined,
} as unknown as JobsService;

const mockRedis = {
  getJson: async () => null,
  setJson: async () => undefined,
} as unknown as RedisService;

describe('Phase 2B.2 Real PostgreSQL Financial Safety & Concurrency Suite', () => {
  const prisma = new PrismaClient();
  const prismaService = prisma as unknown as PrismaService;
  const runTag = `wp2b2_${Date.now()}_${randomUUID().slice(0, 8)}`;

  let walletService: WalletService;
  let adminController: AdminController;
  let astrologyService: AstrologyService;

  let customerAId = '';
  let customerBId = '';
  let adminId = '';
  const createdPromoCodes: string[] = [];

  const prevEnv = { ...process.env };

  beforeAll(async () => {
    if (process.env.SKIP_DB_CONNECT === 'true' || !process.env.DATABASE_URL) {
      throw new Error(
        'Real PostgreSQL financial tests require SKIP_DB_CONNECT !== "true" and DATABASE_URL.',
      );
    }
    await prisma.$queryRaw`SELECT 1`;

    process.env.NODE_ENV = 'test';
    process.env.ALLOW_DEV_SANDBOX_GATEWAY = 'true';
    process.env.PAYMENT_WEBHOOK_SECRET = `pg_wh_secret_${runTag}`;
    delete process.env.PAYMENT_KEY_ID;
    delete process.env.PAYMENT_KEY_SECRET;

    const gateway = new HmacPaymentGatewayAdapter();
    walletService = new WalletService(prismaService, mockJobs, gateway);
    adminController = new AdminController(prismaService, gateway);
    astrologyService = new AstrologyService(prismaService, mockRedis, walletService);

    const customerRole = await prisma.role.findUniqueOrThrow({ where: { code: UserRole.CUSTOMER } });
    const adminRole = await prisma.role.findUniqueOrThrow({ where: { code: UserRole.ADMIN } });

    const custA = await prisma.user.create({
      data: {
        roleId: customerRole.id,
        fullName: 'PG Finance Seeker A',
        email: `${runTag}_a@astrodev.in`,
        phone: `+9191${Math.floor(10000000 + Math.random() * 89999999)}`,
      },
    });
    customerAId = custA.id;

    const custB = await prisma.user.create({
      data: {
        roleId: customerRole.id,
        fullName: 'PG Finance Seeker B',
        email: `${runTag}_b@astrodev.in`,
        phone: `+9192${Math.floor(10000000 + Math.random() * 89999999)}`,
      },
    });
    customerBId = custB.id;

    const admin = await prisma.user.create({
      data: {
        roleId: adminRole.id,
        fullName: 'PG Finance Admin',
        email: `${runTag}_adm@astrodev.in`,
        phone: `+9193${Math.floor(10000000 + Math.random() * 89999999)}`,
      },
    });
    adminId = admin.id;

    await prisma.wallet.createMany({
      data: [
        { userId: customerAId, balancePaise: 500000, lockedPaise: 0 },
        { userId: customerBId, balancePaise: 10000, lockedPaise: 0 },
      ],
    });
  });

  afterAll(async () => {
    process.env = { ...prevEnv };
    const userIds = [customerAId, customerBId, adminId].filter(Boolean);
    if (userIds.length > 0) {
      await prisma.adminAuditLog.deleteMany({ where: { actorId: { in: userIds } } }).catch(() => undefined);
      await prisma.paymentWebhookEvent
        .deleteMany({ where: { payment: { userId: { in: userIds } } } })
        .catch(() => undefined);
      await prisma.refund.deleteMany({ where: { userId: { in: userIds } } }).catch(() => undefined);
      await prisma.walletTransaction.deleteMany({ where: { userId: { in: userIds } } }).catch(() => undefined);
      await prisma.payment.deleteMany({ where: { userId: { in: userIds } } }).catch(() => undefined);
      await prisma.poojaOrder.deleteMany({ where: { userId: { in: userIds } } }).catch(() => undefined);
      await prisma.autoRechargeConfig.deleteMany({ where: { userId: { in: userIds } } }).catch(() => undefined);
      await prisma.wallet.deleteMany({ where: { userId: { in: userIds } } }).catch(() => undefined);
      await prisma.user.deleteMany({ where: { id: { in: userIds } } }).catch(() => undefined);
    }
    if (createdPromoCodes.length > 0) {
      await prisma.promoCode.deleteMany({ where: { code: { in: createdPromoCodes } } }).catch(() => undefined);
    }
    await prisma.$disconnect();
  });

  it('prevents duplicate credits under concurrent verify + native Razorpay webhook and reconciles ledger to balancePaise', async () => {
    const promoCode = `PG2B2_${randomUUID().slice(0, 6).toUpperCase()}`;
    createdPromoCodes.push(promoCode);
    await prisma.promoCode.create({
      data: {
        code: promoCode,
        description: 'PG concurrency test bonus',
        minAmountPaise: 20000,
        bonusType: PromoBonusType.FLAT,
        bonusValue: 5000,
        maxBonusPaise: 5000,
        isActive: true,
      },
    });

    const p = await walletService.initiateRecharge(customerBId, {
      amountInr: 250,
      promoCode,
      paymentMethod: 'UPI',
      idempotencyKey: `${runTag}_conc_rcg_1`,
    });
    expect(p.bonusPaise).toBe(5000);
    expect(p.promoCode).toBe(promoCode);

    const cfg = (p.metadata as { checkoutConfig: { sampleGatewayPaymentId: string; devSignatureHint: string } })
      .checkoutConfig;

    const nativePayload = {
      event: 'payment.captured',
      payload: {
        payment: {
          entity: {
            id: cfg.sampleGatewayPaymentId,
            order_id: p.gatewayOrderId,
            amount: 25000,
            currency: 'INR',
            status: 'captured',
          },
        },
      },
    };
    const rawBody = JSON.stringify(nativePayload);
    const webhookSig = crypto
      .createHmac('sha256', process.env.PAYMENT_WEBHOOK_SECRET!)
      .update(rawBody, 'utf8')
      .digest('hex');

    await Promise.all([
      walletService.verifyAndCaptureRecharge(customerBId, {
        paymentId: p.id,
        gatewayOrderId: p.gatewayOrderId,
        gatewayPaymentId: cfg.sampleGatewayPaymentId,
        gatewaySignature: cfg.devSignatureHint,
      }),
      walletService.processWebhook('razorpay', rawBody, webhookSig, nativePayload, {
        'x-razorpay-event-id': `${runTag}_evt_cap_1`,
      }),
    ]);

    // Initial 10000 + 25000 + 5000 bonus = 40000 (NEVER double-credited!)
    const walletAfter = await prisma.wallet.findUniqueOrThrow({ where: { userId: customerBId } });
    expect(walletAfter.balancePaise).toBe(40000);

    const txs = await prisma.walletTransaction.findMany({ where: { userId: customerBId } });
    expect(txs.reduce((sum, tx) => sum + tx.amountPaise, 0) + 10000).toBe(walletAfter.balancePaise);
  });

  it('prevents over-refund under concurrent requests using PostgreSQL row locks and keeps SOURCE_GATEWAY refunds off the wallet', async () => {
    const p = await walletService.initiateRecharge(customerAId, {
      amountInr: 300,
      paymentMethod: 'CARD',
      idempotencyKey: `${runTag}_pg_ref_pay`,
    });
    const cfg = (p.metadata as { checkoutConfig: { sampleGatewayPaymentId: string; devSignatureHint: string } })
      .checkoutConfig;

    await walletService.verifyAndCaptureRecharge(customerAId, {
      paymentId: p.id,
      gatewayOrderId: p.gatewayOrderId,
      gatewayPaymentId: cfg.sampleGatewayPaymentId,
      gatewaySignature: cfg.devSignatureHint,
    });

    const balanceAfterCapture = (await prisma.wallet.findUniqueOrThrow({ where: { userId: customerAId } })).balancePaise;

    // Concurrent 20000 + 20000 wallet refunds against a 30000 payment -> only 1 succeeds
    const results = await Promise.allSettled([
      adminController.processRefund(
        { sub: adminId, role: UserRole.ADMIN },
        {
          paymentId: p.id,
          amountPaise: 20000,
          reason: 'Concurrent partial refund 1',
          refundTarget: RefundTarget.WALLET,
          idempotencyKey: `${runTag}_ref_1`,
        },
      ),
      adminController.processRefund(
        { sub: adminId, role: UserRole.ADMIN },
        {
          paymentId: p.id,
          amountPaise: 20000,
          reason: 'Concurrent partial refund 2',
          refundTarget: RefundTarget.WALLET,
          idempotencyKey: `${runTag}_ref_2`,
        },
      ),
    ]);

    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(results.filter((r) => r.status === 'rejected')).toHaveLength(1);

    const balanceAfterWalletRefund = (await prisma.wallet.findUniqueOrThrow({ where: { userId: customerAId } })).balancePaise;
    expect(balanceAfterWalletRefund).toBe(balanceAfterCapture + 20000);

    // Remaining 10000 via SOURCE_GATEWAY does not touch internal wallet
    const gwRef = (await adminController.processRefund(
      { sub: adminId, role: UserRole.ADMIN },
      {
        paymentId: p.id,
        amountPaise: 10000,
        reason: 'Remaining refund to source card',
        refundTarget: RefundTarget.SOURCE_GATEWAY,
        idempotencyKey: `${runTag}_ref_gw_rem`,
      },
    )) as { id: string; status: string; refundTarget: string; gatewayRefundId: string | null };

    expect(gwRef.status).toBe('PENDING');
    expect(gwRef.refundTarget).toBe(RefundTarget.SOURCE_GATEWAY);
    expect(gwRef.gatewayRefundId).toMatch(/^rfnd_sandbox_/);

    const balanceAfterGwRefund = (await prisma.wallet.findUniqueOrThrow({ where: { userId: customerAId } })).balancePaise;
    expect(balanceAfterGwRefund).toBe(balanceAfterWalletRefund);

    const history = await adminController.listRefunds({ page: 1, limit: 20, paymentId: p.id });
    expect(history.items).toHaveLength(2);
    expect(history.meta.total).toBe(2);
  });

  it('guarantees single Pooja order creation and single wallet debit under concurrent identical idempotencyKey calls', async () => {
    const startBalance = (await prisma.wallet.findUniqueOrThrow({ where: { userId: customerAId } })).balancePaise;
    const idemKey = `${runTag}_pooja_conc_1`;

    const [o1, o2] = await Promise.all([
      astrologyService.createPoojaOrder(customerAId, {
        serviceId: 'navagraha-shanti-pooja',
        sankalpName: 'Concurrency Yajman',
        preferredDate: '2026-12-25',
        idempotencyKey: idemKey,
      }),
      astrologyService.createPoojaOrder(customerAId, {
        serviceId: 'navagraha-shanti-pooja',
        sankalpName: 'Concurrency Yajman',
        preferredDate: '2026-12-25',
        idempotencyKey: idemKey,
      }),
    ]);

    expect(o1.id).toBe(o2.id);
    expect(o1.amountPaise).toBe(310000);

    const endBalance = (await prisma.wallet.findUniqueOrThrow({ where: { userId: customerAId } })).balancePaise;
    expect(endBalance).toBe(startBalance - 310000);

    const poojaTxs = await prisma.walletTransaction.findMany({
      where: { userId: customerAId, type: WalletTransactionType.POOJA_DEBIT, referenceId: o1.id },
    });
    expect(poojaTxs).toHaveLength(1);
  });
});
