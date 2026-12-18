import 'reflect-metadata';
import { Test } from '@nestjs/testing';
import {
  BadRequestException,
  ConflictException,
  INestApplication,
  VersioningType,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import {
  PaymentStatus,
  PromoBonusType,
  RefundTarget,
  ServiceCategory,
  UserRole,
  WalletTransactionType,
} from '@astrodev/types';
import * as crypto from 'crypto';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppModule } from './app.module';
import { GlobalExceptionFilter } from './common/filters/http-exception.filter';
import { ResponseEnvelopeInterceptor } from './common/interceptors/response.interceptor';
import { getJwtAccessSecret } from './config/env';
import { PrismaService } from './database/prisma.service';
import { RedisService } from './database/redis.service';
import { HmacPaymentGatewayAdapter } from './integrations/adapters/default-providers.adapter';
import type { JobsService } from './jobs/jobs.module';
import { AdminController } from './modules/admin/admin.module';
import { AstrologyService } from './modules/astrology/astrology.service';
import { WalletService } from './modules/wallet/wallet.service';

function createStatefulWalletPrismaHarness() {
  let seq = 1;
  const nextId = (prefix: string) => `${prefix}_${seq++}`;

  const state = {
    users: new Map<string, any>([
      [
        'cust_1',
        {
          id: 'cust_1',
          email: 'seeker1@astrodev.in',
          fullName: 'Seeker One',
          isActive: true,
          deletedAt: null,
          role: { code: UserRole.CUSTOMER },
        },
      ],
      [
        'cust_2',
        {
          id: 'cust_2',
          email: 'seeker2@astrodev.in',
          fullName: 'Seeker Two',
          isActive: true,
          deletedAt: null,
          role: { code: UserRole.CUSTOMER },
        },
      ],
      [
        'admin_1',
        {
          id: 'admin_1',
          email: 'admin@astrodev.in',
          fullName: 'Sansthan Admin',
          isActive: true,
          deletedAt: null,
          role: { code: UserRole.ADMIN },
        },
      ],
    ]),
    sessions: new Map<string, any>([
      [
        'sess_cust_1',
        {
          id: 'sess_cust_1',
          userId: 'cust_1',
          expiresAt: new Date(Date.now() + 3600_000),
          revokedAt: null,
        },
      ],
      [
        'sess_cust_2',
        {
          id: 'sess_cust_2',
          userId: 'cust_2',
          expiresAt: new Date(Date.now() + 3600_000),
          revokedAt: null,
        },
      ],
      [
        'sess_admin_1',
        {
          id: 'sess_admin_1',
          userId: 'admin_1',
          expiresAt: new Date(Date.now() + 3600_000),
          revokedAt: null,
        },
      ],
    ]),
    platformSetting: {
      id: 'global',
      platformCommissionPercent: 20,
      gstPercent: 18,
      minRechargeInr: 199,
      freeTrialEnabled: true,
      maintenanceBanner: '',
      maintenanceMode: false,
    },
    promoCodes: new Map<string, any>([
      [
        'WELCOME100',
        {
          id: 'promo_welcome',
          code: 'WELCOME100',
          description: '100% Extra Credits up to ₹200',
          minAmountPaise: 20000,
          bonusType: PromoBonusType.PERCENT,
          bonusValue: 100,
          maxBonusPaise: 20000,
          isActive: true,
          validUntil: null,
          maxRedemptions: null,
        },
      ],
      [
        'VEDIC150',
        {
          id: 'promo_vedic',
          code: 'VEDIC150',
          description: 'Flat +₹150 on ₹499+',
          minAmountPaise: 49900,
          bonusType: PromoBonusType.FLAT,
          bonusValue: 15000,
          maxBonusPaise: 15000,
          isActive: true,
          validUntil: null,
          maxRedemptions: null,
        },
      ],
      [
        'EXPIRED50',
        {
          id: 'promo_expired',
          code: 'EXPIRED50',
          description: 'Expired Offer',
          minAmountPaise: 10000,
          bonusType: PromoBonusType.FLAT,
          bonusValue: 5000,
          maxBonusPaise: 5000,
          isActive: true,
          validUntil: new Date(Date.now() - 86_400_000),
          maxRedemptions: null,
        },
      ],
      [
        'LIMITED1',
        {
          id: 'promo_limited',
          code: 'LIMITED1',
          description: 'Single-Redemption Test Promo',
          minAmountPaise: 20000,
          bonusType: PromoBonusType.FLAT,
          bonusValue: 5000,
          maxBonusPaise: 5000,
          isActive: true,
          validUntil: null,
          maxRedemptions: 1,
        },
      ],
      [
        'INACTIVE99',
        {
          id: 'promo_inactive',
          code: 'INACTIVE99',
          description: 'Inactive Offer',
          minAmountPaise: 10000,
          bonusType: PromoBonusType.FLAT,
          bonusValue: 5000,
          maxBonusPaise: 5000,
          isActive: false,
          validUntil: null,
          maxRedemptions: null,
        },
      ],
    ]),
    wallets: new Map<string, any>([
      ['cust_1', { id: 'wal_1', userId: 'cust_1', balancePaise: 400000, lockedPaise: 0, currency: 'INR' }],
      ['cust_2', { id: 'wal_2', userId: 'cust_2', balancePaise: 10000, lockedPaise: 0, currency: 'INR' }],
    ]),
    walletTransactions: [] as any[],
    payments: new Map<string, any>(),
    webhookEvents: new Map<string, any>(),
    refunds: new Map<string, any>(),
    autoRechargeConfigs: new Map<string, any>(),
    services: new Map<string, any>([
      [
        'svc_navagraha',
        {
          id: 'svc_navagraha',
          slug: 'navagraha-shanti-pooja',
          name: 'Navagraha Shanti Anushthan',
          category: ServiceCategory.POOJA,
          description: 'Nine-planet pacification ritual',
          durationMinutes: 90,
          pricePaise: 310000,
          isActive: true,
          deletedAt: null,
        },
      ],
    ]),
    poojaOrders: new Map<string, any>(),
    auditLogs: [] as any[],
  };

  let txQueue: Promise<void> = Promise.resolve();

  const matchesWhereStatus = (statusValue: string, filter: any): boolean => {
    if (!filter) return true;
    if (typeof filter === 'string') return statusValue === filter;
    if (Array.isArray(filter.in)) return filter.in.includes(statusValue);
    return true;
  };

  const client: any = {
    checkHealth: vi.fn().mockResolvedValue({ status: 'up', latencyMs: 1 }),
    userSession: {
      findUnique: async ({ where }: any) => {
        const s = state.sessions.get(where.id);
        if (!s) return null;
        return { ...s, user: state.users.get(s.userId) };
      },
    },
    platformSetting: {
      findUnique: async () => state.platformSetting,
    },
    promoCode: {
      findUnique: async ({ where }: any) => state.promoCodes.get(where.code) ?? null,
      findMany: async () =>
        [...state.promoCodes.values()].filter(
          (p) => p.isActive && (!p.validUntil || p.validUntil > new Date()),
        ),
    },
    autoRechargeConfig: {
      findUnique: async ({ where }: any) => state.autoRechargeConfigs.get(where.userId) ?? null,
      upsert: async ({ where, update, create }: any) => {
        const existing = state.autoRechargeConfigs.get(where.userId);
        const now = new Date();
        if (existing) {
          Object.assign(existing, update, { updatedAt: now });
          return { ...existing };
        }
        const rec = { id: nextId('arc'), createdAt: now, updatedAt: now, ...create };
        state.autoRechargeConfigs.set(where.userId, rec);
        return { ...rec };
      },
    },
    wallet: {
      upsert: async ({ where, update, create }: any) => {
        let w = state.wallets.get(where.userId);
        if (!w) {
          w = { id: nextId('wal'), balancePaise: 0, lockedPaise: 0, currency: 'INR', ...create };
          state.wallets.set(where.userId, w);
        } else if (update?.balancePaise?.increment) {
          w.balancePaise += update.balancePaise.increment;
        }
        return { ...w };
      },
      update: async ({ where, data }: any) => {
        const w = state.wallets.get(where.userId);
        if (data.balancePaise?.increment) w.balancePaise += data.balancePaise.increment;
        return { ...w };
      },
      findUniqueOrThrow: async ({ where }: any) => ({ ...state.wallets.get(where.userId) }),
    },
    walletTransaction: {
      findMany: async ({ where, skip = 0, take = 20 }: any) => {
        const rows = state.walletTransactions
          .filter((t) => {
            if (where?.userId && t.userId !== where.userId) return false;
            if (where?.type) {
              if (typeof where.type === 'string' && t.type !== where.type) return false;
              if (where.type.not && t.type === where.type.not) return false;
            }
            if (where?.amountPaise?.gt !== undefined && !(t.amountPaise > where.amountPaise.gt)) return false;
            if (where?.amountPaise?.lt !== undefined && !(t.amountPaise < where.amountPaise.lt)) return false;
            return true;
          })
          .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
        return rows.slice(skip, skip + take);
      },
      count: async ({ where }: any) => {
        return state.walletTransactions.filter((t) => {
          if (where?.userId && t.userId !== where.userId) return false;
          if (where?.type) {
            if (typeof where.type === 'string' && t.type !== where.type) return false;
            if (where.type.not && t.type === where.type.not) return false;
          }
          if (where?.amountPaise?.gt !== undefined && !(t.amountPaise > where.amountPaise.gt)) return false;
          if (where?.amountPaise?.lt !== undefined && !(t.amountPaise < where.amountPaise.lt)) return false;
          return true;
        }).length;
      },
      findUnique: async ({ where }: any) =>
        state.walletTransactions.find((t) => t.idempotencyKey === where.idempotencyKey) ?? null,
      create: async ({ data }: any) => {
        if (
          data.idempotencyKey &&
          state.walletTransactions.some((t) => t.idempotencyKey === data.idempotencyKey)
        ) {
          throw Object.assign(new Error('Unique wallet tx'), { code: 'P2002' });
        }
        const rec = { id: nextId('wtx'), createdAt: new Date(), ...data };
        state.walletTransactions.push(rec);
        return rec;
      },
    },
    payment: {
      findUnique: async ({ where }: any) => {
        if (where.id) return state.payments.get(where.id) ?? null;
        if (where.idempotencyKey) {
          return [...state.payments.values()].find((p) => p.idempotencyKey === where.idempotencyKey) ?? null;
        }
        if (where.gatewayOrderId) {
          return [...state.payments.values()].find((p) => p.gatewayOrderId === where.gatewayOrderId) ?? null;
        }
        if (where.gatewayPaymentId) {
          return [...state.payments.values()].find((p) => p.gatewayPaymentId === where.gatewayPaymentId) ?? null;
        }
        return null;
      },
      findFirst: async ({ where }: any) => {
        return (
          [...state.payments.values()].find((p) => {
            if (where.id && typeof where.id === 'string' && p.id !== where.id) return false;
            if (where.id?.not && p.id === where.id.not) return false;
            if (where.userId && p.userId !== where.userId) return false;
            if (where.gatewayOrderId && p.gatewayOrderId !== where.gatewayOrderId) return false;
            if (where.gatewayPaymentId && p.gatewayPaymentId !== where.gatewayPaymentId) return false;
            if (where.promoCode && p.promoCode !== where.promoCode) return false;
            if (where.status && !matchesWhereStatus(p.status, where.status)) return false;
            return true;
          }) ?? null
        );
      },
      count: async ({ where }: any) =>
        [...state.payments.values()].filter((p) => {
          if (where.promoCode && p.promoCode !== where.promoCode) return false;
          if (where.status && !matchesWhereStatus(p.status, where.status)) return false;
          return true;
        }).length,
      findUniqueOrThrow: async ({ where }: any) => {
        const p = state.payments.get(where.id);
        if (!p) throw new Error('Payment not found');
        return { ...p };
      },
      create: async ({ data }: any) => {
        if (
          [...state.payments.values()].some(
            (p) => p.idempotencyKey === data.idempotencyKey || p.gatewayOrderId === data.gatewayOrderId,
          )
        ) {
          throw Object.assign(new Error('Unique payment'), { code: 'P2002' });
        }
        const rec = {
          id: nextId('pay'),
          currency: 'INR',
          promoCode: null,
          gatewayPaymentId: null,
          createdAt: new Date(),
          updatedAt: new Date(),
          ...data,
        };
        state.payments.set(rec.id, rec);
        return { ...rec };
      },
      update: async ({ where, data }: any) => {
        const p = state.payments.get(where.id);
        Object.assign(p, data, { updatedAt: new Date() });
        return { ...p };
      },
      updateMany: async ({ where, data }: any) => {
        const p = state.payments.get(where.id);
        if (!p) return { count: 0 };
        if (where.status && !matchesWhereStatus(p.status, where.status)) return { count: 0 };
        if (
          data.gatewayPaymentId &&
          [...state.payments.values()].some(
            (other) => other.id !== p.id && other.gatewayPaymentId === data.gatewayPaymentId,
          )
        ) {
          throw Object.assign(new Error('Unique gatewayPaymentId'), { code: 'P2002' });
        }
        Object.assign(p, data, { updatedAt: new Date() });
        return { count: 1 };
      },
    },
    paymentWebhookEvent: {
      findUnique: async ({ where }: any) => state.webhookEvents.get(where.eventId) ?? null,
      create: async ({ data }: any) => {
        if (state.webhookEvents.has(data.eventId)) {
          throw Object.assign(new Error('Unique webhook event'), { code: 'P2002' });
        }
        state.webhookEvents.set(data.eventId, data);
        return data;
      },
    },
    refund: {
      findUnique: async ({ where }: any) => {
        if (where.id) return state.refunds.get(where.id) ?? null;
        if (where.idempotencyKey) {
          return [...state.refunds.values()].find((r) => r.idempotencyKey === where.idempotencyKey) ?? null;
        }
        return null;
      },
      findFirst: async ({ where }: any) =>
        [...state.refunds.values()].find((r) => {
          if (where.gatewayRefundId && r.gatewayRefundId !== where.gatewayRefundId) return false;
          return true;
        }) ?? null,
      findMany: async ({ where = {}, skip = 0, take = 20 }: any) => {
        const rows = [...state.refunds.values()]
          .filter((r) => {
            if (where.status && r.status !== where.status) return false;
            if (where.paymentId && r.paymentId !== where.paymentId) return false;
            if (where.refundTarget && r.refundTarget !== where.refundTarget) return false;
            return true;
          })
          .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
          .map((r) => {
            const p = r.paymentId ? state.payments.get(r.paymentId) : null;
            const u = state.users.get(r.userId);
            return {
              ...r,
              payment: p ? { id: p.id, gatewayOrderId: p.gatewayOrderId, amountPaise: p.amountPaise } : null,
              user: u ? { id: u.id, fullName: u.fullName, email: u.email } : undefined,
            };
          });
        return rows.slice(skip, skip + take);
      },
      count: async ({ where = {} }: any) =>
        [...state.refunds.values()].filter((r) => {
          if (where.status && r.status !== where.status) return false;
          if (where.paymentId && r.paymentId !== where.paymentId) return false;
          if (where.refundTarget && r.refundTarget !== where.refundTarget) return false;
          return true;
        }).length,
      aggregate: async ({ where }: any) => {
        const sum = [...state.refunds.values()]
          .filter((r) => {
            if (where.paymentId && r.paymentId !== where.paymentId) return false;
            if (where.status && !matchesWhereStatus(r.status, where.status)) return false;
            return true;
          })
          .reduce((acc, r) => acc + r.amountPaise, 0);
        return { _sum: { amountPaise: sum } };
      },
      create: async ({ data }: any) => {
        if (
          data.idempotencyKey &&
          [...state.refunds.values()].some((r) => r.idempotencyKey === data.idempotencyKey)
        ) {
          throw Object.assign(new Error('Unique refund idempotency'), { code: 'P2002' });
        }
        const now = new Date();
        const rec = { id: nextId('ref'), gatewayRefundId: null, createdAt: now, updatedAt: now, ...data };
        state.refunds.set(rec.id, rec);
        return { ...rec };
      },
      update: async ({ where, data }: any) => {
        const r = state.refunds.get(where.id);
        Object.assign(r, data, { updatedAt: new Date() });
        return { ...r };
      },
      updateMany: async ({ where, data }: any) => {
        const r = state.refunds.get(where.id);
        if (!r) return { count: 0 };
        if (where.status && !matchesWhereStatus(r.status, where.status)) return { count: 0 };
        Object.assign(r, data, { updatedAt: new Date() });
        return { count: 1 };
      },
    },
    service: {
      findFirst: async ({ where }: any) => {
        return (
          [...state.services.values()].find((s) => {
            if (where.category && s.category !== where.category) return false;
            if (where.isActive !== undefined && s.isActive !== where.isActive) return false;
            if (where.deletedAt === null && s.deletedAt !== null) return false;
            if (where.OR) {
              return where.OR.some((cond: any) => (cond.id && cond.id === s.id) || (cond.slug && cond.slug === s.slug));
            }
            return true;
          }) ?? null
        );
      },
    },
    poojaOrder: {
      findUnique: async ({ where }: any) => {
        const found = where.idempotencyKey
          ? [...state.poojaOrders.values()].find((o) => o.idempotencyKey === where.idempotencyKey)
          : state.poojaOrders.get(where.id);
        if (!found) return null;
        return { ...found, service: state.services.get(found.serviceId) };
      },
      create: async ({ data }: any) => {
        if (
          data.idempotencyKey &&
          [...state.poojaOrders.values()].some((o) => o.idempotencyKey === data.idempotencyKey)
        ) {
          throw Object.assign(new Error('Unique pooja idempotency'), { code: 'P2002' });
        }
        const rec = {
          id: nextId('pooja'),
          orderCode: nextId('ORD'),
          createdAt: new Date(),
          updatedAt: new Date(),
          ...data,
        };
        state.poojaOrders.set(rec.id, rec);
        return { ...rec, service: state.services.get(rec.serviceId) };
      },
    },
    adminAuditLog: {
      create: async ({ data }: any) => {
        state.auditLogs.push(data);
        return data;
      },
    },
    $executeRaw: async (strings: TemplateStringsArray, ...values: unknown[]) => {
      const sql = strings.join('?');
      if (sql.includes('UPDATE payments')) {
        const [paymentId] = values as [string];
        const p = state.payments.get(paymentId);
        if (!p || (p.status !== 'CAPTURED' && p.status !== 'PARTIALLY_REFUNDED')) return 0;
        return 1;
      }
      if (sql.includes('SET balance_paise = balance_paise -')) {
        const [amount, userId, checkAmount] = values as [number, string, number];
        const w = state.wallets.get(userId);
        if (!w || w.balancePaise - w.lockedPaise < checkAmount) return 0;
        w.balancePaise -= amount;
        return 1;
      }
      return 0;
    },
  };

  client.$transaction = async <T>(fn: (tx: any) => Promise<T>): Promise<T> => {
    const run = txQueue.then(async () => {
      const snapshot = structuredClone(state);
      try {
        return await fn(client);
      } catch (err) {
        Object.keys(state).forEach((k) => {
          (state as any)[k] = (snapshot as any)[k];
        });
        throw err;
      }
    });
    txQueue = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  };

  return { prisma: client as unknown as PrismaService, state };
}

