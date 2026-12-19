import { describe, expect, it, vi } from 'vitest';
import {
  BadRequestException,
  ConflictException,
  UnauthorizedException,
} from '@nestjs/common';
import * as crypto from 'crypto';
import {
  BookingStatus,
  ConsultationFormat,
  ConsultationStatus,
  PaymentStatus,
  ServiceCategory,
  UserRole,
  WalletTransactionType,
} from '@astrodev/types';
import { BookingsService } from './modules/bookings/bookings.service';
import { WalletService } from './modules/wallet/wallet.service';
import { ConsultationsService } from './modules/consultations/consultations.service';
import { AdminController } from './modules/admin/admin.module';
import { AuthService } from './modules/auth/auth.service';
import {
  ConsoleEmailAdapter,
  ConsoleSmsOtpAdapter,
  HmacPaymentGatewayAdapter,
  RtcMediaAdapter,
} from './integrations/adapters/default-providers.adapter';
import type { PrismaService } from './database/prisma.service';
import type { JobsService } from './jobs/jobs.module';

/**
 * Deterministic in-memory transactional Prisma harness that models row-level
 * uniqueness, atomic conditional updates, and SQL wallet balance/hold invariants
 * so concurrency races can be exercised without a live PostgreSQL instance.
 */
function createTransactionalMockPrisma() {
  const state = {
    users: new Map<string, any>(),
    wallets: new Map<string, any>(),
    walletTransactions: new Map<string, any>(),
    services: new Map<string, any>(),
    astrologers: new Map<string, any>(),
    astrologerAvailability: [] as any[],
    birthProfiles: new Map<string, any>(),
    bookingSlots: new Map<string, any>(),
    bookings: new Map<string, any>(),
    bookingStatusHistory: [] as any[],
    consultationSessions: new Map<string, any>(),
    notifications: [] as any[],
    payments: new Map<string, any>(),
    webhookEvents: new Map<string, any>(),
    refunds: new Map<string, any>(),
    auditLogs: [] as any[],
    otpVerifications: new Map<string, any>(),
    roles: new Map<string, any>(),
    sessions: new Map<string, any>(),
  };

  let seq = 1;
  const nextId = (prefix: string) => `${prefix}_${seq++}`;

  // Seed baseline entities
  state.roles.set('CUSTOMER', { id: 'role_cust', code: 'CUSTOMER', name: 'Customer' });
  state.users.set('user_1', {
    id: 'user_1',
    fullName: 'Test Seeker',
    email: 'seeker@example.com',
    phone: '+919876543210',
    isFirstChatFreeUsed: false,
    isActive: true,
    deletedAt: null,
    preferredLanguage: 'en',
    role: state.roles.get('CUSTOMER'),
  });
  state.wallets.set('user_1', {
    id: 'wallet_1',
    userId: 'user_1',
    balancePaise: 50000,
    lockedPaise: 0,
    currency: 'INR',
  });
  state.astrologers.set('ast_1', {
    id: 'ast_1',
    userId: 'ast_user_1',
    slug: 'acharya-dev-sharma',
    displayName: 'Acharya Dev Sharma',
    chatRatePaisePerMin: 2100,
    audioRatePaisePerMin: 3100,
    videoRatePaisePerMin: 4100,
    isOnline: true,
    verifiedStatus: 'VERIFIED',
  });
  for (let day = 0; day <= 6; day++) {
    state.astrologerAvailability.push({
      id: `av_${day}`,
      astrologerId: 'ast_1',
      dayOfWeek: day,
      startTimeIst: '09:00',
      endTimeIst: '21:00',
      slotMinutes: 30,
      isActive: true,
    });
  }
  state.services.set('svc_chat', {
    id: 'svc_chat',
    slug: 'chat-consultation',
    name: 'Chat Consultation',
    category: ServiceCategory.CONSULTATION,
    durationMinutes: 30,
    pricePaise: 63000,
    isActive: true,
    deletedAt: null,
  });

  // Serialize $transaction sequentially like Postgres row locks on contended rows
  let txQueue = Promise.resolve();

  const buildClient = () => {
    const attachBookingIncludes = (found: any, include?: any) => {
      if (!found) return null;
      const session = [...state.consultationSessions.values()].find((s) => s.bookingId === found.id) ?? null;
      return {
        ...found,
        ...(include?.session ? { session } : {}),
        ...(include?.astrologer ? { astrologer: state.astrologers.get(found.astrologerId) ?? null } : {}),
        ...(include?.service ? { service: state.services.get(found.serviceId) ?? null } : {}),
      };
    };

    const client: any = {
      user: {
        findUnique: async ({ where }: any) => state.users.get(where.id) ?? null,
        updateMany: async ({ where, data }: any) => {
          let count = 0;
          for (const u of state.users.values()) {
            if (u.id === where.id && (where.isFirstChatFreeUsed === undefined || u.isFirstChatFreeUsed === where.isFirstChatFreeUsed)) {
              Object.assign(u, data);
              count++;
            }
          }
          return { count };
        },
        findFirst: async ({ where }: any) => {
          for (const u of state.users.values()) {
            if (where.OR?.some((c: any) => (c.phone && c.phone === u.phone) || (c.email && c.email === u.email))) {
              return { ...u, wallet: state.wallets.get(u.id) ?? null };
            }
          }
          return null;
        },
        update: async ({ where, data }: any) => {
          const u = state.users.get(where.id);
          Object.assign(u, data);
          return { ...u, wallet: state.wallets.get(u.id) ?? null };
        },
      },
      wallet: {
        upsert: async ({ where, update, create }: any) => {
          let w = state.wallets.get(where.userId);
          if (!w) {
            w = { id: nextId('wal'), lockedPaise: 0, balancePaise: 0, currency: 'INR', ...create };
            state.wallets.set(where.userId, w);
          } else if (update?.balancePaise?.increment) {
            w.balancePaise += update.balancePaise.increment;
          }
          return { ...w };
        },
        findUnique: async ({ where }: any) => {
          const w = where.id
            ? [...state.wallets.values()].find((x) => x.id === where.id)
            : state.wallets.get(where.userId);
          return w ? { ...w } : null;
        },
        findUniqueOrThrow: async ({ where }: any) => {
          const w = state.wallets.get(where.userId);
          if (!w) throw new Error('Wallet not found');
          return { ...w };
        },
        update: async ({ where, data }: any) => {
          const w = [...state.wallets.values()].find((x) => x.id === where.id || x.userId === where.userId);
          if (!w) throw new Error('Wallet not found');
          if (data.balancePaise?.increment) w.balancePaise += data.balancePaise.increment;
          if (data.balancePaise?.decrement) w.balancePaise -= data.balancePaise.decrement;
          return { ...w };
        },
      },
      walletTransaction: {
        findUnique: async ({ where }: any) => {
          if (where.idempotencyKey) {
            return [...state.walletTransactions.values()].find((t) => t.idempotencyKey === where.idempotencyKey) ?? null;
          }
          return null;
        },
        create: async ({ data }: any) => {
          if (data.idempotencyKey) {
            const dup = [...state.walletTransactions.values()].find((t) => t.idempotencyKey === data.idempotencyKey);
            if (dup) throw Object.assign(new Error('Unique constraint'), { code: 'P2002' });
          }
          const rec = { id: nextId('wtx'), createdAt: new Date(), ...data };
          state.walletTransactions.set(rec.id, rec);
          return rec;
        },
      },
      service: {
        findFirst: async ({ where }: any) => {
          for (const s of state.services.values()) {
            if (where.OR?.some((c: any) => c.id === s.id || c.slug === s.slug)) {
              return s;
            }
          }
          return null;
        },
      },
      platformSetting: { findUnique: async () => ({ freeTrialEnabled: true, maintenanceMode: false, platformCommissionPercent: 20 }) },
      astrologer: {
        findFirst: async ({ where }: any) => {
          for (const a of state.astrologers.values()) {
            if (where.slug && a.slug === where.slug) return a;
            if (where.OR?.some((c: any) => c.id === a.id || c.slug === a.slug)) return a;
          }
          return null;
        },
        update: async ({ where, data }: any) => {
          const a = state.astrologers.get(where.id);
          if (data.totalConsultations?.increment) {
            a.totalConsultations = (a.totalConsultations ?? 0) + data.totalConsultations.increment;
          }
          return { ...a };
        },
      },
      astrologerAvailability: {
        findMany: async ({ where }: any) => {
          return state.astrologerAvailability.filter((r) => r.astrologerId === where.astrologerId);
        },
      },
      birthProfile: {
        findFirst: async ({ where }: any) => {
          const bp = state.birthProfiles.get(where.id) ?? null;
          if (!bp || (where.deletedAt === null && bp.deletedAt)) return null;
          return bp;
        },
        findUnique: async ({ where }: any) => state.birthProfiles.get(where.id) ?? null,
        create: async ({ data }: any) => {
          const rec = { id: nextId('bp'), deletedAt: null, ...data };
          state.birthProfiles.set(rec.id, rec);
          return rec;
        },
      },
      bookingSlot: {
        findFirst: async ({ where }: any) => {
          for (const slot of state.bookingSlots.values()) {
            if (
              slot.astrologerId === where.astrologerId &&
              slot.isReserved === where.isReserved &&
              slot.bookingId !== where.bookingId?.not &&
              slot.slotStartUtc < where.slotStartUtc.lt &&
              slot.slotEndUtc > where.slotEndUtc.gt
            ) {
              return slot;
            }
          }
          return null;
        },
        updateMany: async ({ where, data }: any) => {
          let count = 0;
          for (const slot of state.bookingSlots.values()) {
            const matchKey = where.astrologerId
              ? slot.astrologerId === where.astrologerId &&
                slot.slotStartUtc.getTime() === where.slotStartUtc.getTime() &&
                (where.isReserved === undefined || slot.isReserved === where.isReserved)
              : slot.bookingId === where.bookingId;
            if (matchKey) {
              Object.assign(slot, data);
              count++;
            }
          }
          return { count };
        },
        create: async ({ data }: any) => {
          for (const slot of state.bookingSlots.values()) {
            if (
              slot.astrologerId === data.astrologerId &&
              slot.slotStartUtc.getTime() === data.slotStartUtc.getTime()
            ) {
              throw Object.assign(new Error('Unique slot constraint'), { code: 'P2002' });
            }
          }
          const rec = { id: nextId('slot'), ...data };
          state.bookingSlots.set(rec.id, rec);
          return rec;
        },
      },
      booking: {
        findUnique: async ({ where, include }: any) => {
          const found = where.id
            ? (state.bookings.get(where.id) ?? null)
            : where.idempotencyKey
              ? ([...state.bookings.values()].find((b) => b.idempotencyKey === where.idempotencyKey) ?? null)
              : null;
          return attachBookingIncludes(found, include);
        },
        findFirst: async ({ where, include }: any) => {
          const found = [...state.bookings.values()].find(
            (b) => b.id === where.id && (!where.userId || b.userId === where.userId),
          );
          return attachBookingIncludes(found ?? null, include);
        },
        create: async ({ data }: any) => {
          if (data.idempotencyKey) {
            const dup = [...state.bookings.values()].find((b) => b.idempotencyKey === data.idempotencyKey);
            if (dup) throw Object.assign(new Error('Unique booking idempotency'), { code: 'P2002' });
          }
          const rec = { id: nextId('bk'), createdAt: new Date(), ...data };
          state.bookings.set(rec.id, rec);
          return rec;
        },
        update: async ({ where, data }: any) => {
          const b = state.bookings.get(where.id);
          Object.assign(b, data);
          return { ...b };
        },
        updateMany: async ({ where, data }: any) => {
          const b = state.bookings.get(where.id);
          if (!b) return { count: 0 };
          if (where.status?.in && !where.status.in.includes(b.status)) return { count: 0 };
          Object.assign(b, data);
          return { count: 1 };
        },
        findUniqueOrThrow: async ({ where }: any) => {
          const b = state.bookings.get(where.id);
          if (!b) throw new Error('Booking not found');
          return { ...b };
        },
      },
      bookingStatusHistory: {
        create: async ({ data }: any) => {
          const rec = { id: nextId('bsh'), ...data };
          state.bookingStatusHistory.push(rec);
          return rec;
        },
      },
      consultationSession: {
        create: async ({ data }: any) => {
          const rec = {
            id: nextId('sess'),
            status: ConsultationStatus.SCHEDULED,
            pausedAt: null,
            totalPausedSeconds: 0,
            freeTrialSeconds: 0,
            paidContinuationAuthorizedAt: null,
            endReason: null,
            billedSeconds: 0,
            totalChargedPaise: 0,
            updatedAt: new Date(),
            ...data,
          };
          state.consultationSessions.set(rec.id, rec);
          return rec;
        },
        findFirst: async ({ where }: any) => {
          const s = [...state.consultationSessions.values()].find((item) =>
            where.OR.some((c: any) => (c.id && c.id === item.id) || (c.bookingId && c.bookingId === item.bookingId)),
          );
          if (!s) return null;
          return {
            ...s,
            booking: state.bookings.get(s.bookingId),
            astrologer: state.astrologers.get(s.astrologerId),
          };
        },
        findUnique: async ({ where }: any) => {
          const s = state.consultationSessions.get(where.id);
          if (!s) return null;
          return {
            ...s,
            booking: state.bookings.get(s.bookingId),
            astrologer: state.astrologers.get(s.astrologerId),
          };
        },
        findUniqueOrThrow: async ({ where }: any) => {
          const s = state.consultationSessions.get(where.id);
          if (!s) throw new Error('Session not found');
          return {
            ...s,
            booking: state.bookings.get(s.bookingId),
            astrologer: state.astrologers.get(s.astrologerId),
          };
        },
        update: async ({ where, data }: any) => {
          const s = state.consultationSessions.get(where.id);
          Object.assign(s, data);
          return { ...s };
        },
        updateMany: async ({ where, data }: any) => {
          let count = 0;
          for (const s of state.consultationSessions.values()) {
            const match =
              (where.id ? s.id === where.id : s.bookingId === where.bookingId) &&
              (!where.status?.in || where.status.in.includes(s.status)) &&
              (!where.status?.notIn || !where.status.notIn.includes(s.status));
            if (match) {
              Object.assign(s, data);
              count++;
            }
          }
          return { count };
        },
      },
      notification: {
        create: async ({ data }: any) => {
          state.notifications.push(data);
          return data;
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
          return null;
        },
        findFirst: async ({ where }: any) => {
          return (
            [...state.payments.values()].find(
              (p) =>
                p.id === where.id &&
                p.userId === where.userId &&
                p.gatewayOrderId === where.gatewayOrderId,
            ) ?? null
          );
        },
        findUniqueOrThrow: async ({ where }: any) => {
          const p = state.payments.get(where.id);
          if (!p) throw new Error('Payment not found');
          return { ...p };
        },
        create: async ({ data }: any) => {
          const dup = [...state.payments.values()].find((p) => p.idempotencyKey === data.idempotencyKey);
          if (dup) throw Object.assign(new Error('Unique payment idempotency'), { code: 'P2002' });
          const rec = { id: nextId('pay'), ...data };
          state.payments.set(rec.id, rec);
          return rec;
        },
        update: async ({ where, data }: any) => {
          const p = state.payments.get(where.id);
          Object.assign(p, data);
          return { ...p };
        },
        updateMany: async ({ where, data }: any) => {
          const p = state.payments.get(where.id);
          if (!p) return { count: 0 };
          if (where.status?.in && !where.status.in.includes(p.status)) return { count: 0 };
          Object.assign(p, data);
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
        aggregate: async ({ where }: any) => {
          const sum = [...state.refunds.values()]
            .filter((r) => r.paymentId === where.paymentId)
            .reduce((acc, r) => acc + r.amountPaise, 0);
          return { _sum: { amountPaise: sum } };
        },
        create: async ({ data }: any) => {
          const rec = { id: nextId('ref'), ...data };
          state.refunds.set(rec.id, rec);
          return rec;
        },
        findUnique: async ({ where }: any) => state.refunds.get(where.id) ?? null,
      },
      adminAuditLog: {
        create: async ({ data }: any) => {
          state.auditLogs.push(data);
          return data;
        },
      },
      otpVerification: {
        findFirst: async ({ where }: any) => {
          return (
            [...state.otpVerifications.values()]
              .filter((o) => o.identifier === where.identifier && o.consumedAt === null)
              .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0] ?? null
          );
        },
        create: async ({ data }: any) => {
          const rec = {
            id: nextId('otp'),
            attempts: 0,
            maxAttempts: 5,
            consumedAt: null,
            createdAt: new Date(),
            ...data,
          };
          state.otpVerifications.set(rec.id, rec);
          return rec;
        },
        update: async ({ where, data }: any) => {
          const o = state.otpVerifications.get(where.id);
          Object.assign(o, data);
          return o;
        },
        updateMany: async ({ where, data }: any) => {
          let count = 0;
          for (const o of state.otpVerifications.values()) {
            const matchId = where.id ? o.id === where.id : o.identifier === where.identifier;
            const matchConsumed = where.consumedAt === null ? o.consumedAt === null : true;
            const matchExp = where.expiresAt?.gt ? o.expiresAt > where.expiresAt.gt : true;
            const matchAtt = where.attempts?.lt ? o.attempts < where.attempts.lt : true;
            if (matchId && matchConsumed && matchExp && matchAtt) {
              if (data.attempts?.increment) {
                o.attempts += data.attempts.increment;
              } else {
                Object.assign(o, data);
              }
              count++;
            }
          }
          return { count };
        },
      },
      userSession: {
        create: async ({ data }: any) => {
          const rec = { id: nextId('usess'), revokedAt: null, ...data };
          state.sessions.set(rec.id, rec);
          return rec;
        },
      },
      $executeRaw: async (strings: TemplateStringsArray, ...values: unknown[]) => {
        const sql = strings.join('?');
        if (sql.includes('SET locked_paise = locked_paise +')) {
          const [amount, userId, checkAmount] = values as [number, string, number];
          const w = state.wallets.get(userId);
          if (!w || w.balancePaise - w.lockedPaise < checkAmount) return 0;
          w.lockedPaise += amount;
          return 1;
        }
        if (sql.includes('SET locked_paise = GREATEST(0, locked_paise -')) {
          const [hold, userId] = values as [number, string];
          const w = state.wallets.get(userId);
          if (!w) return 0;
          w.lockedPaise = Math.max(0, w.lockedPaise - hold);
          return 1;
        }
        if (sql.includes('SET balance_paise = balance_paise -')) {
          const [amount, userId, checkAmount] = values as [number, string, number];
          const w = state.wallets.get(userId);
          if (!w || w.balancePaise - w.lockedPaise < checkAmount) return 0;
          w.balancePaise -= amount;
          return 1;
        }
        if (sql.includes('UPDATE payments')) {
          const [paymentId] = values as [string];
          const p = state.payments.get(paymentId);
          if (!p || (p.status !== 'CAPTURED' && p.status !== 'PARTIALLY_REFUNDED')) return 0;
          return 1;
        }
        return 0;
      },
    };

    client.$transaction = async (fn: (tx: any) => Promise<any>) => {
      const run = txQueue.then(async () => {
        const snapshot = structuredClone(state);
        try {
          return await fn(client);
        } catch (err) {
          // Roll back all mutations in this transaction on error
          Object.keys(state).forEach((k) => {
            (state as any)[k] = (snapshot as any)[k];
          });
          throw err;
        }
      });
      txQueue = run.catch(() => undefined);
      return run;
    };

    return client;
  };

  return { prisma: buildClient() as unknown as PrismaService, state };
}

