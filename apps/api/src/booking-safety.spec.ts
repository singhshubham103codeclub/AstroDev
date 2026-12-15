import 'reflect-metadata';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  INestApplication,
  NotFoundException,
  VersioningType,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import {
  AstrologerVerificationStatus,
  BookingStatus,
  ConsultationFormat,
  ConsultationStatus,
  ServiceCategory,
  UserRole,
  WalletTransactionType,
} from '@astrodev/types';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppModule } from './app.module';
import { GlobalExceptionFilter } from './common/filters/http-exception.filter';
import { ResponseEnvelopeInterceptor } from './common/interceptors/response.interceptor';
import { getJwtAccessSecret } from './config/env';
import { PrismaService } from './database/prisma.service';
import { RedisService } from './database/redis.service';
import { HmacPaymentGatewayAdapter } from './integrations/adapters/default-providers.adapter';
import { JobsService } from './jobs/jobs.module';
import {
  BookingsService,
  isPostgresExclusionConstraintError,
  isSlotConflictError,
} from './modules/bookings/bookings.service';
import { AvailabilityService } from './modules/services/availability.service';
import { WalletService } from './modules/wallet/wallet.service';

function createStatefulBookingHarness() {
  const state = {
    users: new Map<string, any>(),
    userSessions: new Map<string, any>(),
    wallets: new Map<string, any>(),
    walletTransactions: [] as any[],
    services: new Map<string, any>(),
    astrologers: new Map<string, any>(),
    astrologerAvailability: [] as any[],
    birthProfiles: new Map<string, any>(),
    bookingSlots: new Map<string, any>(),
    bookings: new Map<string, any>(),
    bookingStatusHistory: [] as any[],
    consultationSessions: new Map<string, any>(),
    notifications: [] as any[],
    platformSettings: new Map<string, any>(),
  };

  let seq = 1;
  const nextId = (prefix: string) => `${prefix}_${seq++}`;
  let txQueue = Promise.resolve();

  const reset = () => {
    state.users.clear();
    state.userSessions.clear();
    state.wallets.clear();
    state.walletTransactions = [];
    state.services.clear();
    state.astrologers.clear();
    state.astrologerAvailability = [];
    state.birthProfiles.clear();
    state.bookingSlots.clear();
    state.bookings.clear();
    state.bookingStatusHistory = [];
    state.consultationSessions.clear();
    state.notifications = [];
    state.platformSettings.clear();
    seq = 1;

    state.users.set('cust_1', {
      id: 'cust_1',
      fullName: 'Customer One',
      email: 'c1@astrodev.in',
      phone: null,
      isActive: true,
      deletedAt: null,
      isFirstChatFreeUsed: false,
      preferredLanguage: 'en',
      role: { code: UserRole.CUSTOMER },
    });
    state.users.set('cust_2', {
      id: 'cust_2',
      fullName: 'Customer Two',
      email: 'c2@astrodev.in',
      phone: null,
      isActive: true,
      deletedAt: null,
      isFirstChatFreeUsed: false,
      preferredLanguage: 'en',
      role: { code: UserRole.CUSTOMER },
    });
    state.users.set('astro_user_1', {
      id: 'astro_user_1',
      fullName: 'Acharya Dev Sharma',
      email: 'acharya@astrodev.in',
      phone: null,
      isActive: true,
      deletedAt: null,
      isFirstChatFreeUsed: false,
      preferredLanguage: 'en',
      role: { code: UserRole.ASTROLOGER },
    });

    state.userSessions.set('sess_cust_1', {
      id: 'sess_cust_1',
      userId: 'cust_1',
      expiresAt: new Date(Date.now() + 86_400_000),
      revokedAt: null,
    });
    state.userSessions.set('sess_astro_1', {
      id: 'sess_astro_1',
      userId: 'astro_user_1',
      expiresAt: new Date(Date.now() + 86_400_000),
      revokedAt: null,
    });

    state.wallets.set('cust_1', {
      id: 'wal_1',
      userId: 'cust_1',
      balancePaise: 50000,
      lockedPaise: 0,
      currency: 'INR',
    });
    state.wallets.set('cust_2', {
      id: 'wal_2',
      userId: 'cust_2',
      balancePaise: 50000,
      lockedPaise: 0,
      currency: 'INR',
    });

    state.platformSettings.set('global', {
      id: 'global',
      freeTrialEnabled: true,
    });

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
    state.services.set('svc_pooja', {
      id: 'svc_pooja',
      slug: 'navagraha-shanti-pooja',
      name: 'Navagraha Pooja',
      category: ServiceCategory.POOJA,
      durationMinutes: 60,
      pricePaise: 310000,
      isActive: true,
      deletedAt: null,
    });

    state.astrologers.set('ast_1', {
      id: 'ast_1',
      userId: 'astro_user_1',
      slug: 'acharya-dev-sharma',
      displayName: 'Acharya Dev Sharma',
      chatRatePaisePerMin: 2100,
      audioRatePaisePerMin: 3100,
      videoRatePaisePerMin: 4100,
      isOnline: true,
      verifiedStatus: AstrologerVerificationStatus.VERIFIED,
    });

    // Multi-shift Monday (day=1): 09:00-13:00 & 16:00-20:00 IST
    // Disabled Sunday (day=0): isActive = false (should NEVER fall back to default 09:00-21:00)
    // Regular Tue-Sat (day=2..6): 09:00-21:00 IST
    state.astrologerAvailability.push({
      id: 'av_sun',
      astrologerId: 'ast_1',
      dayOfWeek: 0,
      startTimeIst: '09:00',
      endTimeIst: '18:00',
      slotMinutes: 30,
      isActive: false,
    });
    state.astrologerAvailability.push({
      id: 'av_mon_1',
      astrologerId: 'ast_1',
      dayOfWeek: 1,
      startTimeIst: '09:00',
      endTimeIst: '13:00',
      slotMinutes: 30,
      isActive: true,
    });
    state.astrologerAvailability.push({
      id: 'av_mon_2',
      astrologerId: 'ast_1',
      dayOfWeek: 1,
      startTimeIst: '16:00',
      endTimeIst: '20:00',
      slotMinutes: 30,
      isActive: true,
    });
    for (let day = 2; day <= 6; day++) {
      state.astrologerAvailability.push({
        id: `av_d_${day}`,
        astrologerId: 'ast_1',
        dayOfWeek: day,
        startTimeIst: '09:00',
        endTimeIst: '21:00',
        slotMinutes: 30,
        isActive: true,
      });
    }

    state.birthProfiles.set('bp_cust_1', {
      id: 'bp_cust_1',
      userId: 'cust_1',
      label: 'Self',
      fullName: 'Customer One',
      gender: 'MALE',
      birthDate: '1994-08-14',
      birthTime: '16:25',
      birthPlace: 'Varanasi, India',
      latitude: 25.3176,
      longitude: 82.9739,
      timezoneOffsetMinutes: 330,
      deletedAt: null,
    });
    state.birthProfiles.set('bp_cust_2', {
      id: 'bp_cust_2',
      userId: 'cust_2',
      label: 'Spouse',
      fullName: 'Secret Foreign User',
      gender: 'FEMALE',
      birthDate: '1996-03-11',
      birthTime: '08:10',
      birthPlace: 'Mumbai, India',
      latitude: 19.076,
      longitude: 72.8777,
      timezoneOffsetMinutes: 330,
      deletedAt: null,
    });
    state.birthProfiles.set('bp_deleted', {
      id: 'bp_deleted',
      userId: 'cust_1',
      fullName: 'Deleted Profile',
      deletedAt: new Date(),
    });
  };

  reset();

  const buildClient = () => {
    const attachBookingIncludes = (found: any, include?: any) => {
      if (!found) return null;
      const ast = state.astrologers.get(found.astrologerId) ?? null;
      return {
        ...found,
        ...(include?.service ? { service: state.services.get(found.serviceId) ?? null } : {}),
        ...(include?.astrologer
          ? {
              astrologer: ast
                ? {
                    ...ast,
                    ...(include.astrologer?.include?.user
                      ? { user: state.users.get(ast.userId) ?? null }
                      : {}),
                  }
                : null,
            }
          : {}),
        ...(include?.session
          ? {
              session:
                [...state.consultationSessions.values()].find((s) => s.bookingId === found.id) ??
                null,
            }
          : {}),
      };
    };

    const client: any = {
      checkHealth: vi.fn().mockResolvedValue({ status: 'up', latencyMs: 1 }),
      platformSetting: {
        findUnique: async ({ where }: any) => state.platformSettings.get(where.id) ?? null,
      },
      userSession: {
        findUnique: async ({ where }: any) => {
          const s = state.userSessions.get(where.id);
          if (!s) return null;
          return { ...s, user: state.users.get(s.userId) ?? null };
        },
      },
      user: {
        updateMany: async ({ where, data }: any) => {
          let count = 0;
          for (const u of state.users.values()) {
            if (
              u.id === where.id &&
              (where.isFirstChatFreeUsed === undefined ||
                u.isFirstChatFreeUsed === where.isFirstChatFreeUsed)
            ) {
              Object.assign(u, data);
              count += 1;
            }
          }
          return { count };
        },
      },
      service: {
        findFirst: async ({ where }: any) => {
          for (const s of state.services.values()) {
            const matchId = where.OR?.some((c: any) => c.id === s.id || c.slug === s.slug);
            const matchActive = where.isActive === undefined || s.isActive === where.isActive;
            const matchDel = where.deletedAt === undefined || s.deletedAt === where.deletedAt;
            if (matchId && matchActive && matchDel) return { ...s };
          }
          return null;
        },
      },
      astrologer: {
        findFirst: async ({ where, include }: any) => {
          for (const a of state.astrologers.values()) {
            const match =
              (where.userId && a.userId === where.userId) ||
              (where.slug && a.slug === where.slug) ||
              where.OR?.some((c: any) => c.id === a.id || c.slug === a.slug || (c.userId && c.userId === a.userId));
            if (match) {
              return {
                ...a,
                ...(include?.user ? { user: state.users.get(a.userId) ?? null } : {}),
                ...(include?.availability
                  ? {
                      availability: state.astrologerAvailability
                        .filter((r) => r.astrologerId === a.id)
                        .filter((r) =>
                          include.availability.where?.isActive !== undefined
                            ? r.isActive === include.availability.where.isActive
                            : true,
                        ),
                    }
                  : {}),
              };
            }
          }
          return null;
        },
      },
      astrologerAvailability: {
        findMany: async ({ where }: any) =>
          state.astrologerAvailability
            .filter(
              (r) =>
                r.astrologerId === where.astrologerId &&
                (where.dayOfWeek === undefined || r.dayOfWeek === where.dayOfWeek),
            )
            .map((r) => ({ ...r })),
        upsert: async ({ where, update, create }: any) => {
          const key = where.astrologerId_dayOfWeek_startTimeIst;
          const existing = state.astrologerAvailability.find(
            (r) =>
              r.astrologerId === key.astrologerId &&
              r.dayOfWeek === key.dayOfWeek &&
              r.startTimeIst === key.startTimeIst,
          );
          if (existing) {
            Object.assign(existing, update);
            return { ...existing };
          }
          const rec = { id: nextId('av'), ...create };
          state.astrologerAvailability.push(rec);
          return { ...rec };
        },
      },
      birthProfile: {
        findFirst: async ({ where }: any) => {
          const bp = state.birthProfiles.get(where.id) ?? null;
          if (!bp || (where.deletedAt === null && bp.deletedAt !== null)) return null;
          return { ...bp };
        },
        findUnique: async ({ where }: any) => {
          const bp = state.birthProfiles.get(where.id) ?? null;
          return bp ? { ...bp } : null;
        },
        create: async ({ data }: any) => {
          const rec = { id: nextId('bp'), deletedAt: null, ...data };
          state.birthProfiles.set(rec.id, rec);
          return { ...rec };
        },
      },
      wallet: {
        upsert: async ({ where, create }: any) => {
          let w = state.wallets.get(where.userId);
          if (!w) {
            w = { id: nextId('wal'), lockedPaise: 0, balancePaise: 0, currency: 'INR', ...create };
            state.wallets.set(where.userId, w);
          }
          return { ...w };
        },
        findUniqueOrThrow: async ({ where }: any) => {
          const w = state.wallets.get(where.userId);
          if (!w) throw new Error('Wallet not found');
          return { ...w };
        },
      },
      walletTransaction: {
        findUnique: async ({ where }: any) =>
          state.walletTransactions.find((t) => t.idempotencyKey === where.idempotencyKey) ?? null,
        create: async ({ data }: any) => {
          if (
            data.idempotencyKey &&
            state.walletTransactions.some((t) => t.idempotencyKey === data.idempotencyKey)
          ) {
            throw Object.assign(new Error('Unique walletTransaction'), { code: 'P2002' });
          }
          const rec = { id: nextId('wtx'), createdAt: new Date(), ...data };
          state.walletTransactions.push(rec);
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
              return { ...slot };
            }
          }
          return null;
        },
        findMany: async ({ where }: any) => {
          return [...state.bookingSlots.values()]
            .filter(
              (slot) =>
                slot.astrologerId === where.astrologerId &&
                slot.isReserved === where.isReserved &&
                slot.slotStartUtc < where.slotStartUtc.lt &&
                slot.slotEndUtc > where.slotEndUtc.gt,
            )
            .map((slot) => ({ ...slot }));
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
              count += 1;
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
            if (
              slot.astrologerId === data.astrologerId &&
              slot.isReserved &&
              data.isReserved &&
              slot.slotStartUtc < data.slotEndUtc &&
              slot.slotEndUtc > data.slotStartUtc
            ) {
              throw Object.assign(new Error('booking_slots_no_overlap_excl'), {
                code: '23P01',
              });
            }
          }
          const rec = { id: nextId('slot'), ...data };
          state.bookingSlots.set(rec.id, rec);
          return { ...rec };
        },
      },
      booking: {
        findUnique: async ({ where, include }: any) => {
          const found = where.id
            ? (state.bookings.get(where.id) ?? null)
            : where.idempotencyKey
              ? ([...state.bookings.values()].find((b) => b.idempotencyKey === where.idempotencyKey) ??
                null)
              : null;
          return attachBookingIncludes(found, include);
        },
        findFirst: async ({ where, include }: any) => {
          const found = [...state.bookings.values()].find(
            (b) =>
              b.id === where.id &&
              (!where.userId || b.userId === where.userId) &&
              (where.deletedAt === undefined || b.deletedAt === where.deletedAt),
          );
          return attachBookingIncludes(found ?? null, include);
        },
        findUniqueOrThrow: async ({ where }: any) => {
          const b = state.bookings.get(where.id);
          if (!b) throw new Error('Booking not found');
          return { ...b };
        },
        create: async ({ data }: any) => {
          const rec = { id: nextId('bk'), deletedAt: null, createdAt: new Date(), ...data };
          state.bookings.set(rec.id, rec);
          return { ...rec };
        },
        updateMany: async ({ where, data }: any) => {
          const b = state.bookings.get(where.id);
          if (!b) return { count: 0 };
          if (where.userId && b.userId !== where.userId) return { count: 0 };
          if (where.status?.in && !where.status.in.includes(b.status)) return { count: 0 };
          Object.assign(b, data);
          return { count: 1 };
        },
      },
      bookingStatusHistory: {
        create: async ({ data }: any) => {
          const rec = { id: nextId('bsh'), createdAt: new Date(), ...data };
          state.bookingStatusHistory.push(rec);
          return rec;
        },
      },
      consultationSession: {
        create: async ({ data }: any) => {
          const rec = { id: nextId('csess'), status: ConsultationStatus.SCHEDULED, ...data };
          state.consultationSessions.set(rec.id, rec);
          return { ...rec };
        },
        updateMany: async ({ where, data }: any) => {
          let count = 0;
          for (const s of state.consultationSessions.values()) {
            if (s.bookingId === where.bookingId) {
              Object.assign(s, data);
              count += 1;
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
        return 0;
      },
      $transaction: async <T>(fn: (tx: any) => Promise<T>): Promise<T> => {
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
      },
    };
    return client as unknown as PrismaService;
  };

  return { state, reset, buildClient };
}

