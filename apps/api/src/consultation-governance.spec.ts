import 'reflect-metadata';
import { INestApplication, VersioningType } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  BookingStatus,
  ConsultationFormat,
  ConsultationStatus,
  UserRole,
} from '@astrodev/types';
import {
  adminConsultationsQuerySchema,
  forceEndConsultationSchema,
  moderateConsultationSchema,
} from '@astrodev/validations';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppModule } from './app.module';
import { GlobalExceptionFilter } from './common/filters/http-exception.filter';
import { ResponseEnvelopeInterceptor } from './common/interceptors/response.interceptor';
import { PrismaService } from './database/prisma.service';
import { RedisService } from './database/redis.service';
import { AuthSessionValidatorService } from './modules/auth/session-security.service';
import { ConsultationsService } from './modules/consultations/consultations.service';
import {
  stripBookingSessionModerationFields,
  stripSessionModerationFields,
} from './modules/consultations/session-privacy';
import { WalletService } from './modules/wallet/wallet.service';

interface MockSessionRow {
  id: string;
  bookingId: string;
  astrologerId: string;
  format: ConsultationFormat;
  status: ConsultationStatus;
  roomId: string;
  ratePaisePerMin: number;
  startedAt: Date | null;
  endedAt: Date | null;
  pausedAt: Date | null;
  totalPausedSeconds: number;
  freeTrialSeconds: number;
  paidContinuationAuthorizedAt: Date | null;
  billedSeconds: number;
  totalChargedPaise: number;
  endReason: string | null;
  commissionPercent: number | null;
  isFlagged: boolean;
  moderatorNote: string | null;
  remediesJson: unknown;
  summaryNote: string | null;
  createdAt: Date;
  updatedAt: Date;
  booking: {
    id: string;
    userId: string;
    astrologerId: string;
    bookingCode: string;
    topic: string;
    status: BookingStatus;
    scheduledStartAt: Date;
    scheduledEndAt: Date;
    estimatedPaise: number;
    holdPaise: number;
    isFreeTrial: boolean;
    deletedAt: Date | null;
    user: { id: string; fullName: string; phone: string };
    service: { id: string; name: string; slug: string };
    birthProfile: null;
  };
  astrologer: { id: string; userId: string; displayName: string };
  messages: unknown[];
}

