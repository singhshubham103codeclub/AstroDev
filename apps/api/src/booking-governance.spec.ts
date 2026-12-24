import 'reflect-metadata';
import { INestApplication, VersioningType } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  BookingStatus,
  ConsultationFormat,
  ConsultationStatus,
  UserRole,
  WalletTransactionType,
} from '@astrodev/types';
import { adminBookingStatusSchema, adminBookingsQuerySchema } from '@astrodev/validations';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppModule } from './app.module';
import { GlobalExceptionFilter } from './common/filters/http-exception.filter';
import { ResponseEnvelopeInterceptor } from './common/interceptors/response.interceptor';
import { PrismaService } from './database/prisma.service';
import { RedisService } from './database/redis.service';
import { AuthSessionValidatorService } from './modules/auth/session-security.service';
import { ConsultationsService } from './modules/consultations/consultations.service';
import { WalletService } from './modules/wallet/wallet.service';

interface MockBooking {
  id: string;
  bookingCode: string;
  userId: string;
  astrologerId: string;
  serviceId: string;
  format: ConsultationFormat;
  topic: string;
  notes: string | null;
  status: BookingStatus;
  isInstant: boolean;
  isFreeTrial: boolean;
  scheduledStartAt: Date;
  scheduledEndAt: Date;
  estimatedPaise: number;
  holdPaise: number;
  cancellationNote: string | null;
  deletedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  user: { id: string; fullName: string; phone: string };
  service: { id: string; name: string; slug: string };
  astrologer: { id: string; userId: string; displayName: string };
  session: {
    id: string;
    bookingId: string;
    astrologerId: string;
    status: ConsultationStatus;
    startedAt: Date | null;
    endedAt: Date | null;
    billedSeconds: number;
    totalChargedPaise: number;
    endReason: string | null;
    remediesJson: unknown;
    summaryNote: string | null;
    ratePaisePerMin: number;
    totalPausedSeconds: number;
    pausedAt: Date | null;
    freeTrialSeconds: number;
    paidContinuationAuthorizedAt: Date | null;
    commissionPercent: number;
  } | null;
}