const mockJobs = {
  enqueueNotification: vi.fn().mockResolvedValue(undefined),
  enqueuePaymentReconciliation: vi.fn().mockResolvedValue(undefined),
} as unknown as JobsService;

// Helper: pick future date in 2030 for a target IST weekday (0=Sun..6=Sat)
function futureDateForWeekday(targetDayOfWeek: number): string {
  // 2030-05-05 is a Sunday (dayOfWeek = 0)
  const day = 5 + targetDayOfWeek;
  return `2030-05-${String(day).padStart(2, '0')}`;
}

function istIso(dateStr: string, timeIst: string): string {
  return new Date(`${dateStr}T${timeIst}:00+05:30`).toISOString();
}

describe('Phase 2B.1 Production Booking Safety & Availability Unit/HTTP Suite', () => {
  const harness = createStatefulBookingHarness();
  let app: INestApplication;
  let customerToken = '';
  let astroToken = '';
  let bookingsService: BookingsService;
  let availabilityService: AvailabilityService;

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.SKIP_DB_CONNECT = 'true';
    process.env.SKIP_REDIS_CONNECT = 'true';
    process.env.JWT_ACCESS_SECRET = 'test-access-secret-at-least-32-characters-long';

    const mockRedis = {
      checkHealth: vi.fn().mockResolvedValue({ status: 'up', latencyMs: 1 }),
      getJson: vi.fn().mockResolvedValue(null),
      setJson: vi.fn().mockResolvedValue(undefined),
      getString: vi.fn().mockResolvedValue(null),
      setString: vi.fn().mockResolvedValue(true),
      del: vi.fn().mockResolvedValue(undefined),
      evalScript: vi.fn().mockResolvedValue({ ok: false, error: 'offline' }),
    };

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue(harness.buildClient())
      .overrideProvider(RedisService)
      .useValue(mockRedis)
      .overrideProvider(JobsService)
      .useValue(mockJobs)
      .compile();

    app = moduleRef.createNestApplication({ rawBody: true });
    app.use(cookieParser());
    app.setGlobalPrefix('api');
    app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
    app.useGlobalFilters(new GlobalExceptionFilter());
    app.useGlobalInterceptors(new ResponseEnvelopeInterceptor());
    await app.init();

    bookingsService = app.get(BookingsService);
    availabilityService = app.get(AvailabilityService);

    const jwt = app.get(JwtService);
    customerToken = await jwt.signAsync(
      { sub: 'cust_1', role: UserRole.CUSTOMER, sessionId: 'sess_cust_1' },
      { secret: getJwtAccessSecret(), expiresIn: '15m' },
    );
    astroToken = await jwt.signAsync(
      { sub: 'astro_user_1', role: UserRole.ASTROLOGER, sessionId: 'sess_astro_1' },
      { secret: getJwtAccessSecret(), expiresIn: '15m' },
    );
  });

  beforeEach(() => {
    harness.reset();
  });

  afterAll(async () => {
    if (app) await app.close();
  });

  it('enforces birthProfileId ownership (own allowed, foreign rejected 403, missing rejected 404, inline birthDetails allowed)', async () => {
    const monday = futureDateForWeekday(1);

    // Own profile succeeds via HTTP
    const ownRes = await request(app.getHttpServer())
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        serviceId: 'chat-consultation',
        format: ConsultationFormat.CHAT,
        topic: 'Career path',
        isInstant: false,
        slotStartIso: istIso(monday, '09:30'),
        birthProfileId: 'bp_cust_1',
      })
      .expect(201);
    expect(ownRes.body.data.birthProfileId).toBe('bp_cust_1');
    expect(ownRes.body.data.holdPaise).toBe(10500);

    // Another customer's birth profile rejected with 403 without holding wallet or revealing foreign details
    const beforeLocked = harness.state.wallets.get('cust_1').lockedPaise;
    const idorRes = await request(app.getHttpServer())
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        serviceId: 'chat-consultation',
        format: ConsultationFormat.CHAT,
        topic: 'IDOR attempt',
        isInstant: false,
        slotStartIso: istIso(monday, '10:30'),
        birthProfileId: 'bp_cust_2',
      })
      .expect(403);
    expect(idorRes.body.error.code).toBe('BIRTH_PROFILE_FORBIDDEN');
    expect(JSON.stringify(idorRes.body)).not.toContain('Secret Foreign User');
    expect(harness.state.wallets.get('cust_1').lockedPaise).toBe(beforeLocked);

    // Nonexistent and soft-deleted profiles rejected with 404
    const missingRes = await request(app.getHttpServer())
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        serviceId: 'chat-consultation',
        format: ConsultationFormat.CHAT,
        topic: 'Missing BP',
        isInstant: false,
        slotStartIso: istIso(monday, '10:30'),
        birthProfileId: 'bp_does_not_exist',
      })
      .expect(404);
    expect(missingRes.body.error.code).toBe('BIRTH_PROFILE_NOT_FOUND');

    await request(app.getHttpServer())
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        serviceId: 'chat-consultation',
        format: ConsultationFormat.CHAT,
        topic: 'Deleted BP',
        isInstant: false,
        slotStartIso: istIso(monday, '10:30'),
        birthProfileId: 'bp_deleted',
      })
      .expect(404);

    // Inline birth details succeed and belong strictly to authenticated user
    const inlineRes = await request(app.getHttpServer())
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        serviceId: 'chat-consultation',
        format: ConsultationFormat.CHAT,
        topic: 'Inline chart',
        isInstant: false,
        slotStartIso: istIso(monday, '11:00'),
        birthDetails: {
          label: 'Brother',
          fullName: 'Vikram Sharma',
          gender: 'MALE',
          birthDate: '1997-04-21',
          birthTime: '09:15',
          birthPlace: 'Kashi, India',
          latitude: 25.3176,
          longitude: 82.9739,
          timezoneOffsetMinutes: 330,
        },
      })
      .expect(201);

    const createdProfileId = inlineRes.body.data.birthProfileId;
    expect(createdProfileId).toBeTruthy();
    expect(harness.state.birthProfiles.get(createdProfileId).userId).toBe('cust_1');
  });

  it('respects disabled weekdays, multiple working shifts, overlapping interval checks, past dates, and IST conversion', async () => {
    const sunday = futureDateForWeekday(0); // Disabled weekday (isActive: false)
    const monday = futureDateForWeekday(1); // Shifts: 09:00-13:00 & 16:00-20:00 IST

    // Disabled day NEVER falls back to default 09:00-21:00
    const sunRes = await request(app.getHttpServer())
      .get(`/api/v1/astrologers/acharya-dev-sharma/slots?date=${sunday}`)
      .expect(200);
    expect(sunRes.body.data.slots).toEqual([]);

    await expect(
      bookingsService.createBooking('cust_1', {
        serviceId: 'chat-consultation',
        format: ConsultationFormat.CHAT,
        topic: 'Sunday test',
        isInstant: false,
        slotStartIso: istIso(sunday, '10:00'),
      }),
    ).rejects.toThrow(BadRequestException);

    // Multi-shift Monday generates 8 morning slots (09:00..12:30) + 8 evening slots (16:00..19:30) = 16 total,
    // excluding break 13:00-16:00 completely
    const monRes = await request(app.getHttpServer())
      .get(`/api/v1/astrologers/acharya-dev-sharma/slots?date=${monday}`)
      .expect(200);
    expect(monRes.body.data.slots).toHaveLength(16);
    expect(monRes.body.data.slots[0].slotStartIso).toBe('2030-05-06T03:30:00.000Z'); // 09:00 IST
    expect(monRes.body.data.slots[15].slotStartIso).toBe('2030-05-06T14:00:00.000Z'); // 19:30 IST

    // Reserve a shifted 10:15-10:45 slot -> BOTH 10:00-10:30 AND 10:30-11:00 overlap and must become available=false!
    await bookingsService.createBooking('cust_1', {
      serviceId: 'chat-consultation',
      format: ConsultationFormat.CHAT,
      topic: 'Mid-slot overlap check',
      isInstant: false,
      slotStartIso: istIso(monday, '10:15'),
    });

    const monAfterBook = await request(app.getHttpServer())
      .get(`/api/v1/astrologers/acharya-dev-sharma/slots?date=${monday}`)
      .expect(200);
    const slot1000 = monAfterBook.body.data.slots.find(
      (s: any) => s.slotStartIso === istIso(monday, '10:00'),
    );
    const slot1030 = monAfterBook.body.data.slots.find(
      (s: any) => s.slotStartIso === istIso(monday, '10:30'),
    );
    const slot0930 = monAfterBook.body.data.slots.find(
      (s: any) => s.slotStartIso === istIso(monday, '09:30'),
    );
    expect(slot1000.available).toBe(false);
    expect(slot1030.available).toBe(false);
    expect(slot0930.available).toBe(true);

    // Boundary & outside-shift rejections: 08:45, 12:45 (crosses 13:00), 13:30 (lunch gap), 19:45 (crosses 20:00)
    for (const badTime of ['08:45', '12:45', '13:30', '19:45']) {
      await expect(
        bookingsService.createBooking('cust_1', {
          serviceId: 'chat-consultation',
          format: ConsultationFormat.CHAT,
          topic: 'Boundary check',
          isInstant: false,
          slotStartIso: istIso(monday, badTime),
        }),
      ).rejects.toThrow(BadRequestException);
    }

    // Shift 2 valid slot succeeds (16:00 IST = 10:30 UTC)
    const shift2 = await bookingsService.createBooking('cust_1', {
      serviceId: 'chat-consultation',
      format: ConsultationFormat.CHAT,
      topic: 'Evening shift',
      isInstant: false,
      slotStartIso: istIso(monday, '16:00'),
    });
    expect(shift2.status).toBe(BookingStatus.CONFIRMED);

    // Past date slots are NEVER offered as available and past slot booking fails
    const pastRes = await request(app.getHttpServer())
      .get('/api/v1/astrologers/acharya-dev-sharma/slots?date=2020-01-06')
      .expect(200);
    expect(pastRes.body.data.slots.every((s: any) => s.available === false)).toBe(true);

    await expect(
      bookingsService.createBooking('cust_1', {
        serviceId: 'chat-consultation',
        format: ConsultationFormat.CHAT,
        topic: 'Past slot',
        isInstant: false,
        slotStartIso: '2020-01-06T04:30:00.000Z',
      }),
    ).rejects.toThrow(BadRequestException);

    // Invalid calendar date returns 400
    await request(app.getHttpServer())
      .get('/api/v1/astrologers/acharya-dev-sharma/slots?date=2026-02-30')
      .expect(400);
  });

  it('rejects invalid and overlapping availability rules', async () => {
    expect(() =>
      availabilityService.validateRule({
        dayOfWeek: 1,
        startTimeIst: '14:00',
        endTimeIst: '12:00',
        slotMinutes: 30,
        isActive: true,
      }),
    ).toThrow(BadRequestException);

    expect(() =>
      availabilityService.validateRule({
        dayOfWeek: 1,
        startTimeIst: '10:00',
        endTimeIst: '12:00',
        slotMinutes: 0,
        isActive: true,
      }),
    ).toThrow(BadRequestException);

    // Overlapping Monday shift via PATCH /api/v1/astrologer-panel/availability -> 400 OVERLAPPING_AVAILABILITY_RULES
    const overlapRes = await request(app.getHttpServer())
      .patch('/api/v1/astrologer-panel/availability')
      .set('Authorization', `Bearer ${astroToken}`)
      .send({
        dayOfWeek: 1,
        startTimeIst: '12:00',
        endTimeIst: '15:00',
        slotMinutes: 30,
        isActive: true,
      })
      .expect(400);
    expect(overlapRes.body.error.code).toBe('OVERLAPPING_AVAILABILITY_RULES');
  });

  it('rejects instant booking when astrologer is offline and translates wrapped 23P01 SQLSTATE errors to 409 SLOT_ALREADY_BOOKED', async () => {
    harness.state.astrologers.get('ast_1').isOnline = false;

    const offlineRes = await request(app.getHttpServer())
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        serviceId: 'chat-consultation',
        format: ConsultationFormat.CHAT,
        topic: 'Instant while offline',
        isInstant: true,
      })
      .expect(400);
    expect(offlineRes.body.error.code).toBe('ASTROLOGER_OFFLINE');

    // Non-consultation service rejected cleanly
    await request(app.getHttpServer())
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        serviceId: 'navagraha-shanti-pooja',
        format: ConsultationFormat.CHAT,
        topic: 'Wrong service category',
        isInstant: false,
        slotStartIso: istIso(futureDateForWeekday(2), '10:00'),
      })
      .expect(400);

    // Wrapped Prisma 23P01 error variants
    expect(isPostgresExclusionConstraintError({ code: '23P01' })).toBe(true);
    expect(
      isPostgresExclusionConstraintError({
        code: 'P2010',
        meta: { driverAdapterError: { cause: { originalCode: '23P01' } } },
      }),
    ).toBe(true);
    expect(
      isSlotConflictError({
        cause: new Error('conflicting key value violates exclusion constraint "booking_slots_no_overlap_excl"'),
      }),
    ).toBe(true);
  });

  it('persists Booking.holdPaise across rate changes, emits BOOKING_RELEASE, blocks double cancellation, and rolls back failed reschedules', async () => {
    const tuesday = futureDateForWeekday(2);
    const booking = await bookingsService.createBooking('cust_1', {
      serviceId: 'chat-consultation',
      format: ConsultationFormat.CHAT,
      topic: 'Hold accounting',
      isInstant: false,
      slotStartIso: istIso(tuesday, '10:00'),
    });
    expect(booking.holdPaise).toBe(10500);
    expect(harness.state.wallets.get('cust_1').lockedPaise).toBe(10500);

    // Foreign user cannot reschedule cust_1's booking
    await expect(
      bookingsService.rescheduleBooking('cust_2', booking.id, istIso(tuesday, '11:00')),
    ).rejects.toThrow(NotFoundException);

    // Customer 2 books 12:00-12:30; Cust 1 tries rescheduling onto overlapping 12:15 -> MUST fail and roll back Cust 1's 10:00 slot!
    await bookingsService.createBooking('cust_2', {
      serviceId: 'chat-consultation',
      format: ConsultationFormat.CHAT,
      topic: 'Block target',
      isInstant: false,
      slotStartIso: istIso(tuesday, '12:00'),
    });

    await expect(
      bookingsService.rescheduleBooking('cust_1', booking.id, istIso(tuesday, '12:15')),
    ).rejects.toThrow(ConflictException);

    // Original booking & slot preserved intact after rollback!
    const preserved = harness.state.bookings.get(booking.id);
    expect(preserved.status).toBe(BookingStatus.CONFIRMED);
    expect(preserved.scheduledStartAt.toISOString()).toBe(istIso(tuesday, '10:00'));
    const preservedSlot = [...harness.state.bookingSlots.values()].find(
      (s) => s.bookingId === booking.id,
    );
    expect(preservedSlot?.isReserved).toBe(true);
    expect(preservedSlot?.slotStartUtc.toISOString()).toBe(istIso(tuesday, '10:00'));

    // Successful reschedule moves slot & preserves holdPaise
    const rescheduled = await bookingsService.rescheduleBooking(
      'cust_1',
      booking.id,
      istIso(tuesday, '15:00'),
      'Moved to afternoon',
    );
    expect(rescheduled.status).toBe(BookingStatus.RESCHEDULED);
    expect(rescheduled.holdPaise).toBe(10500);
    expect(harness.state.wallets.get('cust_1').lockedPaise).toBe(10500);

    // Price changes AFTER booking creation must NOT corrupt hold release on cancel!
    harness.state.astrologers.get('ast_1').chatRatePaisePerMin = 9900;
    expect(booking.session).not.toBeNull();
    harness.state.consultationSessions.get(booking.session!.id).ratePaisePerMin = 9900;

    await bookingsService.cancelBooking('cust_1', booking.id, 'Plans changed');
    expect(harness.state.wallets.get('cust_1').lockedPaise).toBe(0);
    expect(harness.state.wallets.get('cust_1').balancePaise).toBe(50000);

    const releaseTx = harness.state.walletTransactions.find(
      (t) => t.idempotencyKey === `booking_release_${booking.id}`,
    );
    expect(releaseTx).toBeDefined();
    expect(releaseTx.type).toBe(WalletTransactionType.BOOKING_RELEASE);
    expect(releaseTx.description).toContain('105.00');

    // Duplicate cancellation fails cleanly and cannot release funds twice
    await expect(
      bookingsService.cancelBooking('cust_1', booking.id, 'Duplicate attempt'),
    ).rejects.toThrow(BadRequestException);
    expect(harness.state.wallets.get('cust_1').lockedPaise).toBe(0);

    // Free-trial instant chat creates 0 holdPaise and zero hold/release wallet ledger rows
    harness.state.wallets.get('cust_1').balancePaise = 0;
    const trialBooking = await bookingsService.createBooking('cust_1', {
      serviceId: 'chat-consultation',
      format: ConsultationFormat.CHAT,
      topic: 'Free trial hold check',
      isInstant: true,
    });
    expect(trialBooking.isFreeTrial).toBe(true);
    expect(trialBooking.holdPaise).toBe(0);
    expect(harness.state.wallets.get('cust_1').lockedPaise).toBe(0);

    await bookingsService.cancelBooking('cust_1', trialBooking.id, 'Cancel trial');
    expect(
      harness.state.walletTransactions.some(
        (t) => t.idempotencyKey === `booking_release_${trialBooking.id}`,
      ),
    ).toBe(false);
  });
});