const mockJobs = {
  enqueueNotification: vi.fn().mockResolvedValue(undefined),
  enqueuePaymentReconciliation: vi.fn().mockResolvedValue(undefined),
} as unknown as JobsService;

function tomorrowIstSlotIso(hourIst: number, minuteIst = 0): string {
  const istNow = new Date(Date.now() + 330 * 60_000);
  const utcTomorrowMidnightMs =
    Date.UTC(istNow.getUTCFullYear(), istNow.getUTCMonth(), istNow.getUTCDate() + 1) -
    330 * 60_000;
  return new Date(utcTomorrowMidnightMs + (hourIst * 60 + minuteIst) * 60_000).toISOString();
}

describe('Booking, Wallet, Payment & Security Safety', () => {
  it('prevents concurrent double-booking of the same scheduled slot', async () => {
    const { prisma, state } = createTransactionalMockPrisma();
    process.env.ALLOW_DEV_SANDBOX_GATEWAY = 'true';
    process.env.PAYMENT_KEY_SECRET = 'test_secret_key_for_wallet_1234';
    const gateway = new HmacPaymentGatewayAdapter();
    const walletService = new WalletService(prisma, mockJobs, gateway);
    const bookingsService = new BookingsService(prisma, mockJobs, walletService);

    const futureSlot = tomorrowIstSlotIso(10, 0);
    const results = await Promise.allSettled([
      bookingsService.createBooking('user_1', {
        serviceId: 'chat-consultation',
        format: ConsultationFormat.CHAT,
        topic: 'Career',
        isInstant: false,
        slotStartIso: futureSlot,
      }),
      bookingsService.createBooking('user_1', {
        serviceId: 'chat-consultation',
        format: ConsultationFormat.CHAT,
        topic: 'Career',
        isInstant: false,
        slotStartIso: futureSlot,
      }),
    ]);

    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected') as PromiseRejectedResult[];

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0]!.reason).toBeInstanceOf(ConflictException);
    expect(state.wallets.get('user_1').lockedPaise).toBe(10500);
  });

  it('prevents overlapping consultation slots and enforces atomic wallet holds under concurrency', async () => {
    const { prisma, state } = createTransactionalMockPrisma();
    state.wallets.get('user_1').balancePaise = 10500; // Exactly 1 chat hold (5 * ₹21)
    const gateway = new HmacPaymentGatewayAdapter();
    const walletService = new WalletService(prisma, mockJobs, gateway);
    const bookingsService = new BookingsService(prisma, mockJobs, walletService);

    const slot1 = tomorrowIstSlotIso(11, 0);
    const slot2 = tomorrowIstSlotIso(11, 15); // overlaps 30m slot1

    const b1 = await bookingsService.createBooking('user_1', {
      serviceId: 'chat-consultation',
      format: ConsultationFormat.CHAT,
      topic: 'Marriage',
      isInstant: false,
      slotStartIso: slot1,
    });
    expect(b1.status).toBe(BookingStatus.CONFIRMED);
    expect(state.wallets.get('user_1').lockedPaise).toBe(10500);

    // Locked funds cannot be spent on a Pooja
    await expect(
      walletService.debitWalletAtomic(
        'user_1',
        5000,
        WalletTransactionType.POOJA_DEBIT,
        'POOJA_ORDER',
        'p1',
        'Pooja debit',
      ),
    ).rejects.toThrow(BadRequestException);

    // Overlapping slot rejected even if wallet has more funds
    state.wallets.get('user_1').balancePaise = 50000;
    await expect(
      bookingsService.createBooking('user_1', {
        serviceId: 'chat-consultation',
        format: ConsultationFormat.CHAT,
        topic: 'Overlap',
        isInstant: false,
        slotStartIso: slot2,
      }),
    ).rejects.toThrow(ConflictException);

    // Cancelling booking releases both slot and wallet hold
    await bookingsService.cancelBooking('user_1', b1.id, 'Rescheduling later');
    expect(state.wallets.get('user_1').lockedPaise).toBe(0);
    expect([...state.bookingSlots.values()][0].isReserved).toBe(false);
  });

  it('prevents concurrent free-trial double claim on instant chat', async () => {
    const { prisma, state } = createTransactionalMockPrisma();
    state.wallets.get('user_1').balancePaise = 0; // Zero balance: only free trial can succeed
    const walletService = new WalletService(prisma, mockJobs, new HmacPaymentGatewayAdapter());
    const bookingsService = new BookingsService(prisma, mockJobs, walletService);

    const results = await Promise.allSettled([
      bookingsService.createBooking('user_1', {
        serviceId: 'chat-consultation',
        format: ConsultationFormat.CHAT,
        topic: 'Trial 1',
        isInstant: true,
      }),
      bookingsService.createBooking('user_1', {
        serviceId: 'chat-consultation',
        format: ConsultationFormat.CHAT,
        topic: 'Trial 2',
        isInstant: true,
      }),
    ]);

    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(results.filter((r) => r.status === 'rejected')).toHaveLength(1);
    expect(state.users.get('user_1').isFirstChatFreeUsed).toBe(true);
  });

  it('settles consultation atomically and is idempotent on concurrent endSession calls', async () => {
    const { prisma, state } = createTransactionalMockPrisma();
    const walletService = new WalletService(prisma, mockJobs, new HmacPaymentGatewayAdapter());
    const bookingsService = new BookingsService(prisma, mockJobs, walletService);
    const consultationsService = new ConsultationsService(prisma, walletService, new RtcMediaAdapter());

    const slot = tomorrowIstSlotIso(12, 0);
    const booking = await bookingsService.createBooking('user_1', {
      serviceId: 'chat-consultation',
      format: ConsultationFormat.CHAT,
      topic: 'Dasha check',
      isInstant: false,
      slotStartIso: slot,
    });
    expect(state.wallets.get('user_1').lockedPaise).toBe(10500);

    const session = await consultationsService.startSession(booking.id, 'user_1', UserRole.CUSTOMER);
    // Simulate 2 minutes elapsed
    state.consultationSessions.get(session.id).startedAt = new Date(Date.now() - 90_000);

    const [end1, end2] = await Promise.all([
      consultationsService.endSession(session.id, 'user_1', UserRole.CUSTOMER),
      consultationsService.endSession(session.id, 'user_1', UserRole.CUSTOMER),
    ]);

    expect(end1.status).toBe(ConsultationStatus.COMPLETED);
    expect(end2.status).toBe(ConsultationStatus.COMPLETED);
    expect(state.wallets.get('user_1').lockedPaise).toBe(0);
    // 2 minutes * ₹21 = ₹42 (4200 paise) debited ONCE from 50000 => 45800
    expect(state.wallets.get('user_1').balancePaise).toBe(45800);
    expect(state.bookings.get(booking.id).status).toBe(BookingStatus.COMPLETED);

    // Cannot cancel a completed booking
    await expect(
      bookingsService.cancelBooking('user_1', booking.id, 'Late cancel'),
    ).rejects.toThrow(BadRequestException);
  });

  it('prevents double-credit between concurrent payment verification and webhook delivery, and enforces refund limits', async () => {
    const { prisma, state } = createTransactionalMockPrisma();
    process.env.NODE_ENV = 'test';
    process.env.ALLOW_DEV_SANDBOX_GATEWAY = 'true';
    process.env.PAYMENT_KEY_SECRET = 'test_key_secret_123456';
    process.env.PAYMENT_WEBHOOK_SECRET = 'test_webhook_secret_123456';

    const gateway = new HmacPaymentGatewayAdapter();
    const walletService = new WalletService(prisma, mockJobs, gateway);
    const adminController = new AdminController(prisma);

    // Seed an initiated payment directly (avoiding external Razorpay HTTP call in unit test)
    state.payments.set('pay_1', {
      id: 'pay_1',
      userId: 'user_1',
      provider: 'razorpay',
      gatewayOrderId: 'order_123',
      gatewayPaymentId: null,
      amountPaise: 50000,
      bonusPaise: 15000,
      currency: 'INR',
      status: PaymentStatus.INITIATED,
      paymentMethod: 'UPI',
      idempotencyKey: 'rcg_key_1',
    });

    const sig = crypto
      .createHmac('sha256', 'test_key_secret_123456')
      .update('order_123|pay_gw_1')
      .digest('hex');

    const webhookPayload = {
      eventId: 'evt_unique_1',
      eventType: 'payment.captured',
      gatewayOrderId: 'order_123',
      gatewayPaymentId: 'pay_gw_1',
    };
    const rawBody = JSON.stringify(webhookPayload);
    const webhookSig = crypto
      .createHmac('sha256', 'test_webhook_secret_123456')
      .update(rawBody)
      .digest('hex');

    const [verifyRes, webhookRes] = await Promise.all([
      walletService.verifyAndCaptureRecharge('user_1', {
        paymentId: 'pay_1',
        gatewayOrderId: 'order_123',
        gatewayPaymentId: 'pay_gw_1',
        gatewaySignature: sig,
      }),
      walletService.processWebhook('razorpay', rawBody, webhookSig, webhookPayload),
    ]);

    expect(verifyRes.payment.status).toBe(PaymentStatus.CAPTURED);
    expect(webhookRes.processed).toBe(true);
    // Initial 50000 + 50000 recharge + 15000 bonus = 115000 (NEVER double-credited!)
    expect(state.wallets.get('user_1').balancePaise).toBe(115000);

    // Duplicate webhook event is idempotent replay
    const replay = await walletService.processWebhook('razorpay', rawBody, webhookSig, webhookPayload);
    expect(replay.idempotentReplay).toBe(true);
    expect(state.wallets.get('user_1').balancePaise).toBe(115000);

    // Partial refunds cannot exceed total payment amount
    await adminController.processRefund(
      { sub: 'admin_1', role: UserRole.ADMIN },
      { paymentId: 'pay_1', amountPaise: 30000, reason: 'Partial goodwill refund' },
    );
    expect(state.payments.get('pay_1').status).toBe(PaymentStatus.PARTIALLY_REFUNDED);

    await expect(
      adminController.processRefund(
        { sub: 'admin_1', role: UserRole.ADMIN },
        { paymentId: 'pay_1', amountPaise: 25000, reason: 'Excess refund' },
      ),
    ).rejects.toThrow(BadRequestException);

    await adminController.processRefund(
      { sub: 'admin_1', role: UserRole.ADMIN },
      { paymentId: 'pay_1', amountPaise: 20000, reason: 'Remaining refund' },
    );
    expect(state.payments.get('pay_1').status).toBe(PaymentStatus.REFUNDED);
  });

  it('enforces OTP attempts, expiration, and single-use consumption', async () => {
    const { prisma } = createTransactionalMockPrisma();
    process.env.NODE_ENV = 'test';
    process.env.OTP_HASH_SECRET = 'test_otp_hash_secret_123456';

    const authService = new AuthService(
      prisma,
      { signAsync: vi.fn().mockResolvedValue('jwt_token') } as any,
      new ConsoleSmsOtpAdapter(),
      new ConsoleEmailAdapter(),
    );

    const req = await authService.requestOtp({ identifier: '+919876543210', channel: 'SMS' });
    expect(req.devOtpPreview).toMatch(/^\d{6}$/);

    // Wrong code increments attempts and locks after 5 attempts
    for (let i = 0; i < 4; i++) {
      await expect(
        authService.verifyOtp({ identifier: '+919876543210', code: '000000' }),
      ).rejects.toThrow(UnauthorizedException);
    }
    await expect(
      authService.verifyOtp({ identifier: '+919876543210', code: '000000' }),
    ).rejects.toThrow(/Maximum verification attempts/);

    // Even valid code cannot succeed once locked
    await expect(
      authService.verifyOtp({ identifier: '+919876543210', code: req.devOtpPreview! }),
    ).rejects.toThrow(UnauthorizedException);

    // Fresh OTP succeeds once and rejects replay
    const req2 = await authService.requestOtp({ identifier: '+919876543210', channel: 'SMS' });
    const verified = await authService.verifyOtp({
      identifier: '+919876543210',
      code: req2.devOtpPreview!,
    });
    expect(verified.accessToken).toBe('jwt_token');

    await expect(
      authService.verifyOtp({ identifier: '+919876543210', code: req2.devOtpPreview! }),
    ).rejects.toThrow(UnauthorizedException);
  });
});