describe('Admin booking governance HTTP and unit contract', () => {
  let app: INestApplication;
  const adminToken = 'admin';
  const customerToken = 'customer';
  const astrologerToken = 'astrologer';

  let bookings: MockBooking[] = [];
  let walletLockedPaise = 0;
  let walletTxByKey = new Map<
    string,
    {
      id: string;
      userId: string;
      referenceType: string | null;
      referenceId: string | null;
      type: WalletTransactionType;
      description: string;
      idempotencyKey: string;
    }
  >();

  const auditCreate = vi.fn(async () => ({ id: 'audit_1' }));
  const historyCreate = vi.fn(async () => ({ id: 'hist_1' }));
  const notificationCreate = vi.fn(async () => ({ id: 'notif_1' }));
  const slotUpdateMany = vi.fn(async () => ({ count: 1 }));
  const releaseHoldInTx = vi.fn(async () => ({ id: 'rel_1' }));
  const settleConsultationInTx = vi.fn(async () => ({
    actualChargedPaise: 2100,
    transaction: { id: 'bill_1' },
  }));
  const emitToRoom = vi.fn(async () => undefined);

  const makeBooking = (overrides: Partial<MockBooking> = {}): MockBooking => {
    const id = overrides.id ?? 'bk_default';
    const sessionOverride = overrides.session;
    return {
      id,
      bookingCode: 'AST-2026-9001',
      userId: 'cust_1',
      astrologerId: 'ast_1',
      serviceId: 'svc_1',
      format: ConsultationFormat.CHAT,
      topic: 'Career Path Guidance',
      notes: null,
      status: BookingStatus.CONFIRMED,
      isInstant: false,
      isFreeTrial: false,
      scheduledStartAt: new Date('2026-12-20T06:00:00.000Z'),
      scheduledEndAt: new Date('2026-12-20T06:30:00.000Z'),
      estimatedPaise: 31500,
      holdPaise: 10500,
      cancellationNote: null,
      deletedAt: null,
      createdAt: new Date('2026-12-20T05:00:00.000Z'),
      updatedAt: new Date('2026-12-20T05:00:00.000Z'),
      user: { id: 'cust_1', fullName: 'Aarav Kulkarni', phone: '+919820451209' },
      service: { id: 'svc_1', name: 'Chat Consultation', slug: 'chat-consultation' },
      astrologer: { id: 'ast_1', userId: 'ast_user_1', displayName: 'Acharya Dev Sharma' },
      session:
        sessionOverride === undefined
          ? {
              id: `sess_${id}`,
              bookingId: id,
              astrologerId: 'ast_1',
              status: ConsultationStatus.SCHEDULED,
              startedAt: null,
              endedAt: null,
              billedSeconds: 0,
              totalChargedPaise: 0,
              endReason: null,
              remediesJson: null,
              summaryNote: null,
              ratePaisePerMin: 2100,
              totalPausedSeconds: 0,
              pausedAt: null,
              freeTrialSeconds: 0,
              paidContinuationAuthorizedAt: null,
              commissionPercent: 20,
            }
          : sessionOverride,
      ...overrides,
    };
  };

  const filterBookings = (where: Record<string, unknown>) =>
    bookings
      .filter((b) => {
        if ('deletedAt' in where && where.deletedAt === null && b.deletedAt !== null) return false;
        if (where.status && b.status !== where.status) return false;
        if (where.format && b.format !== where.format) return false;
        const sched = where.scheduledStartAt as { gte?: Date; lte?: Date } | undefined;
        if (sched?.gte && b.scheduledStartAt < sched.gte) return false;
        if (sched?.lte && b.scheduledStartAt > sched.lte) return false;
        if (Array.isArray(where.OR)) {
          const hit = where.OR.some((clause: Record<string, unknown>) => {
            if (clause.bookingCode) {
              const q = (clause.bookingCode as { contains: string }).contains.toLowerCase();
              return b.bookingCode.toLowerCase().includes(q);
            }
            if (clause.topic) {
              const q = (clause.topic as { contains: string }).contains.toLowerCase();
              return b.topic.toLowerCase().includes(q);
            }
            if (clause.user) {
              const u = clause.user as {
                fullName?: { contains: string };
                phone?: { contains: string };
              };
              if (u.fullName) {
                return b.user.fullName.toLowerCase().includes(u.fullName.contains.toLowerCase());
              }
              if (u.phone) {
                return b.user.phone.toLowerCase().includes(u.phone.contains.toLowerCase());
              }
            }
            return false;
          });
          if (!hit) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const diff = b.createdAt.getTime() - a.createdAt.getTime();
        return diff !== 0 ? diff : b.id.localeCompare(a.id);
      });

  const tx = {
    $executeRaw: vi.fn(async () => 1),
    booking: {
      findFirst: vi.fn(async ({ where }: { where: { id: string; deletedAt?: null } }) => {
        const b = bookings.find(
          (row) => row.id === where.id && (where.deletedAt === null ? row.deletedAt === null : true),
        );
        return b ? { ...b, session: b.session ? { ...b.session } : null } : null;
      }),
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) => {
        const b = bookings.find((row) => row.id === where.id);
        return b ? { ...b, session: b.session ? { ...b.session } : null } : null;
      }),
      findUniqueOrThrow: vi.fn(async ({ where }: { where: { id: string } }) => {
        const b = bookings.find((row) => row.id === where.id);
        if (!b) throw new Error(`Missing booking ${where.id}`);
        return { ...b, session: b.session ? { ...b.session } : null };
      }),
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: Partial<MockBooking> }) => {
        const idx = bookings.findIndex((row) => row.id === where.id);
        bookings[idx] = { ...bookings[idx]!, ...data };
        return { ...bookings[idx]! };
      }),
      updateMany: vi.fn(
        async ({
          where,
          data,
        }: {
          where: { id: string; status?: BookingStatus };
          data: Partial<MockBooking>;
        }) => {
          const idx = bookings.findIndex(
            (row) => row.id === where.id && (!where.status || row.status === where.status),
          );
          if (idx === -1) return { count: 0 };
          bookings[idx] = { ...bookings[idx]!, ...data };
          return { count: 1 };
        },
      ),
    },
    consultationSession: {
      findFirst: vi.fn(
        async ({ where }: { where: { bookingId?: string; OR?: Array<{ id?: string; bookingId?: string }> } }) => {
          const owner = bookings.find((b) => {
            if (!b.session) return false;
            if (where.bookingId) return b.id === where.bookingId;
            return where.OR?.some((o) => o.id === b.session?.id || o.bookingId === b.id) ?? false;
          });
          if (!owner?.session) return null;
          return {
            ...owner.session,
            booking: { ...owner },
            astrologer: { ...owner.astrologer },
          };
        },
      ),
      findUniqueOrThrow: vi.fn(async ({ where }: { where: { id: string } }) => {
        const owner = bookings.find((b) => b.session?.id === where.id);
        if (!owner?.session) throw new Error(`Missing session ${where.id}`);
        return {
          ...owner.session,
          messages: [],
          booking: { ...owner },
          astrologer: { ...owner.astrologer },
        };
      }),
      update: vi.fn(
        async ({
          where,
          data,
        }: {
          where: { id: string };
          data: Partial<NonNullable<MockBooking['session']>>;
        }) => {
          const owner = bookings.find((b) => b.session?.id === where.id);
          if (!owner?.session) throw new Error(`Missing session ${where.id}`);
          owner.session = { ...owner.session, ...data };
          return { ...owner.session };
        },
      ),
      updateMany: vi.fn(
        async ({
          where,
          data,
        }: {
          where: {
            id?: string;
            bookingId?: string;
            status?: { in?: string[]; notIn?: string[] };
            startedAt?: null;
          };
          data: Partial<NonNullable<MockBooking['session']>>;
        }) => {
          const owner = bookings.find((b) => {
            if (!b.session) return false;
            if (where.id && b.session.id !== where.id) return false;
            if (where.bookingId && b.id !== where.bookingId) return false;
            if (where.startedAt === null && b.session.startedAt !== null) return false;
            if (where.status?.in && !where.status.in.includes(b.session.status)) return false;
            if (where.status?.notIn && where.status.notIn.includes(b.session.status)) return false;
            return true;
          });
          if (!owner?.session) return { count: 0 };
          owner.session = { ...owner.session, ...data };
          return { count: 1 };
        },
      ),
    },
    wallet: {
      findUnique: vi.fn(async () => ({
        id: 'wal_1',
        userId: 'cust_1',
        balancePaise: 50000,
        lockedPaise: walletLockedPaise,
      })),
    },
    walletTransaction: {
      findUnique: vi.fn(async ({ where }: { where: { idempotencyKey: string } }) => {
        return walletTxByKey.get(where.idempotencyKey) ?? null;
      }),
    },
    bookingSlot: { updateMany: slotUpdateMany },
    bookingStatusHistory: { create: historyCreate },
    notification: { create: notificationCreate },
    adminAuditLog: { create: auditCreate },
    platformSetting: { findUnique: vi.fn(async () => ({ id: 'global', platformCommissionPercent: 20 })) },
    astrologer: { update: vi.fn(async () => ({ id: 'ast_1' })) },
  };

  const prismaMock = {
    $transaction: (fn: (client: typeof tx) => unknown) => fn(tx),
    booking: {
      findMany: vi.fn(
        async ({
          where,
          skip = 0,
          take = 20,
        }: {
          where: Record<string, unknown>;
          skip?: number;
          take?: number;
        }) => filterBookings(where).slice(skip, skip + take),
      ),
      count: vi.fn(async ({ where }: { where: Record<string, unknown> }) => filterBookings(where).length),
    },
  };

  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue(prismaMock)
      .overrideProvider(RedisService)
      .useValue({
        getString: vi.fn(async () => null),
        setString: vi.fn(async () => true),
        getJson: vi.fn(async () => null),
        setJson: vi.fn(async () => undefined),
        del: vi.fn(async () => undefined),
        evalScript: vi.fn(async () => ({ ok: false, error: 'disabled' })),
        checkHealth: vi.fn(async () => ({ status: 'up' })),
      })
      .overrideProvider(AuthSessionValidatorService)
      .useValue({
        registerSuspensionHandler: vi.fn(),
        accountStatusChanged: vi.fn(),
        validateAccessToken: async (sub: string) => ({
          sub,
          role:
            sub === 'admin'
              ? UserRole.ADMIN
              : sub === 'astrologer'
                ? UserRole.ASTROLOGER
                : UserRole.CUSTOMER,
        }),
      })
      .overrideProvider(WalletService)
      .useValue({
        releaseHoldInTx,
        settleConsultationInTx,
      })
      .compile();

    app = mod.createNestApplication();
    app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1', prefix: 'api/v' });
    app.useGlobalFilters(new GlobalExceptionFilter());
    app.useGlobalInterceptors(new ResponseEnvelopeInterceptor());
    await app.init();

    const consultationsService = app.get(ConsultationsService);
    consultationsService.registerRoomEmitter(emitToRoom);
  });

  beforeEach(() => {
    walletLockedPaise = 10500;
    walletTxByKey = new Map();
    bookings = [
      makeBooking({
        id: 'bk_pending_paid',
        bookingCode: 'AST-2026-1001',
        status: BookingStatus.PENDING_PAYMENT,
        holdPaise: 10500,
      }),
      makeBooking({
        id: 'bk_pending_trial',
        bookingCode: 'AST-2026-1002',
        status: BookingStatus.PENDING_PAYMENT,
        isFreeTrial: true,
        holdPaise: 0,
      }),
      makeBooking({
        id: 'bk_confirmed_unstarted',
        bookingCode: 'AST-2026-1003',
        status: BookingStatus.CONFIRMED,
        scheduledStartAt: new Date(Date.now() - 3600_000),
        scheduledEndAt: new Date(Date.now() - 1800_000),
      }),
      makeBooking({
        id: 'bk_confirmed_future',
        bookingCode: 'AST-2026-1004',
        status: BookingStatus.CONFIRMED,
        scheduledStartAt: new Date(Date.now() + 3600_000),
        scheduledEndAt: new Date(Date.now() + 5400_000),
      }),
      makeBooking({
        id: 'bk_confirmed_started',
        bookingCode: 'AST-2026-1005',
        status: BookingStatus.CONFIRMED,
        session: {
          id: 'sess_bk_confirmed_started',
          bookingId: 'bk_confirmed_started',
          astrologerId: 'ast_1',
          status: ConsultationStatus.PAUSED,
          startedAt: new Date(Date.now() - 120_000),
          endedAt: null,
          billedSeconds: 0,
          totalChargedPaise: 0,
          endReason: null,
          remediesJson: null,
          summaryNote: null,
          ratePaisePerMin: 2100,
          totalPausedSeconds: 0,
          pausedAt: new Date(Date.now() - 10_000),
          freeTrialSeconds: 0,
          paidContinuationAuthorizedAt: null,
          commissionPercent: 20,
        },
      }),
      makeBooking({
        id: 'bk_live',
        bookingCode: 'AST-2026-1006',
        status: BookingStatus.IN_PROGRESS,
        format: ConsultationFormat.VIDEO,
        session: {
          id: 'sess_bk_live',
          bookingId: 'bk_live',
          astrologerId: 'ast_1',
          status: ConsultationStatus.ACTIVE,
          startedAt: new Date(Date.now() - 60_000),
          endedAt: null,
          billedSeconds: 0,
          totalChargedPaise: 0,
          endReason: null,
          remediesJson: null,
          summaryNote: null,
          ratePaisePerMin: 4100,
          totalPausedSeconds: 0,
          pausedAt: null,
          freeTrialSeconds: 0,
          paidContinuationAuthorizedAt: null,
          commissionPercent: 20,
        },
      }),
      makeBooking({
        id: 'bk_completed',
        bookingCode: 'AST-2026-1007',
        status: BookingStatus.COMPLETED,
        holdPaise: 0,
      }),
    ];
    vi.clearAllMocks();
  });

  afterAll(async () => {
    await app.close();
  });

  it('validates booking query date range and status payload schemas', () => {
    expect(adminBookingsQuerySchema.safeParse({ from: '2026-12-20', to: '2026-12-10' }).success).toBe(false);
    expect(adminBookingsQuerySchema.safeParse({ from: '2026-12-10', to: '2026-12-20' }).success).toBe(true);
    expect(adminBookingStatusSchema.safeParse({ status: 'LIVE', reason: 'Valid reason' }).success).toBe(false);
    expect(adminBookingStatusSchema.safeParse({ status: BookingStatus.CANCELLED, reason: 'no' }).success).toBe(false);
    expect(
      adminBookingStatusSchema.safeParse({
        status: BookingStatus.CANCELLED,
        reason: 'Valid reason',
        extra: true,
      }).success,
    ).toBe(false);
  });

  it('enforces auth and ADMIN role on GET and PATCH endpoints', async () => {
    await request(app.getHttpServer()).get('/api/v1/admin/bookings').expect(401);
    await request(app.getHttpServer())
      .get('/api/v1/admin/bookings')
      .set('Authorization', `Bearer ${customerToken}`)
      .expect(403);
    await request(app.getHttpServer())
      .patch('/api/v1/admin/bookings/bk_confirmed_unstarted/status')
      .set('Authorization', `Bearer ${astrologerToken}`)
      .send({ status: BookingStatus.CANCELLED, reason: 'Not allowed' })
      .expect(403);
  });

  it('filters and paginates GET /api/v1/admin/bookings', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/admin/bookings?status=IN_PROGRESS&format=VIDEO&search=AST-2026-1006&page=1&limit=10')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    expect(res.body.success).toBe(true);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0].id).toBe('bk_live');
    expect(res.body.meta).toEqual({ page: 1, limit: 10, total: 1, totalPages: 1 });

    await request(app.getHttpServer())
      .get('/api/v1/admin/bookings?from=2026-12-25&to=2026-12-01')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(400);
  });

  it('returns 404 for unknown booking and 400 for invalid payloads', async () => {
    await request(app.getHttpServer())
      .patch('/api/v1/admin/bookings/bk_missing/status')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: BookingStatus.CANCELLED, reason: 'Missing booking test' })
      .expect(404);

    await request(app.getHttpServer())
      .patch('/api/v1/admin/bookings/bk_confirmed_unstarted/status')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'LIVE', reason: 'Invalid enum value' })
      .expect(400);
  });

  it('Rule #1: PENDING_PAYMENT -> CONFIRMED requires free trial or matching active unreleased/unsettled hold', async () => {
    // Missing hold rejected
    const missingHold = await request(app.getHttpServer())
      .patch('/api/v1/admin/bookings/bk_pending_paid/status')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: BookingStatus.CONFIRMED, reason: 'Attempt confirm without hold' })
      .expect(400);
    expect(missingHold.body.error.code).toBe('INVALID_STATUS_TRANSITION');

    // Wrong hold amount rejected
    walletTxByKey.set('booking_hold_bk_pending_paid', {
      id: 'tx_hold_1',
      userId: 'cust_1',
      referenceType: 'BOOKING',
      referenceId: 'bk_pending_paid',
      type: WalletTransactionType.BOOKING_HOLD,
      description: 'Slot hold (Hold ₹50.00)',
      idempotencyKey: 'booking_hold_bk_pending_paid',
    });
    await request(app.getHttpServer())
      .patch('/api/v1/admin/bookings/bk_pending_paid/status')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: BookingStatus.CONFIRMED, reason: 'Mismatched hold amount' })
      .expect(400);

    // Valid hold, but already released -> rejected
    walletTxByKey.set('booking_hold_bk_pending_paid', {
      id: 'tx_hold_1',
      userId: 'cust_1',
      referenceType: 'BOOKING',
      referenceId: 'bk_pending_paid',
      type: WalletTransactionType.BOOKING_HOLD,
      description: 'Slot hold (Hold ₹105.00)',
      idempotencyKey: 'booking_hold_bk_pending_paid',
    });
    walletTxByKey.set('booking_release_bk_pending_paid', {
      id: 'tx_rel_1',
      userId: 'cust_1',
      referenceType: 'BOOKING',
      referenceId: 'bk_pending_paid',
      type: WalletTransactionType.BOOKING_RELEASE,
      description: 'Released',
      idempotencyKey: 'booking_release_bk_pending_paid',
    });
    await request(app.getHttpServer())
      .patch('/api/v1/admin/bookings/bk_pending_paid/status')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: BookingStatus.CONFIRMED, reason: 'Hold already released' })
      .expect(400);

    // Remove release, add settlement -> rejected
    walletTxByKey.delete('booking_release_bk_pending_paid');
    walletTxByKey.set('consult_bill_sess_bk_pending_paid', {
      id: 'tx_bill_1',
      userId: 'cust_1',
      referenceType: 'CONSULTATION_SESSION',
      referenceId: 'sess_bk_pending_paid',
      type: WalletTransactionType.CONSULTATION_DEBIT,
      description: 'Billed',
      idempotencyKey: 'consult_bill_sess_bk_pending_paid',
    });
    await request(app.getHttpServer())
      .patch('/api/v1/admin/bookings/bk_pending_paid/status')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: BookingStatus.CONFIRMED, reason: 'Already settled' })
      .expect(400);

    // Valid hold with insufficient wallet.lockedPaise -> rejected
    walletTxByKey.delete('consult_bill_sess_bk_pending_paid');
    walletLockedPaise = 5000;
    await request(app.getHttpServer())
      .patch('/api/v1/admin/bookings/bk_pending_paid/status')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: BookingStatus.CONFIRMED, reason: 'Locked insufficient' })
      .expect(400);

    // Valid matching active hold -> succeeds
    walletLockedPaise = 10500;
    const okPaid = await request(app.getHttpServer())
      .patch('/api/v1/admin/bookings/bk_pending_paid/status')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: BookingStatus.CONFIRMED, reason: 'Verified active hold' })
      .expect(200);
    expect(okPaid.body.data.status).toBe(BookingStatus.CONFIRMED);

    // Valid free trial -> succeeds without wallet hold
    const okTrial = await request(app.getHttpServer())
      .patch('/api/v1/admin/bookings/bk_pending_trial/status')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: BookingStatus.CONFIRMED, reason: 'Verified free trial' })
      .expect(200);
    expect(okTrial.body.data.status).toBe(BookingStatus.CONFIRMED);
  });

  it('Rule #2: CONFIRMED -> COMPLETED rejects unstarted session and settles started session', async () => {
    const res = await request(app.getHttpServer())
      .patch('/api/v1/admin/bookings/bk_confirmed_unstarted/status')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: BookingStatus.COMPLETED, reason: 'Cannot complete unstarted' })
      .expect(400);
    expect(res.body.error.code).toBe('INVALID_STATUS_TRANSITION');
    expect(settleConsultationInTx).not.toHaveBeenCalled();

    const ok = await request(app.getHttpServer())
      .patch('/api/v1/admin/bookings/bk_confirmed_started/status')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: BookingStatus.COMPLETED, reason: 'Settling started consultation' })
      .expect(200);
    expect(ok.body.data.status).toBe(BookingStatus.COMPLETED);
    expect(settleConsultationInTx).toHaveBeenCalledTimes(1);
    expect(emitToRoom).toHaveBeenCalledWith(
      'sess_bk_confirmed_started',
      'session:end',
      expect.objectContaining({ status: ConsultationStatus.COMPLETED }),
    );
  });

  it('Rule #3: IN_PROGRESS -> CANCELLED is rejected with 400 INVALID_STATUS_TRANSITION', async () => {
    const res = await request(app.getHttpServer())
      .patch('/api/v1/admin/bookings/bk_live/status')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: BookingStatus.CANCELLED, reason: 'Attempt cancel live' })
      .expect(400);
    expect(res.body.error.code).toBe('INVALID_STATUS_TRANSITION');
    expect(releaseHoldInTx).not.toHaveBeenCalled();
    expect(auditCreate).not.toHaveBeenCalled();
  });

  it('handles CANCELLED, NO_SHOW, terminal protection, and idempotent retries without duplicate audit/notifications', async () => {
    // Non-expired NO_SHOW rejected
    await request(app.getHttpServer())
      .patch('/api/v1/admin/bookings/bk_confirmed_future/status')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: BookingStatus.NO_SHOW, reason: 'Slot not expired yet' })
      .expect(400);

    // Expired NO_SHOW succeeds
    const noShowRes = await request(app.getHttpServer())
      .patch('/api/v1/admin/bookings/bk_confirmed_unstarted/status')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: BookingStatus.NO_SHOW, reason: 'Seeker missed expired slot' })
      .expect(200);
    expect(noShowRes.body.data.status).toBe(BookingStatus.NO_SHOW);
    expect(releaseHoldInTx).toHaveBeenCalledTimes(1);
    expect(slotUpdateMany).toHaveBeenCalledTimes(1);
    expect(notificationCreate).toHaveBeenCalledTimes(1);
    expect(auditCreate).toHaveBeenCalledTimes(1);

    // Repeated NO_SHOW is idempotent no-op
    await request(app.getHttpServer())
      .patch('/api/v1/admin/bookings/bk_confirmed_unstarted/status')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: BookingStatus.NO_SHOW, reason: 'Retry identical no-show' })
      .expect(200);
    expect(releaseHoldInTx).toHaveBeenCalledTimes(1);
    expect(notificationCreate).toHaveBeenCalledTimes(1);
    expect(auditCreate).toHaveBeenCalledTimes(1);

    // Reopening terminal COMPLETED booking is rejected
    await request(app.getHttpServer())
      .patch('/api/v1/admin/bookings/bk_completed/status')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: BookingStatus.CONFIRMED, reason: 'Try reopen completed' })
      .expect(400);

    // Future CONFIRMED cancellation releases slot, hold, and closes session
    const cancelRes = await request(app.getHttpServer())
      .patch('/api/v1/admin/bookings/bk_confirmed_future/status')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: BookingStatus.CANCELLED, reason: 'Admin requested cancellation' })
      .expect(200);
    expect(cancelRes.body.data.status).toBe(BookingStatus.CANCELLED);
    expect(auditCreate).toHaveBeenLastCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          action: 'BOOKING_STATUS_UPDATED',
          entityType: 'BOOKING',
          entityId: 'bk_confirmed_future',
          afterJson: expect.objectContaining({
            status: BookingStatus.CANCELLED,
            reason: 'Admin requested cancellation',
            changedFields: expect.arrayContaining(['status', 'holdPaise', 'cancellationNote']),
          }),
        }),
      }),
    );
  });
});