describe('Admin consultation monitoring, moderation, force-end and privacy contract', () => {
  let app: INestApplication;
  const adminToken = 'admin';
  const customerToken = 'customer';
  const astrologerToken = 'astrologer';

  let sessions: MockSessionRow[] = [];
  const auditCreate = vi.fn(async () => ({ id: 'audit_1' }));
  const historyCreate = vi.fn(async () => ({ id: 'hist_1' }));
  const notificationCreate = vi.fn(async () => ({ id: 'notif_1' }));
  const settleConsultationInTx = vi.fn(async () => ({
    actualChargedPaise: 2100,
    transaction: { id: 'bill_1' },
  }));
  const emitToRoom = vi.fn(async () => undefined);

  const makeSession = (overrides: Partial<MockSessionRow> = {}): MockSessionRow => {
    const id = overrides.id ?? 'sess_1';
    const bookingId = overrides.bookingId ?? `bk_${id}`;
    return {
      id,
      bookingId,
      astrologerId: 'ast_1',
      format: ConsultationFormat.CHAT,
      status: ConsultationStatus.ACTIVE,
      roomId: `room_${id}`,
      ratePaisePerMin: 2100,
      startedAt: new Date(Date.now() - 120_000),
      endedAt: null,
      pausedAt: null,
      totalPausedSeconds: 0,
      freeTrialSeconds: 0,
      paidContinuationAuthorizedAt: null,
      billedSeconds: 0,
      totalChargedPaise: 0,
      endReason: null,
      commissionPercent: null,
      isFlagged: false,
      moderatorNote: null,
      remediesJson: null,
      summaryNote: null,
      createdAt: new Date('2026-12-20T05:00:00.000Z'),
      updatedAt: new Date('2026-12-20T05:00:00.000Z'),
      booking: {
        id: bookingId,
        userId: 'customer',
        astrologerId: 'ast_1',
        bookingCode: `AST-${id.toUpperCase()}`,
        topic: 'Career & Dasha Guidance',
        status: BookingStatus.IN_PROGRESS,
        scheduledStartAt: new Date('2026-12-20T06:00:00.000Z'),
        scheduledEndAt: new Date('2026-12-20T06:30:00.000Z'),
        estimatedPaise: 31500,
        holdPaise: 10500,
        isFreeTrial: false,
        deletedAt: null,
        user: { id: 'customer', fullName: 'Meera Krishnan', phone: '+919845122310' },
        service: { id: 'svc_1', name: 'Chat Consultation', slug: 'chat' },
        birthProfile: null,
      },
      astrologer: { id: 'ast_1', userId: 'astrologer', displayName: 'Acharya Dev Sharma' },
      messages: [],
      ...overrides,
    };
  };

  const filterSessions = (where: Record<string, unknown>) =>
    sessions
      .filter((s) => {
        if (s.booking.deletedAt !== null) return false;
        if (where.status && s.status !== where.status) return false;
        if (where.isFlagged !== undefined && s.isFlagged !== where.isFlagged) return false;
        if (Array.isArray(where.OR)) {
          const hit = where.OR.some((clause: Record<string, unknown>) => {
            if (clause.booking) {
              const b = clause.booking as {
                bookingCode?: { contains: string };
                topic?: { contains: string };
                user?: { fullName?: { contains: string } };
              };
              if (b.bookingCode) {
                return s.booking.bookingCode
                  .toLowerCase()
                  .includes(b.bookingCode.contains.toLowerCase());
              }
              if (b.topic) {
                return s.booking.topic.toLowerCase().includes(b.topic.contains.toLowerCase());
              }
              if (b.user?.fullName) {
                return s.booking.user.fullName
                  .toLowerCase()
                  .includes(b.user.fullName.contains.toLowerCase());
              }
            }
            if (clause.astrologer) {
              const a = clause.astrologer as { displayName?: { contains: string } };
              if (a.displayName) {
                return s.astrologer.displayName
                  .toLowerCase()
                  .includes(a.displayName.contains.toLowerCase());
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

  const findByIdOrBooking = (where: Record<string, unknown>) => {
    if (typeof where.id === 'string') return sessions.find((s) => s.id === where.id) ?? null;
    if (Array.isArray(where.OR)) {
      return (
        sessions.find((s) =>
          (where.OR as Array<{ id?: string; bookingId?: string }>).some(
            (o) => (o.id && o.id === s.id) || (o.bookingId && o.bookingId === s.bookingId),
          ),
        ) ?? null
      );
    }
    return null;
  };

  const sessionApi = {
    findFirst: vi.fn(async ({ where }: { where: Record<string, unknown> }) => {
      const found = findByIdOrBooking(where);
      return found ? { ...found, booking: { ...found.booking }, astrologer: { ...found.astrologer } } : null;
    }),
    findUniqueOrThrow: vi.fn(async ({ where }: { where: { id: string } }) => {
      const found = sessions.find((s) => s.id === where.id);
      if (!found) throw new Error(`Missing session ${where.id}`);
      return { ...found, booking: { ...found.booking }, astrologer: { ...found.astrologer } };
    }),
    findMany: vi.fn(
      async ({
        where,
        skip = 0,
        take = 20,
      }: {
        where: Record<string, unknown>;
        skip?: number;
        take?: number;
      }) => filterSessions(where).slice(skip, skip + take),
    ),
    count: vi.fn(async ({ where }: { where: Record<string, unknown> }) => filterSessions(where).length),
    update: vi.fn(async ({ where, data }: { where: { id: string }; data: Partial<MockSessionRow> }) => {
      const idx = sessions.findIndex((s) => s.id === where.id);
      sessions[idx] = { ...sessions[idx]!, ...data, updatedAt: new Date() };
      return { ...sessions[idx]!, booking: { ...sessions[idx]!.booking }, astrologer: { ...sessions[idx]!.astrologer } };
    }),
    updateMany: vi.fn(
      async ({
        where,
        data,
      }: {
        where: { id: string; status?: { notIn?: string[] } };
        data: Partial<MockSessionRow>;
      }) => {
        const idx = sessions.findIndex((s) => {
          if (s.id !== where.id) return false;
          if (where.status?.notIn && where.status.notIn.includes(s.status)) return false;
          return true;
        });
        if (idx === -1) return { count: 0 };
        sessions[idx] = { ...sessions[idx]!, ...data };
        return { count: 1 };
      },
    ),
  };

  const prismaMock = {
    $transaction: (fn: (client: unknown) => unknown) =>
      fn({
        $executeRaw: vi.fn(async () => 1),
        consultationSession: sessionApi,
        booking: {
          update: vi.fn(async ({ where, data }: { where: { id: string }; data: { status: BookingStatus } }) => {
            const owner = sessions.find((s) => s.bookingId === where.id);
            if (owner) owner.booking = { ...owner.booking, status: data.status };
            return owner?.booking ?? null;
          }),
        },
        bookingStatusHistory: { create: historyCreate },
        notification: { create: notificationCreate },
        adminAuditLog: { create: auditCreate },
        platformSetting: { findUnique: vi.fn(async () => ({ id: 'global', platformCommissionPercent: 20 })) },
        astrologer: { update: vi.fn(async () => ({ id: 'ast_1' })) },
      }),
    consultationSession: sessionApi,
    wallet: {
      findUnique: vi.fn(async () => ({
        id: 'wal_1',
        userId: 'customer',
        balancePaise: 50000,
        lockedPaise: 10500,
      })),
    },
    astrologer: {
      findFirst: vi.fn(async () => ({ id: 'ast_1', userId: 'astrologer', displayName: 'Acharya Dev Sharma' })),
    },
    booking: {
      findMany: vi.fn(async () =>
        sessions.map((s) => ({
          ...s.booking,
          session: { ...s },
        })),
      ),
      count: vi.fn(async () => sessions.length),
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
      .useValue({ settleConsultationInTx })
      .compile();

    app = mod.createNestApplication();
    app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1', prefix: 'api/v' });
    app.useGlobalFilters(new GlobalExceptionFilter());
    app.useGlobalInterceptors(new ResponseEnvelopeInterceptor());
    await app.init();

    app.get(ConsultationsService).registerRoomEmitter(emitToRoom);
  });

  beforeEach(() => {
    sessions = [
      makeSession({
        id: 'sess_active',
        status: ConsultationStatus.ACTIVE,
        isFlagged: true,
        moderatorNote: 'SECRET_MOD_NOTE_ACTIVE',
        createdAt: new Date('2026-12-20T09:00:00.000Z'),
      }),
      makeSession({
        id: 'sess_paused',
        status: ConsultationStatus.PAUSED,
        pausedAt: new Date(Date.now() - 30_000),
        createdAt: new Date('2026-12-20T08:00:00.000Z'),
      }),
      makeSession({
        id: 'sess_waiting',
        status: ConsultationStatus.WAITING,
        startedAt: null,
        createdAt: new Date('2026-12-20T07:00:00.000Z'),
      }),
      makeSession({
        id: 'sess_completed',
        status: ConsultationStatus.COMPLETED,
        endedAt: new Date('2026-12-20T06:15:00.000Z'),
        billedSeconds: 600,
        totalChargedPaise: 21000,
        createdAt: new Date('2026-12-20T06:00:00.000Z'),
      }),
    ];
    vi.clearAllMocks();
  });

  afterAll(async () => {
    await app.close();
  });

  it('validates privacy helpers and shared Zod schemas', () => {
    const safe = stripSessionModerationFields({
      id: 's1',
      status: 'ACTIVE',
      isFlagged: true,
      moderatorNote: 'Internal only',
    });
    expect('isFlagged' in safe).toBe(false);
    expect('moderatorNote' in safe).toBe(false);

    const safeBooking = stripBookingSessionModerationFields({
      id: 'b1',
      session: { id: 's1', isFlagged: true, moderatorNote: 'Secret' },
    });
    expect('isFlagged' in (safeBooking.session as Record<string, unknown>)).toBe(false);
    expect('moderatorNote' in (safeBooking.session as Record<string, unknown>)).toBe(false);

    expect(adminConsultationsQuerySchema.safeParse({ flaggedOnly: 'true' }).success).toBe(true);
    expect(moderateConsultationSchema.safeParse({ isFlagged: true, moderatorNote: 'ok' }).success).toBe(false);
    expect(moderateConsultationSchema.safeParse({ isFlagged: false, moderatorNote: '' }).success).toBe(true);
    expect(forceEndConsultationSchema.safeParse({ reason: 'ab' }).success).toBe(false);
    expect(forceEndConsultationSchema.safeParse({ reason: 'Valid complaint reason', extra: 1 }).success).toBe(false);
  });

  it('enforces auth and ADMIN role across all three admin consultation routes', async () => {
    await request(app.getHttpServer()).get('/api/v1/admin/consultations').expect(401);
    await request(app.getHttpServer())
      .get('/api/v1/admin/consultations')
      .auth(customerToken, { type: 'bearer' })
      .expect(403);
    await request(app.getHttpServer())
      .patch('/api/v1/admin/consultations/sess_active/moderation')
      .auth(astrologerToken, { type: 'bearer' })
      .send({ isFlagged: true, moderatorNote: 'Should be forbidden' })
      .expect(403);
    await request(app.getHttpServer())
      .post('/api/v1/admin/consultations/sess_active/force-end')
      .auth(customerToken, { type: 'bearer' })
      .send({ reason: 'Customer cannot use admin force-end' })
      .expect(403);
  });

  it('lists consultations with filters, search, pagination, and global summary stats', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/admin/consultations?flaggedOnly=true&page=1&limit=10')
      .auth(adminToken, { type: 'bearer' })
      .expect(200);

    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0].id).toBe('sess_active');
    expect(res.body.data[0].moderatorNote).toBe('SECRET_MOD_NOTE_ACTIVE');
    expect(res.body.meta.stats).toEqual({
      activeCount: 1,
      waitingCount: 1,
      completedCount: 1,
      flaggedCount: 1,
    });

    const searched = await request(app.getHttpServer())
      .get('/api/v1/admin/consultations?status=PAUSED&search=Acharya')
      .auth(adminToken, { type: 'bearer' })
      .expect(200);
    expect(searched.body.data.map((r: MockSessionRow) => r.id)).toEqual(['sess_paused']);
  });

  it('moderates, unflags, validates, and deduplicates audit logs on unchanged retries', async () => {
    await request(app.getHttpServer())
      .patch('/api/v1/admin/consultations/missing_sess/moderation')
      .auth(adminToken, { type: 'bearer' })
      .send({ isFlagged: true, moderatorNote: 'Missing session' })
      .expect(404);

    // Repeat identical state -> no duplicate audit entry
    await request(app.getHttpServer())
      .patch('/api/v1/admin/consultations/sess_active/moderation')
      .auth(adminToken, { type: 'bearer' })
      .send({ isFlagged: true, moderatorNote: 'SECRET_MOD_NOTE_ACTIVE' })
      .expect(200);
    expect(auditCreate).not.toHaveBeenCalled();

    // Update note & unflag -> creates single SESSION_MODERATOR_NOTE audit
    const updated = await request(app.getHttpServer())
      .patch('/api/v1/admin/consultations/sess_active/moderation')
      .auth(adminToken, { type: 'bearer' })
      .send({ isFlagged: false, moderatorNote: 'Reviewed and cleared' })
      .expect(200);
    expect(updated.body.data.isFlagged).toBe(false);
    expect(updated.body.data.moderatorNote).toBe('Reviewed and cleared');
    expect(auditCreate).toHaveBeenCalledTimes(1);
    expect(auditCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          action: 'SESSION_MODERATOR_NOTE',
          entityType: 'CONSULTATION_SESSION',
          entityId: 'sess_active',
        }),
      }),
    );
  });

  it('protects unstarted/closed sessions and keeps force-end reason private in AdminAuditLog only', async () => {
    // Unstarted -> 400 INVALID_STATUS_TRANSITION
    const unstarted = await request(app.getHttpServer())
      .post('/api/v1/admin/consultations/sess_waiting/force-end')
      .auth(adminToken, { type: 'bearer' })
      .send({ reason: 'Unstarted session attempt' })
      .expect(400);
    expect(unstarted.body.error.code).toBe('INVALID_STATUS_TRANSITION');

    // Already closed -> 400 SESSION_CLOSED
    const closed = await request(app.getHttpServer())
      .post('/api/v1/admin/consultations/sess_completed/force-end')
      .auth(adminToken, { type: 'bearer' })
      .send({ reason: 'Already closed attempt' })
      .expect(400);
    expect(closed.body.error.code).toBe('SESSION_CLOSED');

    const privateReason = 'PRIVATE_COMPLAINT_XYZ_DO_NOT_LEAK';
    const ok = await request(app.getHttpServer())
      .post('/api/v1/admin/consultations/sess_active/force-end')
      .auth(adminToken, { type: 'bearer' })
      .send({ reason: privateReason })
      .expect(201);

    expect(ok.body.data.status).toBe(ConsultationStatus.COMPLETED);
    expect(ok.body.data.endReason).toBe('FORCE_ENDED_BY_ADMIN');
    expect(ok.body.data.summaryNote).toBeNull();
    expect(settleConsultationInTx).toHaveBeenCalledTimes(1);

    // Private reason stored exclusively in AdminAuditLog.afterJson.reason
    expect(auditCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          action: 'SESSION_FORCE_ENDED',
          afterJson: expect.objectContaining({ reason: privateReason }),
        }),
      }),
    );
    expect(JSON.stringify(historyCreate.mock.calls)).not.toContain(privateReason);
    expect(JSON.stringify(notificationCreate.mock.calls)).not.toContain(privateReason);
    expect(JSON.stringify(emitToRoom.mock.calls)).not.toContain(privateReason);
    expect(emitToRoom).toHaveBeenCalledWith(
      'sess_active',
      'session:end',
      expect.objectContaining({
        sessionId: 'sess_active',
        status: ConsultationStatus.COMPLETED,
        reason: 'FORCE_ENDED_BY_ADMIN',
      }),
    );

    // Repeat force-end rejects with 400 SESSION_CLOSED & no duplicate audit
    const repeat = await request(app.getHttpServer())
      .post('/api/v1/admin/consultations/sess_active/force-end')
      .auth(adminToken, { type: 'bearer' })
      .send({ reason: 'Retry force-end' })
      .expect(400);
    expect(repeat.body.error.code).toBe('SESSION_CLOSED');
    expect(auditCreate).toHaveBeenCalledTimes(1);
  });

  it('never leaks isFlagged or moderatorNote to non-admin HTTP endpoints', async () => {
    const custSession = await request(app.getHttpServer())
      .get('/api/v1/consultations/sess_active')
      .auth(customerToken, { type: 'bearer' })
      .expect(200);
    expect('isFlagged' in custSession.body.data).toBe(false);
    expect('moderatorNote' in custSession.body.data).toBe(false);

    const custBookings = await request(app.getHttpServer())
      .get('/api/v1/bookings')
      .auth(customerToken, { type: 'bearer' })
      .expect(200);
    expect('isFlagged' in custBookings.body.data[0].session).toBe(false);
    expect('moderatorNote' in custBookings.body.data[0].session).toBe(false);

    const remedies = await request(app.getHttpServer())
      .post('/api/v1/astrologer-panel/sessions/sess_active/remedies')
      .auth(astrologerToken, { type: 'bearer' })
      .send({ remedies: ['Chant Gayatri Mantra'], summaryNote: 'Public remedy summary' })
      .expect(201);
    expect('isFlagged' in remedies.body.data).toBe(false);
    expect('moderatorNote' in remedies.body.data).toBe(false);
  });
});