const mockJobs = {
  enqueueNotification: vi.fn().mockResolvedValue(undefined),
  enqueuePaymentReconciliation: vi.fn().mockResolvedValue(undefined),
} as unknown as JobsService;

const originalFetch = globalThis.fetch;
const originalEnv = { ...process.env };

afterEach(() => {
  globalThis.fetch = originalFetch;
  process.env = { ...originalEnv };
});

describe('Phase 2B.2 Wallet, Payments, Promos, Refunds & Pooja Safety Suite', () => {
  it('fails closed on policy outages and on maintenance enabled during gateway dispatch', async () => {
    const { prisma, state } = createStatefulWalletPrismaHarness();
    const gateway = new HmacPaymentGatewayAdapter();
    const create = vi.spyOn(gateway, 'createOrder').mockImplementation(async input => {
      state.platformSetting.maintenanceMode = true;
      return { ...input, provider: 'test', mode: 'development', gatewayOrderId: 'pending', checkoutConfig: {} };
    });
    const service = new WalletService(prisma, mockJobs, gateway);
    const initiate = () => service.initiateRecharge('cust_1', {
      amountInr: 500, paymentMethod: 'UPI', idempotencyKey: 'config-transition',
    });
    vi.spyOn(prisma.platformSetting, 'findUnique').mockRejectedValueOnce(new Error('offline'));
    await expect(initiate()).rejects.toMatchObject({ status: 503, response: { code: 'PLATFORM_CONFIG_UNAVAILABLE' } });
    expect(create).not.toHaveBeenCalled();
    await expect(initiate()).rejects.toMatchObject({ status: 503, response: { code: 'MAINTENANCE_MODE' } });
    expect(create).toHaveBeenCalledTimes(1);
    expect(state.payments.size).toBe(0);
  });

  it('enforces PlatformSetting.minRechargeInr, DB PromoCode rules, redemption limits, and idempotency conflicts', async () => {
    const { prisma, state } = createStatefulWalletPrismaHarness();
    process.env.NODE_ENV = 'test';
    process.env.ALLOW_DEV_SANDBOX_GATEWAY = 'true';
    delete process.env.PAYMENT_KEY_ID;
    delete process.env.PAYMENT_KEY_SECRET;

    const gateway = new HmacPaymentGatewayAdapter();
    const walletService = new WalletService(prisma, mockJobs, gateway);

    // Below platform min (₹199) rejected
    await expect(
      walletService.initiateRecharge('cust_1', {
        amountInr: 150,
        paymentMethod: 'UPI',
        idempotencyKey: 'rcg_below_min_1',
      }),
    ).rejects.toMatchObject({ response: { code: 'RECHARGE_BELOW_MINIMUM' } });

    // Expired, inactive, below-promo-min, unknown promo codes rejected
    for (const [code, amountInr, expectedErr] of [
      ['EXPIRED50', 250, 'PROMO_EXPIRED'],
      ['INACTIVE99', 250, 'PROMO_INVALID'],
      ['DOESNOTEXIST', 250, 'PROMO_INVALID'],
      ['VEDIC150', 300, 'PROMO_MIN_AMOUNT_NOT_MET'],
    ] as const) {
      await expect(
        walletService.initiateRecharge('cust_1', {
          amountInr,
          promoCode: code,
          paymentMethod: 'UPI',
          idempotencyKey: `rcg_bad_${code}_${amountInr}`,
        }),
      ).rejects.toMatchObject({ response: { code: expectedErr } });
    }

    // Valid DB PERCENT promo (WELCOME100 on ₹250 => capped at ₹200 = 20000 paise)
    const p1 = await walletService.initiateRecharge('cust_1', {
      amountInr: 250,
      promoCode: 'welcome100',
      paymentMethod: 'UPI',
      idempotencyKey: 'rcg_valid_welcome_1',
    });
    expect(p1.amountPaise).toBe(25000);
    expect(p1.bonusPaise).toBe(20000);
    expect(p1.promoCode).toBe('WELCOME100');

    state.platformSetting.maintenanceMode = true;
    const orders = vi.spyOn(gateway, 'createOrder');
    await expect(walletService.initiateRecharge('cust_1', {
      amountInr: 299, paymentMethod: 'UPI', idempotencyKey: 'during_maintenance',
    })).rejects.toMatchObject({ status: 503, response: { code: 'MAINTENANCE_MODE' } });
    expect(orders).not.toHaveBeenCalled();

    // Exact idempotent replay returns same payment
    const p1Replay = await walletService.initiateRecharge('cust_1', {
      amountInr: 250,
      promoCode: 'WELCOME100',
      paymentMethod: 'UPI',
      idempotencyKey: 'rcg_valid_welcome_1',
    });
    expect(p1Replay.id).toBe(p1.id);
    expect(orders).not.toHaveBeenCalled();
    state.platformSetting.maintenanceMode = false;

    // Retry with changed amount or promo code rejects with 409 conflict
    await expect(
      walletService.initiateRecharge('cust_1', {
        amountInr: 500,
        promoCode: 'WELCOME100',
        paymentMethod: 'UPI',
        idempotencyKey: 'rcg_valid_welcome_1',
      }),
    ).rejects.toBeInstanceOf(ConflictException);
    await expect(
      walletService.initiateRecharge('cust_1', {
        amountInr: 250,
        promoCode: 'VEDIC150',
        paymentMethod: 'UPI',
        idempotencyKey: 'rcg_valid_welcome_1',
      }),
    ).rejects.toBeInstanceOf(ConflictException);

    // Same user cannot redeem WELCOME100 a second time with a new idempotencyKey
    await expect(
      walletService.initiateRecharge('cust_1', {
        amountInr: 250,
        promoCode: 'WELCOME100',
        paymentMethod: 'UPI',
        idempotencyKey: 'rcg_valid_welcome_dup_user',
      }),
    ).rejects.toMatchObject({ response: { code: 'PROMO_ALREADY_REDEEMED' } });

    // Global maxRedemptions=1 exhausted by cust_1 blocks cust_2
    await walletService.initiateRecharge('cust_1', {
      amountInr: 250,
      promoCode: 'LIMITED1',
      paymentMethod: 'UPI',
      idempotencyKey: 'rcg_limited_cust1',
    });
    await expect(
      walletService.initiateRecharge('cust_2', {
        amountInr: 250,
        promoCode: 'LIMITED1',
        paymentMethod: 'UPI',
        idempotencyKey: 'rcg_limited_cust2',
      }),
    ).rejects.toMatchObject({ response: { code: 'PROMO_REDEMPTION_LIMIT_REACHED' } });

    // Wallet summary returns policy from DB
    state.platformSetting.minRechargeInr = 250;
    const summary = await walletService.getWalletSummary('cust_1');
    expect(summary.policy.minRechargeInr).toBe(250);
    expect(summary.policy.activePromos.some((p) => p.code === 'VEDIC150')).toBe(true);
  });

  it('authoritatively verifies Razorpay capture status, blocks mismatches/non-captured/reused gatewayPaymentId, and never exposes sandbox hints in real mode', async () => {
    const { prisma, state } = createStatefulWalletPrismaHarness();
    process.env.NODE_ENV = 'test';
    process.env.ALLOW_DEV_SANDBOX_GATEWAY = 'false';
    process.env.PAYMENT_PROVIDER = 'razorpay';
    process.env.PAYMENT_KEY_ID = 'rzp_test_key_123';
    process.env.PAYMENT_KEY_SECRET = 'rzp_test_secret_123456';

    const gateway = new HmacPaymentGatewayAdapter();
    const walletService = new WalletService(prisma, mockJobs, gateway);

    // Mock Razorpay order creation
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ id: 'order_rzp_live_1' }), { status: 200 }),
    ) as unknown as typeof fetch;

    const order = await walletService.initiateRecharge('cust_1', {
      amountInr: 499,
      promoCode: 'VEDIC150',
      paymentMethod: 'UPI',
      idempotencyKey: 'rcg_real_1',
    });
    state.platformSetting.maintenanceMode = true;
    expect(order.gatewayOrderId).toBe('order_rzp_live_1');
    // Real mode NEVER emits devSignatureHint or sampleGatewayPaymentId
    const cfg = (order.metadata as any).checkoutConfig;
    expect(cfg.sandboxMode).toBe(false);
    expect(cfg.devSignatureHint).toBeUndefined();
    expect(cfg.sampleGatewayPaymentId).toBeUndefined();

    const makeSig = (oid: string, pid: string) =>
      crypto.createHmac('sha256', 'rzp_test_secret_123456').update(`${oid}|${pid}`).digest('hex');

    // Rejects invalid signature
    await expect(
      walletService.verifyAndCaptureRecharge('cust_1', {
        paymentId: order.id,
        gatewayOrderId: 'order_rzp_live_1',
        gatewayPaymentId: 'pay_rzp_1',
        gatewaySignature: 'bad_signature_hex',
      }),
    ).rejects.toMatchObject({ response: { code: 'PAYMENT_SIGNATURE_INVALID' } });

    // Rejects when Razorpay status !== captured (e.g. authorized)
    globalThis.fetch = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          id: 'pay_rzp_1',
          order_id: 'order_rzp_live_1',
          status: 'authorized',
          amount: 49900,
          currency: 'INR',
        }),
        { status: 200 },
      ),
    ) as unknown as typeof fetch;
    await expect(
      walletService.verifyAndCaptureRecharge('cust_1', {
        paymentId: order.id,
        gatewayOrderId: 'order_rzp_live_1',
        gatewayPaymentId: 'pay_rzp_1',
        gatewaySignature: makeSig('order_rzp_live_1', 'pay_rzp_1'),
      }),
    ).rejects.toMatchObject({ response: { code: 'PAYMENT_NOT_CAPTURED' } });

    // Rejects when order_id on Razorpay doesn't match stored order
    globalThis.fetch = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          id: 'pay_rzp_1',
          order_id: 'order_other_999',
          status: 'captured',
          amount: 49900,
          currency: 'INR',
        }),
        { status: 200 },
      ),
    ) as unknown as typeof fetch;
    await expect(
      walletService.verifyAndCaptureRecharge('cust_1', {
        paymentId: order.id,
        gatewayOrderId: 'order_rzp_live_1',
        gatewayPaymentId: 'pay_rzp_1',
        gatewaySignature: makeSig('order_rzp_live_1', 'pay_rzp_1'),
      }),
    ).rejects.toMatchObject({ response: { code: 'PAYMENT_ORDER_MISMATCH' } });

    // Rejects when captured amount mismatches
    globalThis.fetch = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          id: 'pay_rzp_1',
          order_id: 'order_rzp_live_1',
          status: 'captured',
          amount: 10000,
          currency: 'INR',
        }),
        { status: 200 },
      ),
    ) as unknown as typeof fetch;
    await expect(
      walletService.verifyAndCaptureRecharge('cust_1', {
        paymentId: order.id,
        gatewayOrderId: 'order_rzp_live_1',
        gatewayPaymentId: 'pay_rzp_1',
        gatewaySignature: makeSig('order_rzp_live_1', 'pay_rzp_1'),
      }),
    ).rejects.toMatchObject({ response: { code: 'PAYMENT_AMOUNT_MISMATCH' } });

    // Timeout error fails cleanly without crediting wallet
    const timeoutErr = Object.assign(new Error('Request timed out'), { name: 'TimeoutError' });
    globalThis.fetch = vi.fn().mockRejectedValueOnce(timeoutErr) as unknown as typeof fetch;
    await expect(
      walletService.verifyAndCaptureRecharge('cust_1', {
        paymentId: order.id,
        gatewayOrderId: 'order_rzp_live_1',
        gatewayPaymentId: 'pay_rzp_1',
        gatewaySignature: makeSig('order_rzp_live_1', 'pay_rzp_1'),
      }),
    ).rejects.toMatchObject({ response: { code: 'PAYMENT_GATEWAY_TIMEOUT' } });
    expect(state.wallets.get('cust_1').balancePaise).toBe(400000);

    // Valid captured Razorpay verification succeeds cleanly
    globalThis.fetch = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          id: 'pay_rzp_1',
          order_id: 'order_rzp_live_1',
          status: 'captured',
          amount: 49900,
          currency: 'INR',
        }),
        { status: 200 },
      ),
    ) as unknown as typeof fetch;
    const captured = await walletService.verifyAndCaptureRecharge('cust_1', {
      paymentId: order.id,
      gatewayOrderId: 'order_rzp_live_1',
      gatewayPaymentId: 'pay_rzp_1',
      gatewaySignature: makeSig('order_rzp_live_1', 'pay_rzp_1'),
    });
    expect(captured.payment.status).toBe(PaymentStatus.CAPTURED);
    // 400000 + 49900 + 15000 = 464900
    expect(state.wallets.get('cust_1').balancePaise).toBe(464900);

    // Cannot reuse same gatewayPaymentId on another order
    state.payments.set('pay_order_2', {
      id: 'pay_order_2',
      userId: 'cust_2',
      provider: 'razorpay',
      gatewayOrderId: 'order_rzp_live_2',
      gatewayPaymentId: null,
      amountPaise: 49900,
      bonusPaise: 0,
      currency: 'INR',
      status: PaymentStatus.INITIATED,
      paymentMethod: 'UPI',
      idempotencyKey: 'rcg_real_2',
    });
    await expect(
      walletService.verifyAndCaptureRecharge('cust_2', {
        paymentId: 'pay_order_2',
        gatewayOrderId: 'order_rzp_live_2',
        gatewayPaymentId: 'pay_rzp_1',
        gatewaySignature: makeSig('order_rzp_live_2', 'pay_rzp_1'),
      }),
    ).rejects.toMatchObject({ response: { code: 'GATEWAY_PAYMENT_ALREADY_USED' } });
  });

  it('parses native Razorpay webhooks, resists unsupported providers, handles out-of-order events, and reconciles refunds', async () => {
    const { prisma, state } = createStatefulWalletPrismaHarness();
    process.env.NODE_ENV = 'test';
    process.env.PAYMENT_KEY_ID = 'rzp_test_key_123';
    process.env.PAYMENT_KEY_SECRET = 'rzp_test_secret_123456';
    process.env.PAYMENT_WEBHOOK_SECRET = 'rzp_webhook_secret_123456';

    const gateway = new HmacPaymentGatewayAdapter();
    const walletService = new WalletService(prisma, mockJobs, gateway);
    const adminController = new AdminController(prisma, gateway);

    state.platformSetting.maintenanceMode = true;
    state.payments.set('pay_native_1', {
      id: 'pay_native_1',
      userId: 'cust_1',
      provider: 'razorpay',
      gatewayOrderId: 'order_native_1',
      gatewayPaymentId: null,
      amountPaise: 50000,
      bonusPaise: 15000,
      currency: 'INR',
      status: PaymentStatus.INITIATED,
      paymentMethod: 'UPI',
      idempotencyKey: 'rcg_native_1',
    });

    const signWebhook = (body: string) =>
      crypto.createHmac('sha256', 'rzp_webhook_secret_123456').update(body, 'utf8').digest('hex');

    // Unsupported provider (stripe) explicitly rejected
    const stripeBody = JSON.stringify({ id: 'evt_stripe_1', type: 'payment_intent.succeeded' });
    await expect(
      walletService.processWebhook('stripe', stripeBody, signWebhook(stripeBody), JSON.parse(stripeBody)),
    ).rejects.toMatchObject({ response: { code: 'WEBHOOK_PROVIDER_UNSUPPORTED' } });

    // Native Razorpay payment.captured event
    const nativeCapturePayload = {
      event: 'payment.captured',
      payload: {
        payment: {
          entity: {
            id: 'pay_gw_native_1',
            order_id: 'order_native_1',
            amount: 50000,
            currency: 'INR',
            status: 'captured',
          },
        },
      },
    };
    const nativeRaw = JSON.stringify(nativeCapturePayload);
    const capRes = await walletService.processWebhook(
      'razorpay',
      nativeRaw,
      signWebhook(nativeRaw),
      nativeCapturePayload,
      { 'x-razorpay-event-id': 'evt_rzp_cap_1' },
    );
    expect(capRes.processed).toBe(true);
    expect(capRes.idempotentReplay).toBe(false);
    expect(state.payments.get('pay_native_1').status).toBe(PaymentStatus.CAPTURED);
    expect(state.wallets.get('cust_1').balancePaise).toBe(465000); // 400000 + 50000 + 15000

    // Duplicate webhook event returns idempotentReplay and credits nothing more
    const dupRes = await walletService.processWebhook(
      'razorpay',
      nativeRaw,
      signWebhook(nativeRaw),
      nativeCapturePayload,
      { 'x-razorpay-event-id': 'evt_rzp_cap_1' },
    );
    expect(dupRes.idempotentReplay).toBe(true);
    expect(state.wallets.get('cust_1').balancePaise).toBe(465000);

    // Out-of-order payment.failed arrives AFTER capture -> does NOT downgrade CAPTURED
    const lateFailPayload = {
      event: 'payment.failed',
      payload: {
        payment: {
          entity: {
            id: 'pay_gw_native_1',
            order_id: 'order_native_1',
            amount: 50000,
            currency: 'INR',
            status: 'failed',
          },
        },
      },
    };
    const lateFailRaw = JSON.stringify(lateFailPayload);
    await walletService.processWebhook(
      'razorpay',
      lateFailRaw,
      signWebhook(lateFailRaw),
      lateFailPayload,
      { 'x-razorpay-event-id': 'evt_rzp_late_fail' },
    );
    expect(state.payments.get('pay_native_1').status).toBe(PaymentStatus.CAPTURED);

    // Valid payment.failed transitions INITIATED -> FAILED
    state.payments.set('pay_fail_1', {
      id: 'pay_fail_1',
      userId: 'cust_2',
      provider: 'razorpay',
      gatewayOrderId: 'order_fail_1',
      gatewayPaymentId: null,
      amountPaise: 20000,
      bonusPaise: 0,
      currency: 'INR',
      status: PaymentStatus.INITIATED,
      paymentMethod: 'CARD',
      idempotencyKey: 'rcg_fail_1',
    });
    const failPayload = {
      event: 'payment.failed',
      payload: {
        payment: {
          entity: { id: 'pay_gw_fail_1', order_id: 'order_fail_1', status: 'failed' },
        },
      },
    };
    const failRaw = JSON.stringify(failPayload);
    await walletService.processWebhook('razorpay', failRaw, signWebhook(failRaw), failPayload, {
      'x-razorpay-event-id': 'evt_rzp_fail_1',
    });
    expect(state.payments.get('pay_fail_1').status).toBe(PaymentStatus.FAILED);

    // SOURCE_GATEWAY refund: Razorpay returns pending -> Refund PENDING, Payment stays CAPTURED, Wallet unchanged
    globalThis.fetch = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({ id: 'rfnd_gw_1', payment_id: 'pay_gw_native_1', amount: 25000, status: 'pending' }),
        { status: 200 },
      ),
    ) as unknown as typeof fetch;

    const pendingRefund = (await adminController.processRefund(
      { sub: 'admin_1', role: UserRole.ADMIN },
      {
        paymentId: 'pay_native_1',
        amountPaise: 25000,
        reason: 'Source bank reversal requested',
        refundTarget: RefundTarget.SOURCE_GATEWAY,
        idempotencyKey: 'ref_gw_idem_1',
      },
    )) as any;
    expect(pendingRefund.status).toBe('PENDING');
    expect(pendingRefund.refundTarget).toBe(RefundTarget.SOURCE_GATEWAY);
    expect(pendingRefund.gatewayRefundId).toBe('rfnd_gw_1');
    expect(state.wallets.get('cust_1').balancePaise).toBe(465000); // Never double-credited to wallet
    expect(state.payments.get('pay_native_1').status).toBe(PaymentStatus.CAPTURED);

    // Gateway failure frees capacity if second refund attempt is rejected
    globalThis.fetch = vi.fn().mockResolvedValueOnce(
      new Response(JSON.stringify({ error: { description: 'Bank decline' } }), { status: 400 }),
    ) as unknown as typeof fetch;
    await expect(
      adminController.processRefund(
        { sub: 'admin_1', role: UserRole.ADMIN },
        {
          paymentId: 'pay_native_1',
          amountPaise: 25000,
          reason: 'Second attempt',
          refundTarget: RefundTarget.SOURCE_GATEWAY,
          idempotencyKey: 'ref_gw_fail_1',
        },
      ),
    ).rejects.toThrow(BadRequestException);
    const failedRefund = [...state.refunds.values()].find(
      (r) => r.idempotencyKey === 'ref_gw_fail_1',
    );
    expect(failedRefund?.status).toBe('FAILED');

    // Native refund.processed webhook updates Refund PENDING -> PROCESSED & Payment CAPTURED -> PARTIALLY_REFUNDED
    const refundProcPayload = {
      event: 'refund.processed',
      payload: {
        refund: {
          entity: { id: 'rfnd_gw_1', payment_id: 'pay_gw_native_1', amount: 25000, status: 'processed' },
        },
      },
    };
    const refundProcRaw = JSON.stringify(refundProcPayload);
    await walletService.processWebhook(
      'razorpay',
      refundProcRaw,
      signWebhook(refundProcRaw),
      refundProcPayload,
      { 'x-razorpay-event-id': 'evt_rzp_ref_proc_1' },
    );
    expect(state.refunds.get(pendingRefund.id).status).toBe('PROCESSED');
    expect(state.payments.get('pay_native_1').status).toBe(PaymentStatus.PARTIALLY_REFUNDED);
    expect(state.wallets.get('cust_1').balancePaise).toBe(465000);
  });

  it('enforces Pooja order idempotencyKey, server pricing (310000 paise), and rollback on insufficient wallet balance', async () => {
    const { prisma, state } = createStatefulWalletPrismaHarness();
    const walletService = new WalletService(prisma, mockJobs, new HmacPaymentGatewayAdapter());
    const astrologyService = new AstrologyService(
      prisma,
      { getJson: vi.fn(), setJson: vi.fn() } as any,
      walletService,
    );

    const o1 = await astrologyService.createPoojaOrder('cust_1', {
      serviceId: 'navagraha-shanti-pooja',
      sankalpName: 'Seeker One',
      gotra: 'Kashyap',
      preferredDate: '2026-12-20',
      idempotencyKey: 'pooja_idem_unique_1',
    });
    expect(o1.amountPaise).toBe(310000);
    expect(o1.idempotencyKey).toBe('pooja_idem_unique_1');
    expect(state.wallets.get('cust_1').balancePaise).toBe(90000); // 400000 - 310000

    state.platformSetting.maintenanceMode = true;
    await expect(astrologyService.createPoojaOrder('cust_1', {
      serviceId: 'navagraha-shanti-pooja', sankalpName: 'Seeker One', gotra: 'Kashyap',
      preferredDate: '2026-12-20', idempotencyKey: 'pooja_maintenance',
    })).rejects.toMatchObject({ status: 503, response: { code: 'MAINTENANCE_MODE' } });
    expect(state.poojaOrders.size).toBe(1);

    // Replay returns exact order with zero extra debits
    const o1Replay = await astrologyService.createPoojaOrder('cust_1', {
      serviceId: 'navagraha-shanti-pooja',
      sankalpName: 'Seeker One',
      gotra: 'Kashyap',
      preferredDate: '2026-12-20',
      idempotencyKey: 'pooja_idem_unique_1',
    });
    expect(o1Replay.id).toBe(o1.id);
    state.platformSetting.maintenanceMode = false;
    expect(state.wallets.get('cust_1').balancePaise).toBe(90000);

    // Mismatched parameter with same idempotency key rejects 409
    await expect(
      astrologyService.createPoojaOrder('cust_1', {
        serviceId: 'navagraha-shanti-pooja',
        sankalpName: 'Different Person',
        gotra: 'Kashyap',
        preferredDate: '2026-12-20',
        idempotencyKey: 'pooja_idem_unique_1',
      }),
    ).rejects.toBeInstanceOf(ConflictException);

    // Insufficient balance rolls back completely (remaining cust_1 balance 90000 < 310000)
    const beforeCount = state.poojaOrders.size;
    await expect(
      astrologyService.createPoojaOrder('cust_1', {
        serviceId: 'navagraha-shanti-pooja',
        sankalpName: 'Seeker One',
        preferredDate: '2026-12-21',
        idempotencyKey: 'pooja_idem_insufficient',
      }),
    ).rejects.toMatchObject({ response: { code: 'INSUFFICIENT_WALLET_BALANCE' } });
    expect(state.poojaOrders.size).toBe(beforeCount);
    expect(state.wallets.get('cust_1').balancePaise).toBe(90000);
  });

  describe('HTTP Integration: Auto-Recharge, Transaction Filters & Admin Refunds RBAC/Filters', () => {
    let app: INestApplication;
    let harness: ReturnType<typeof createStatefulWalletPrismaHarness>;
    let customerToken: string;
    let customer2Token: string;
    let adminToken: string;

    beforeAll(async () => {
      process.env.NODE_ENV = 'test';
      process.env.SKIP_DB_CONNECT = 'true';
      process.env.SKIP_REDIS_CONNECT = 'true';
      harness = createStatefulWalletPrismaHarness();

      const mockRedis = {
        checkHealth: vi.fn().mockResolvedValue({ status: 'up', latencyMs: 1 }),
        getJson: vi.fn().mockResolvedValue(null),
        setJson: vi.fn().mockResolvedValue(undefined),
        getString: vi.fn().mockResolvedValue(null),
        setString: vi.fn().mockResolvedValue(false),
        del: vi.fn().mockResolvedValue(undefined),
        evalScript: vi.fn().mockResolvedValue({ ok: false, error: 'SKIP_REDIS_CONNECT' }),
        tryAcquireLock: vi.fn().mockResolvedValue('unavailable'),
        releaseLock: vi.fn().mockResolvedValue(undefined),
      };

      const moduleRef = await Test.createTestingModule({
        imports: [AppModule],
      })
        .overrideProvider(PrismaService)
        .useValue(harness.prisma)
        .overrideProvider(RedisService)
        .useValue(mockRedis)
        .overrideProvider('BullQueue_astrodev-notifications')
        .useValue({ add: vi.fn() })
        .overrideProvider('BullQueue_astrodev-reconciliation')
        .useValue({ add: vi.fn() })
        .compile();

      app = moduleRef.createNestApplication({ rawBody: true });
      app.setGlobalPrefix('api');
      app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
      app.useGlobalFilters(new GlobalExceptionFilter());
      app.useGlobalInterceptors(new ResponseEnvelopeInterceptor());
      await app.init();

      const jwt = app.get(JwtService);
      const secret = getJwtAccessSecret();
      customerToken = await jwt.signAsync(
        { sub: 'cust_1', role: UserRole.CUSTOMER, sessionId: 'sess_cust_1' },
        { secret },
      );
      customer2Token = await jwt.signAsync(
        { sub: 'cust_2', role: UserRole.CUSTOMER, sessionId: 'sess_cust_2' },
        { secret },
      );
      adminToken = await jwt.signAsync(
        { sub: 'admin_1', role: UserRole.ADMIN, sessionId: 'sess_admin_1' },
        { secret },
      );
    });

    afterAll(async () => {
      if (app) await app.close();
    });

    it('secures GET/PUT /api/v1/wallet/auto-recharge, validates policy minimum, and exposes disabled recurring execution status', async () => {
      await request(app.getHttpServer()).get('/api/v1/wallet/auto-recharge').expect(401);

      const defaultRes = await request(app.getHttpServer())
        .get('/api/v1/wallet/auto-recharge')
        .set('Authorization', `Bearer ${customerToken}`)
        .expect(200);
      expect(defaultRes.body.data.enabled).toBe(false);
      expect(defaultRes.body.data.executionAvailable).toBe(false);
      expect(defaultRes.body.data.executionStatus).toBe('PREFERENCE_ONLY_UNCONFIGURED');

      // Below threshold Zod boundary
      await request(app.getHttpServer())
        .put('/api/v1/wallet/auto-recharge')
        .set('Authorization', `Bearer ${customerToken}`)
        .send({ enabled: true, thresholdInr: 10, topupInr: 499, paymentMethod: 'UPI' })
        .expect(400);

      // Below PlatformSetting.minRechargeInr (199)
      const belowPolicy = await request(app.getHttpServer())
        .put('/api/v1/wallet/auto-recharge')
        .set('Authorization', `Bearer ${customerToken}`)
        .send({ enabled: true, thresholdInr: 100, topupInr: 100, paymentMethod: 'UPI' })
        .expect(400);
      expect(belowPolicy.body.error.code).toBe('RECHARGE_BELOW_MINIMUM');

      // Valid idempotent update & cross-user isolation
      const savedRes = await request(app.getHttpServer())
        .put('/api/v1/wallet/auto-recharge')
        .set('Authorization', `Bearer ${customerToken}`)
        .send({ enabled: true, thresholdInr: 150, topupInr: 499, paymentMethod: 'CARD' })
        .expect(200);
      expect(savedRes.body.data.enabled).toBe(true);
      expect(savedRes.body.data.thresholdPaise).toBe(15000);
      expect(savedRes.body.data.topupPaise).toBe(49900);
      expect(savedRes.body.data.executionAvailable).toBe(false);

      const cust2Res = await request(app.getHttpServer())
        .get('/api/v1/wallet/auto-recharge')
        .set('Authorization', `Bearer ${customer2Token}`)
        .expect(200);
      expect(cust2Res.body.data.enabled).toBe(false);
    });

    it('enforces ADMIN RBAC and pagination/target/status filters on GET /api/v1/admin/refunds', async () => {
      await request(app.getHttpServer())
        .get('/api/v1/admin/refunds')
        .set('Authorization', `Bearer ${customerToken}`)
        .expect(403);

      harness.state.payments.set('pay_hist_1', {
        id: 'pay_hist_1',
        userId: 'cust_1',
        provider: 'razorpay',
        gatewayOrderId: 'order_hist_1',
        gatewayPaymentId: 'pay_gw_hist_1',
        amountPaise: 50000,
        bonusPaise: 0,
        currency: 'INR',
        status: PaymentStatus.CAPTURED,
        paymentMethod: 'UPI',
        idempotencyKey: 'rcg_hist_1',
      });

      await request(app.getHttpServer())
        .post('/api/v1/admin/refunds')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          paymentId: 'pay_hist_1',
          amountPaise: 10000,
          reason: 'Customer wallet goodwill credit',
          refundTarget: RefundTarget.WALLET,
          idempotencyKey: 'adm_hist_ref_1',
        })
        .expect(201);

      const listRes = await request(app.getHttpServer())
        .get('/api/v1/admin/refunds?refundTarget=WALLET&status=PROCESSED&page=1&limit=10')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);
      expect(listRes.body.success).toBe(true);
      expect(listRes.body.data).toHaveLength(1);
      expect(listRes.body.data[0].refundTarget).toBe(RefundTarget.WALLET);
      expect(listRes.body.data[0].payment.gatewayOrderId).toBe('order_hist_1');
      expect(listRes.body.meta.total).toBe(1);
    });
  });
});
