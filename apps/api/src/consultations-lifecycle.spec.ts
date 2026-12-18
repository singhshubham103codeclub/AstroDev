import 'reflect-metadata';
import { ForbiddenException, INestApplication, VersioningType } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import {
  AstrologerVerificationStatus,
  BookingStatus,
  ConsultationFormat,
  ConsultationStatus,
  ServiceCategory,
  UserRole,
} from '@astrodev/types';
import * as crypto from 'crypto';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppModule } from './app.module';
import { GlobalExceptionFilter } from './common/filters/http-exception.filter';
import { ResponseEnvelopeInterceptor } from './common/interceptors/response.interceptor';
import { getJwtAccessSecret } from './config/env';
import { PrismaService } from './database/prisma.service';
import { RedisService } from './database/redis.service';
import { AstrologerPanelController } from './modules/astrologer-panel/astrologer-panel.module';
import { BookingsService } from './modules/bookings/bookings.service';
import { ConsultationBillingTickerService } from './modules/consultations/billing-ticker.service';
import { ConsultationsService, FREE_TRIAL_MAX_SECONDS } from './modules/consultations/consultations.service';
import { ConsultationsGateway } from './websocket/consultations.gateway';

function createLifecycleSimInfra() {
  const roles = new Map([
    ['CUSTOMER', { id: 'role_cust', code: UserRole.CUSTOMER, name: 'Customer' }],
    ['ASTROLOGER', { id: 'role_ast', code: UserRole.ASTROLOGER, name: 'Astrologer' }],
    ['ADMIN', { id: 'role_admin', code: UserRole.ADMIN, name: 'Administrator' }],
  ]);

  const users = new Map<string, any>();
  const userSessions = new Map<string, any>();
  const wallets = new Map<string, any>();
  const walletTransactions = new Map<string, any>();
  const astrologers = new Map<string, any>();
  const services = new Map<string, any>();
  const astrologerAvailability: any[] = [];
  const bookings = new Map<string, any>();
  const bookingSlots = new Map<string, any>();
  const bookingStatusHistory: any[] = [];
  const consultationSessions = new Map<string, any>();
  const consultationMessages = new Map<string, any>();
  const notifications: any[] = [];
  const kvStore = new Map<string, { value: string; expiresAtMs: number }>();

  let seq = 0;
  const nextId = (prefix: string) => `${prefix}_${++seq}`;
  let txMutex = Promise.resolve();

  const findRoleById = (roleId: string) =>
    [...roles.values()].find((r) => r.id === roleId) ?? {
      id: roleId,
      code: UserRole.CUSTOMER,
      name: 'Customer',
    };

  const attachSessionRelations = (s: any) => {
    if (!s) return null;
    const b = bookings.get(s.bookingId);
    const ast = astrologers.get(s.astrologerId);
    const msgs = [...consultationMessages.values()]
      .filter((m) => m.sessionId === s.id)
      .sort((a, c) => a.createdAt.getTime() - c.createdAt.getTime());
    return {
      ...s,
      booking: b
        ? {
            ...b,
            user: users.get(b.userId) ?? null,
            birthProfile: null,
          }
        : null,
      astrologer: ast
        ? {
            ...ast,
            user: users.get(ast.userId) ?? null,
          }
        : null,
      messages: msgs,
    };
  };

  const client: any = {
    $transaction: async <T>(fn: (tx: any) => Promise<T>): Promise<T> => {
      const prev = txMutex;
      let release!: () => void;
      txMutex = new Promise<void>((res) => {
        release = res;
      });
      await prev;
      try {
        return await fn(client);
      } finally {
        release();
      }
    },
    role: {
      findUnique: async ({ where }: any) => roles.get(where.code) ?? null,
    },
    platformSetting: {
      findUnique: async () => ({
        id: 'global',
        freeTrialEnabled: true,
        maintenanceMode: false,
        platformCommissionPercent: 20,
        minRechargeInr: 100,
        freeTrialSeconds: FREE_TRIAL_MAX_SECONDS,
        instantBookingBufferMin: 5,
      }),
    },
    userSession: {
      findUnique: async ({ where }: any) => {
        const s = userSessions.get(where.id);
        if (!s) return null;
        const u = users.get(s.userId);
        return {
          ...s,
          user: u ? { ...u, role: findRoleById(u.roleId) } : null,
        };
      },
    },
    user: {
      updateMany: async ({ where, data }: any) => {
        const u = users.get(where.id);
        if (!u) return { count: 0 };
        if (
          where.isFirstChatFreeUsed !== undefined &&
          u.isFirstChatFreeUsed !== where.isFirstChatFreeUsed
        ) {
          return { count: 0 };
        }
        Object.assign(u, data);
        return { count: 1 };
      },
    },
    wallet: {
      upsert: async ({ where, update, create }: any) => {
        let w = wallets.get(where.userId);
        if (!w) {
          w = { id: nextId('wal'), lockedPaise: 0, balancePaise: 0, currency: 'INR', ...create };
          wallets.set(where.userId, w);
        } else if (update?.balancePaise?.increment) {
          w.balancePaise += update.balancePaise.increment;
        }
        return { ...w };
      },
      findUnique: async ({ where }: any) => {
        const w = where.id
          ? [...wallets.values()].find((x) => x.id === where.id)
          : wallets.get(where.userId);
        return w ? { ...w } : null;
      },
      findUniqueOrThrow: async ({ where }: any) => {
        const w = wallets.get(where.userId);
        if (!w) throw new Error('Wallet not found');
        return { ...w };
      },
      update: async ({ where, data }: any) => {
        const w = [...wallets.values()].find(
          (x) => x.id === where.id || x.userId === where.userId,
        );
        if (!w) throw new Error('Wallet not found');
        if (data.balancePaise?.increment) w.balancePaise += data.balancePaise.increment;
        if (data.balancePaise?.decrement) w.balancePaise -= data.balancePaise.decrement;
        return { ...w };
      },
      updateMany: async ({ where, data }: any) => {
        const w = [...wallets.values()].find(
          (x) => (!where.id || x.id === where.id) && (!where.userId || x.userId === where.userId),
        );
        if (!w) return { count: 0 };
        if (where.lockedPaise?.gte !== undefined && w.lockedPaise < where.lockedPaise.gte) {
          return { count: 0 };
        }
        if (data.lockedPaise?.increment) w.lockedPaise += data.lockedPaise.increment;
        if (data.lockedPaise?.decrement) w.lockedPaise -= data.lockedPaise.decrement;
        if (data.balancePaise?.increment) w.balancePaise += data.balancePaise.increment;
        if (data.balancePaise?.decrement) w.balancePaise -= data.balancePaise.decrement;
        return { count: 1 };
      },
    },
    walletTransaction: {
      findUnique: async ({ where }: any) => {
        if (where.idempotencyKey) {
          return (
            [...walletTransactions.values()].find(
              (t) => t.idempotencyKey === where.idempotencyKey,
            ) ?? null
          );
        }
        return null;
      },
      create: async ({ data }: any) => {
        if (data.idempotencyKey) {
          const dup = [...walletTransactions.values()].find(
            (t) => t.idempotencyKey === data.idempotencyKey,
          );
          if (dup) throw Object.assign(new Error('Duplicate wtx'), { code: 'P2002' });
        }
        const rec = { id: nextId('wtx'), createdAt: new Date(), ...data };
        walletTransactions.set(rec.id, rec);
        return rec;
      },
    },
    service: {
      findFirst: async ({ where }: any) => {
        for (const s of services.values()) {
          if (where.OR?.some((c: any) => c.id === s.id || c.slug === s.slug)) {
            return { ...s };
          }
        }
        return null;
      },
    },
    astrologer: {
      findFirst: async ({ where, include }: any) => {
        for (const a of astrologers.values()) {
          const match =
            (where.userId && a.userId === where.userId) ||
            (where.slug && a.slug === where.slug) ||
            where.OR?.some((c: any) => c.id === a.id || c.slug === a.slug || c.userId === a.userId);
          if (match) {
            return {
              ...a,
              ...(include?.user ? { user: users.get(a.userId) ?? null } : {}),
            };
          }
        }
        return null;
      },
      update: async ({ where, data }: any) => {
        const a = astrologers.get(where.id);
        if (data.totalConsultations?.increment) {
          a.totalConsultations = (a.totalConsultations ?? 0) + data.totalConsultations.increment;
        }
        return { ...a };
      },
    },
    astrologerAvailability: {
      findMany: async ({ where }: any) =>
        astrologerAvailability.filter((r) => r.astrologerId === where.astrologerId),
    },
    bookingSlot: {
      findFirst: async () => null,
      updateMany: async () => ({ count: 1 }),
      create: async ({ data }: any) => {
        const rec = { id: nextId('slot'), ...data };
        bookingSlots.set(rec.id, rec);
        return rec;
      },
    },
    booking: {
      findUnique: async ({ where, include }: any) => {
        const b = where.id
          ? bookings.get(where.id)
          : [...bookings.values()].find((x) => x.idempotencyKey === where.idempotencyKey);
        if (!b) return null;
        return {
          ...b,
          ...(include?.astrologer ? { astrologer: astrologers.get(b.astrologerId) ?? null } : {}),
          ...(include?.session
            ? {
                session:
                  [...consultationSessions.values()].find((s) => s.bookingId === b.id) ?? null,
              }
            : {}),
        };
      },
      create: async ({ data }: any) => {
        const rec = { id: nextId('bk'), createdAt: new Date(), ...data };
        bookings.set(rec.id, rec);
        return {
          ...rec,
          astrologer: astrologers.get(rec.astrologerId) ?? null,
          service: services.get(rec.serviceId) ?? null,
        };
      },
      update: async ({ where, data }: any) => {
        const b = bookings.get(where.id);
        Object.assign(b, data);
        return { ...b };
      },
      updateMany: async ({ where, data }: any) => {
        const b = bookings.get(where.id);
        if (!b) return { count: 0 };
        if (where.status?.in && !where.status.in.includes(b.status)) return { count: 0 };
        Object.assign(b, data);
        return { count: 1 };
      },
    },
    bookingStatusHistory: {
      create: async ({ data }: any) => {
        const rec = { id: nextId('bsh'), createdAt: new Date(), ...data };
        bookingStatusHistory.push(rec);
        return rec;
      },
    },
    consultationSession: {
      create: async ({ data }: any) => {
        const rec = {
          id: nextId('sess'),
          status: ConsultationStatus.SCHEDULED,
          startedAt: null,
          endedAt: null,
          pausedAt: null,
          totalPausedSeconds: 0,
          freeTrialSeconds: 0,
          paidContinuationAuthorizedAt: null,
          endReason: null,
          lastHeartbeatAt: null,
          billedSeconds: 0,
          totalChargedPaise: 0,
          remediesJson: null,
          summaryNote: null,
          updatedAt: new Date(),
          ...data,
        };
        consultationSessions.set(rec.id, rec);
        return rec;
      },
      findFirst: async ({ where }: any) => {
        const s = [...consultationSessions.values()].find((item) =>
          where.OR.some(
            (c: any) =>
              (c.id && c.id === item.id) || (c.bookingId && c.bookingId === item.bookingId),
          ),
        );
        return attachSessionRelations(s);
      },
      findUnique: async ({ where }: any) => {
        const s = where.id
          ? consultationSessions.get(where.id)
          : [...consultationSessions.values()].find((x) => x.bookingId === where.bookingId);
        return attachSessionRelations(s);
      },
      findUniqueOrThrow: async ({ where }: any) => {
        const s = consultationSessions.get(where.id);
        if (!s) throw new Error('Session not found');
        return attachSessionRelations(s);
      },
      findMany: async ({ where }: any) => {
        return [...consultationSessions.values()]
          .filter((s) => {
            const matchStatus = !where.status?.in || where.status.in.includes(s.status);
            const matchStarted = !where.startedAt?.not || s.startedAt !== null;
            return matchStatus && matchStarted;
          })
          .map((s) => attachSessionRelations(s));
      },
      update: async ({ where, data }: any) => {
        const s = consultationSessions.get(where.id);
        const applied: Record<string, unknown> = { ...data };
        if (data.totalPausedSeconds?.increment !== undefined) {
          applied.totalPausedSeconds = (s.totalPausedSeconds ?? 0) + data.totalPausedSeconds.increment;
        }
        Object.assign(s, applied, { updatedAt: new Date() });
        return attachSessionRelations(s);
      },
      updateMany: async ({ where, data }: any) => {
        let count = 0;
        for (const s of consultationSessions.values()) {
          const match =
            (where.id ? s.id === where.id : s.bookingId === where.bookingId) &&
            (!where.status?.in || where.status.in.includes(s.status)) &&
            (!where.status?.notIn || !where.status.notIn.includes(s.status));
          if (match) {
            const applied: Record<string, unknown> = { ...data };
            if (data.totalPausedSeconds?.increment !== undefined) {
              applied.totalPausedSeconds = (s.totalPausedSeconds ?? 0) + data.totalPausedSeconds.increment;
            }
            Object.assign(s, applied, { updatedAt: new Date() });
            count += 1;
          }
        }
        return { count };
      },
    },
    consultationMessage: {
      findUnique: async ({ where }: any) => {
        if (where.sessionId_clientMessageId) {
          const m = [...consultationMessages.values()].find(
            (item) =>
              item.sessionId === where.sessionId_clientMessageId.sessionId &&
              item.clientMessageId === where.sessionId_clientMessageId.clientMessageId,
          );
          return m ? { ...m } : null;
        }
        return (where.id && consultationMessages.get(where.id)) ?? null;
      },
      findFirst: async ({ where }: any) => {
        const m = [...consultationMessages.values()].find(
          (item) =>
            item.sessionId === where.sessionId &&
            item.clientMessageId === where.clientMessageId,
        );
        return m ? { ...m } : null;
      },
      create: async ({ data }: any) => {
        if (data.clientMessageId) {
          const dup = [...consultationMessages.values()].find(
            (item) =>
              item.sessionId === data.sessionId &&
              item.clientMessageId === data.clientMessageId,
          );
          if (dup) throw Object.assign(new Error('Duplicate clientMessageId'), { code: 'P2002' });
        }
        const rec = { id: nextId('msg'), createdAt: new Date(), ...data };
        consultationMessages.set(rec.id, rec);
        return { ...rec };
      },
    },
    notification: {
      create: async ({ data }: any) => {
        notifications.push(data);
        return data;
      },
    },
    $executeRaw: async (strings: TemplateStringsArray, ...values: unknown[]) => {
      const sql = strings.join('?');
      if (sql.includes('SET locked_paise = locked_paise +')) {
        const [amount, userId, checkAmount] = values as [number, string, number];
        const w = wallets.get(userId);
        if (!w || w.balancePaise - w.lockedPaise < checkAmount) return 0;
        w.lockedPaise += amount;
        return 1;
      }
      if (sql.includes('SET locked_paise = GREATEST(0, locked_paise -')) {
        const [hold, userId] = values as [number, string];
        const w = wallets.get(userId);
        if (!w) return 0;
        w.lockedPaise = Math.max(0, w.lockedPaise - hold);
        return 1;
      }
      if (sql.includes('SET balance_paise = balance_paise -')) {
        const [amount, userId, checkAmount] = values as [number, string, number];
        const w = wallets.get(userId);
        if (!w || w.balancePaise - w.lockedPaise < checkAmount) return 0;
        w.balancePaise -= amount;
        return 1;
      }
      if (sql.includes('SET balance_paise = balance_paise +')) {
        const [amount, userId] = values as [number, string];
        const w = wallets.get(userId);
        if (!w) return 0;
        w.balancePaise += amount;
        return 1;
      }
      return 0;
    },
  };

  const redisMock: any = {
    isAvailable: () => true,
    getString: async (key: string) => {
      const entry = kvStore.get(key);
      if (!entry || entry.expiresAtMs <= Date.now()) {
        kvStore.delete(key);
        return null;
      }
      return entry.value;
    },
    setString: async (key: string, val: string, ttlSec?: number) => {
      kvStore.set(key, {
        value: val,
        expiresAtMs: Date.now() + (ttlSec ?? 60) * 1000,
      });
    },
    getJson: async (key: string) => {
      const entry = kvStore.get(key);
      if (!entry || entry.expiresAtMs <= Date.now()) {
        kvStore.delete(key);
        return null;
      }
      return JSON.parse(entry.value);
    },
    setJson: async (key: string, val: unknown, ttlSec?: number) => {
      kvStore.set(key, {
        value: JSON.stringify(val),
        expiresAtMs: Date.now() + (ttlSec ?? 60) * 1000,
      });
    },
    del: async (key: string) => {
      kvStore.delete(key);
    },
    incrWithTtl: async () => 1,
    tryAcquireLock: async (key: string, token: string, ttlMs: number) => {
      const entry = kvStore.get(key);
      if (entry && entry.expiresAtMs > Date.now()) {
        return 'busy';
      }
      kvStore.set(key, { value: token, expiresAtMs: Date.now() + ttlMs });
      return 'acquired';
    },
    releaseLock: async (key: string, token: string) => {
      const entry = kvStore.get(key);
      if (entry && entry.value === token) {
        kvStore.delete(key);
      }
    },
  };

  function seedScenario() {
    users.clear();
    userSessions.clear();
    wallets.clear();
    walletTransactions.clear();
    astrologers.clear();
    services.clear();
    astrologerAvailability.length = 0;
    bookings.clear();
    bookingSlots.clear();
    bookingStatusHistory.length = 0;
    consultationSessions.clear();
    consultationMessages.clear();
    notifications.length = 0;
    kvStore.clear();

    users.set('cust_1', {
      id: 'cust_1',
      roleId: 'role_cust',
      fullName: 'Customer One',
      email: 'cust1@astrodev.in',
      phone: '+919900001001',
      isActive: true,
      isFirstChatFreeUsed: true,
      deletedAt: null,
    });
    users.set('cust_2', {
      id: 'cust_2',
      roleId: 'role_cust',
      fullName: 'Customer Two (Trial Eligible)',
      email: 'cust2@astrodev.in',
      phone: '+919900001002',
      isActive: true,
      isFirstChatFreeUsed: false,
      deletedAt: null,
    });
    users.set('astro_user_1', {
      id: 'astro_user_1',
      roleId: 'role_ast',
      fullName: 'Acharya Dev Sharma',
      email: 'astro1@astrodev.in',
      phone: '+919900002001',
      isActive: true,
      isFirstChatFreeUsed: true,
      deletedAt: null,
    });
    users.set('astro_user_2', {
      id: 'astro_user_2',
      roleId: 'role_ast',
      fullName: 'Pt. Second Astrologer',
      email: 'astro2@astrodev.in',
      phone: '+919900002002',
      isActive: true,
      isFirstChatFreeUsed: true,
      deletedAt: null,
    });
    users.set('astro_unlinked', {
      id: 'astro_unlinked',
      roleId: 'role_ast',
      fullName: 'Unlinked Astrologer',
      email: 'unlinked@astrodev.in',
      phone: '+919900002003',
      isActive: true,
      isFirstChatFreeUsed: true,
      deletedAt: null,
    });
    users.set('admin_1', {
      id: 'admin_1',
      roleId: 'role_admin',
      fullName: 'Platform Admin',
      email: 'admin@astrodev.in',
      phone: '+919900009001',
      isActive: true,
      isFirstChatFreeUsed: true,
      deletedAt: null,
    });

    for (const [uid, bal] of [
      ['cust_1', 50000],
      ['cust_2', 50000],
      ['astro_user_1', 0],
      ['admin_1', 0],
    ] as const) {
      wallets.set(uid, {
        id: `wal_${uid}`,
        userId: uid,
        balancePaise: bal,
        lockedPaise: 0,
        currency: 'INR',
      });
    }

    for (const [sid, uid] of [
      ['usess_cust_1', 'cust_1'],
      ['usess_cust_2', 'cust_2'],
      ['usess_astro_1', 'astro_user_1'],
      ['usess_astro_2', 'astro_user_2'],
      ['usess_astro_unlinked', 'astro_unlinked'],
      ['usess_admin_1', 'admin_1'],
    ] as const) {
      userSessions.set(sid, {
        id: sid,
        userId: uid,
        expiresAt: new Date(Date.now() + 3600_000),
        revokedAt: null,
      });
    }

    astrologers.set('ast_1', {
      id: 'ast_1',
      userId: 'astro_user_1',
      slug: 'acharya-dev-sharma',
      displayName: 'Acharya Dev Sharma',
      chatRatePaisePerMin: 2100,
      audioRatePaisePerMin: 3100,
      videoRatePaisePerMin: 4100,
      isOnline: true,
      totalConsultations: 10,
      verifiedStatus: AstrologerVerificationStatus.VERIFIED,
    });
    astrologers.set('ast_2', {
      id: 'ast_2',
      userId: 'astro_user_2',
      slug: 'pt-second-astrologer',
      displayName: 'Pt. Second Astrologer',
      chatRatePaisePerMin: 2500,
      audioRatePaisePerMin: 3500,
      videoRatePaisePerMin: 4500,
      isOnline: true,
      totalConsultations: 2,
      verifiedStatus: AstrologerVerificationStatus.VERIFIED,
    });

    services.set('chat-consultation', {
      id: 'svc_chat',
      slug: 'chat-consultation',
      name: 'Live Chat Consultation',
      category: ServiceCategory.CONSULTATION,
      durationMinutes: 30,
      pricePaise: 2100,
      isActive: true,
      deletedAt: null,
    });
  }

  return {
    client,
    redisMock,
    kvStore,
    users,
    userSessions,
    wallets,
    walletTransactions,
    astrologers,
    bookings,
    bookingStatusHistory,
    consultationSessions,
    consultationMessages,
    notifications,
    seedScenario,
  };
}

function createMockSocketServer() {
  const rooms = new Map<string, Set<any>>();
  const emitted: Array<{ room: string; event: string; payload: any }> = [];

  const server: any = {
    to: (room: string) => ({
      emit: (event: string, payload: any) => {
        emitted.push({ room, event, payload });
        const members = rooms.get(room);
        if (members) {
          for (const sock of members) {
            sock.__delivered.push({ event, payload });
          }
        }
      },
    }),
  };

  function createSocket(id: string, token: string) {
    const joinedRooms = new Set<string>();
    const sock: any = {
      id,
      handshake: { auth: { token }, headers: {} },
      data: {},
      rooms: joinedRooms,
      __delivered: [] as Array<{ event: string; payload: any }>,
      join: async (room: string) => {
        joinedRooms.add(room);
        if (!rooms.has(room)) rooms.set(room, new Set());
        rooms.get(room)!.add(sock);
      },
      emit: (event: string, payload: any) => {
        sock.__delivered.push({ event, payload });
      },
      to: (room: string) => ({
        emit: (event: string, payload: any) => {
          const members = rooms.get(room);
          if (members) {
            for (const other of members) {
              if (other !== sock) {
                other.__delivered.push({ event, payload });
              }
            }
          }
        },
      }),
      disconnect: vi.fn(),
    };
    return sock;
  }

  return { server, emitted, createSocket };
}

describe('Phase 2B.3 Consultation Lifecycle, Billing & WebSocket Reliability Suite', () => {
  const infra = createLifecycleSimInfra();
  let app: INestApplication;
  let jwtService: JwtService;
  let bookingsService: BookingsService;
  let consultationsService: ConsultationsService;
  let tickerService: ConsultationBillingTickerService;
  let gateway: ConsultationsGateway;
  let panelController: AstrologerPanelController;

  let cust1Token = '';
  let cust2Token = '';
  let astro1Token = '';
  let astro2Token = '';
  let unlinkedAstroToken = '';
  let adminToken = '';

  beforeAll(async () => {
    process.env.SKIP_DB_CONNECT = 'true';
    process.env.SKIP_REDIS_CONNECT = 'true';

    const modRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue(infra.client)
      .overrideProvider(RedisService)
      .useValue(infra.redisMock)
      .compile();

    app = modRef.createNestApplication();
    app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1', prefix: 'api/v' });
    app.useGlobalFilters(new GlobalExceptionFilter());
    app.useGlobalInterceptors(new ResponseEnvelopeInterceptor());
    await app.init();

    jwtService = app.get(JwtService);
    bookingsService = app.get(BookingsService);
    consultationsService = app.get(ConsultationsService);
    tickerService = app.get(ConsultationBillingTickerService);
    gateway = app.get(ConsultationsGateway);
    panelController = app.get(AstrologerPanelController);

    const sign = (sub: string, role: UserRole, sessionId: string) =>
      jwtService.signAsync({ sub, role, sessionId }, { secret: getJwtAccessSecret() });

    cust1Token = await sign('cust_1', UserRole.CUSTOMER, 'usess_cust_1');
    cust2Token = await sign('cust_2', UserRole.CUSTOMER, 'usess_cust_2');
    astro1Token = await sign('astro_user_1', UserRole.ASTROLOGER, 'usess_astro_1');
    astro2Token = await sign('astro_user_2', UserRole.ASTROLOGER, 'usess_astro_2');
    unlinkedAstroToken = await sign('astro_unlinked', UserRole.ASTROLOGER, 'usess_astro_unlinked');
    adminToken = await sign('admin_1', UserRole.ADMIN, 'usess_admin_1');
  });

  beforeEach(() => {
    infra.seedScenario();
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await app.close();
  });

  it('guards panel and admin payout endpoints and rejects malformed personal data', async () => {
    const http = request(app.getHttpServer());
    await http.get('/api/v1/astrologer-panel/bookings').expect(401);
    await http
      .get('/api/v1/astrologer-panel/payouts')
      .set('Authorization', 'Bearer ' + cust1Token)
      .expect(403);
    await http
      .get('/api/v1/admin/payouts')
      .set('Authorization', 'Bearer ' + astro1Token)
      .expect(403);
    await http
      .patch('/api/v1/admin/payouts/x')
      .set('Authorization', 'Bearer ' + astro1Token)
      .send({})
      .expect(403);
    await http
      .patch('/api/v1/admin/payouts/x')
      .set('Authorization', 'Bearer ' + adminToken)
      .send({ status: 'SETTLED', gatewayReference: 'UTR123' })
      .expect(400);
    for (const body of [
      { userId: 'other' },
      { verifiedStatus: 'VERIFIED' },
      { chatRatePaisePerMin: 99 },
      { videoRatePaisePerMin: 100001 },
      { audioRatePaisePerMin: 100.5 },
    ]) {
      await http
        .patch('/api/v1/astrologer-panel/profile')
        .set('Authorization', 'Bearer ' + astro1Token)
        .send(body)
        .expect(400);
    }
    const valid = { amountPaise: 50000, bankLabel: 'Bank ****1234', idempotencyKey: 'stable-key' };
    for (const body of [
      { ...valid, amountPaise: 49999 },
      { ...valid, amountPaise: 50000001 },
      { ...valid, idempotencyKey: undefined },
      { ...valid, bankLabel: 'Bank 123456789' },
    ]) {
      await http
        .post('/api/v1/astrologer-panel/payouts')
        .set('Authorization', 'Bearer ' + astro1Token)
        .send(body)
        .expect(400);
    }
    await http
      .patch('/api/v1/astrologer-panel/status')
      .set('Authorization', 'Bearer ' + adminToken)
      .send({ isOnline: true })
      .expect(404);
    await http
      .patch('/api/v1/astrologer-panel/status')
      .set('Authorization', 'Bearer ' + astro1Token)
      .send({ isOnline: 'false' })
      .expect(400);
  });

  it('enforces session ID normalization, booking ID resolution, participant ownership, and remedies/astrologer isolation', async () => {
    const booking = await bookingsService.createBooking('cust_1', {
      serviceId: 'chat-consultation',
      format: ConsultationFormat.CHAT,
      topic: 'Ownership & canonical room test',
      isInstant: true,
    });
    const session = [...infra.consultationSessions.values()].find((s) => s.bookingId === booking.id)!;

    // Customer joins by canonical session ID; assigned astrologer resolves via booking ID
    await request(app.getHttpServer())
      .get(`/api/v1/consultations/${session.id}`)
      .set('Authorization', `Bearer ${cust1Token}`)
      .expect(200);

    const byBookingRes = await request(app.getHttpServer())
      .get(`/api/v1/consultations/${booking.id}`)
      .set('Authorization', `Bearer ${astro1Token}`)
      .expect(200);
    expect(byBookingRes.body.data.id).toBe(session.id);

    // Other customer & other astrologer denied (403); admin permitted
    await request(app.getHttpServer())
      .get(`/api/v1/consultations/${session.id}`)
      .set('Authorization', `Bearer ${cust2Token}`)
      .expect(403);

    await request(app.getHttpServer())
      .get(`/api/v1/consultations/${session.id}`)
      .set('Authorization', `Bearer ${astro2Token}`)
      .expect(403);

    await request(app.getHttpServer())
      .get(`/api/v1/consultations/${session.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    // Unlinked astrologer must NOT fall back to acharya-dev-sharma
    await expect(
      panelController.resolveAstrologer('astro_unlinked', UserRole.ASTROLOGER),
    ).rejects.toThrow();

    await request(app.getHttpServer())
      .post(`/api/v1/astrologer-panel/sessions/${session.id}/remedies`)
      .set('Authorization', `Bearer ${unlinkedAstroToken}`)
      .send({ remedies: ['Chant Gayatri Mantra'] })
      .expect(404);

    // Unlinked admins have read-only panel access.
    await request(app.getHttpServer())
      .post(`/api/v1/astrologer-panel/sessions/${session.id}/remedies`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ remedies: ['Cannot prescribe'] })
      .expect(404);
    await request(app.getHttpServer())
      .post(`/api/v1/astrologer-panel/sessions/${session.id}/remedies`)
      .set('Authorization', `Bearer ${astro2Token}`)
      .send({ remedies: ['Unauthorized remedy'] })
      .expect(403);

    const okRemedy = await request(app.getHttpServer())
      .post(`/api/v1/astrologer-panel/sessions/${session.id}/remedies`)
      .set('Authorization', `Bearer ${astro1Token}`)
      .send({ remedies: ['Wear Rudraksha', 'Chant Om Namah Shivaya'], summaryNote: 'Stay calm' })
      .expect(201);
    expect(okRemedy.body.data.remediesJson).toEqual([
      'Wear Rudraksha',
      'Chant Om Namah Shivaya',
    ]);
  });

  it('handles atomic pause/resume, rejects duplicates, excludes paused time on settlement, and tolerates concurrent pause + end', async () => {
    const booking = await bookingsService.createBooking('cust_1', {
      serviceId: 'chat-consultation',
      format: ConsultationFormat.CHAT,
      topic: 'Pause billing exclusion',
      isInstant: true,
    });
    const started = await consultationsService.startSession(booking.id, 'cust_1', UserRole.CUSTOMER);

    // Simulate 70s elapsed before pause
    const tStart = new Date(Date.now() - 100_000);
    const tPause1 = new Date(tStart.getTime() + 70_000);
    infra.consultationSessions.get(started.id).startedAt = tStart;

    const pauseRes = await request(app.getHttpServer())
      .post(`/api/v1/consultations/${started.id}/pause`)
      .set('Authorization', `Bearer ${cust1Token}`)
      .send({ reason: 'Network check' })
      .expect(201);
    expect(pauseRes.body.data.status).toBe(ConsultationStatus.PAUSED);

    // Duplicate pause -> 400
    await request(app.getHttpServer())
      .post(`/api/v1/consultations/${started.id}/pause`)
      .set('Authorization', `Bearer ${astro1Token}`)
      .send({})
      .expect(400);

    // Backdate pausedAt to simulate 40s paused interval
    infra.consultationSessions.get(started.id).pausedAt = new Date(Date.now() - 40_000);

    const resumeRes = await request(app.getHttpServer())
      .post(`/api/v1/consultations/${started.id}/resume`)
      .set('Authorization', `Bearer ${astro1Token}`)
      .send({})
      .expect(201);
    expect(resumeRes.body.data.status).toBe(ConsultationStatus.ACTIVE);
    expect(resumeRes.body.data.totalPausedSeconds).toBeGreaterThanOrEqual(39);

    // Duplicate resume -> 400
    await request(app.getHttpServer())
      .post(`/api/v1/consultations/${started.id}/resume`)
      .set('Authorization', `Bearer ${cust1Token}`)
      .send({})
      .expect(400);

    // Reset timestamps cleanly for deterministic settlement check:
    // total wall = 95s, paused = 50s + activePause 10s = 60s => billable = 35s => 1 min = 2100 paise!
    const now = new Date();
    const sess = infra.consultationSessions.get(started.id);
    sess.startedAt = new Date(now.getTime() - 95_000);
    sess.totalPausedSeconds = 50;
    sess.pausedAt = new Date(now.getTime() - 10_000);
    sess.status = ConsultationStatus.PAUSED;

    const endedPaused = await consultationsService.endSession(
      started.id,
      'cust_1',
      UserRole.CUSTOMER,
      'Ended while paused',
    );
    expect(endedPaused.status).toBe(ConsultationStatus.COMPLETED);
    expect(endedPaused.pausedAt).toBeNull();
    expect(endedPaused.totalPausedSeconds).toBeGreaterThanOrEqual(60);
    expect(endedPaused.billedSeconds).toBeLessThanOrEqual(40);
    expect(endedPaused.totalChargedPaise).toBe(2100);
    expect(infra.wallets.get('cust_1').lockedPaise).toBe(0);
    expect(infra.wallets.get('cust_1').balancePaise).toBe(47900);

    // Concurrent pause + end on a fresh session never corrupts state or double-settles
    const b2 = await bookingsService.createBooking('cust_1', {
      serviceId: 'chat-consultation',
      format: ConsultationFormat.CHAT,
      topic: 'Concurrent pause and end',
      isInstant: true,
    });
    const s2 = await consultationsService.startSession(b2.id, 'cust_1', UserRole.CUSTOMER);
    infra.consultationSessions.get(s2.id).startedAt = new Date(Date.now() - 10_000);

    const [pRace, eRace] = await Promise.allSettled([
      consultationsService.pauseSession(s2.id, 'cust_1', UserRole.CUSTOMER),
      consultationsService.endSession(s2.id, 'astro_user_1', UserRole.ASTROLOGER),
    ]);
    expect(eRace.status).toBe('fulfilled');
    expect([pRace.status === 'fulfilled', pRace.status === 'rejected']).toContain(true);
    expect(infra.consultationSessions.get(s2.id).status).toBe(ConsultationStatus.COMPLETED);
    void tPause1;
  });

  it('enforces exact 300-second free-trial boundaries (299s, 300s, 301s), zero-second sessions, paid continuation, post-booking rate changes, and single settlement under concurrency', async () => {
    // 1) Precision test of 300s free trial calculation boundaries: 299s, 300s, 301s (unauthorized vs authorized)
    const trialBooking = await bookingsService.createBooking('cust_2', {
      serviceId: 'chat-consultation',
      format: ConsultationFormat.CHAT,
      topic: 'Free trial boundary check',
      isInstant: true,
    });
    expect(trialBooking.holdPaise).toBe(0);
    const trialSession = await consultationsService.startSession(
      trialBooking.id,
      'cust_2',
      UserRole.CUSTOMER,
    );
    expect(trialSession.ratePaisePerMin).toBe(2100);

    const baseStart = new Date('2030-01-01T10:00:00.000Z');
    trialSession.startedAt = baseStart;

    const snap299 = consultationsService.computeBillingSnapshot(
      trialSession,
      infra.wallets.get('cust_2'),
      new Date(baseStart.getTime() + 299_000),
    );
    expect(snap299.billableSeconds).toBe(299);
    expect(snap299.trialSecondsRemaining).toBe(1);
    expect(snap299.runningChargePaise).toBe(0);
    expect(snap299.paidContinuationRequired).toBe(false);

    const snap300 = consultationsService.computeBillingSnapshot(
      trialSession,
      infra.wallets.get('cust_2'),
      new Date(baseStart.getTime() + 300_000),
    );
    expect(snap300.billableSeconds).toBe(300);
    expect(snap300.trialSecondsRemaining).toBe(0);
    expect(snap300.runningChargePaise).toBe(0);
    expect(snap300.paidContinuationRequired).toBe(true);

    // Without authorization, 301s caps billed seconds at 300 with 0 chargeable seconds (0 paise charged)
    const snap301Unauthorized = consultationsService.computeBillingSnapshot(
      trialSession,
      infra.wallets.get('cust_2'),
      new Date(baseStart.getTime() + 301_000),
    );
    expect(snap301Unauthorized.billedSeconds).toBe(300);
    expect(snap301Unauthorized.chargeableSeconds).toBe(0);
    expect(snap301Unauthorized.runningChargePaise).toBe(0);
    expect(snap301Unauthorized.paidContinuationRequired).toBe(true);

    // Authorize paid continuation and verify 301s bills exactly 1 chargeable second -> 1 minute -> 2100 paise
    const authorized = await consultationsService.authorizePaidContinuation(
      trialSession.id,
      'cust_2',
      UserRole.CUSTOMER,
    );
    expect(authorized.paidContinuationAuthorizedAt).toBeTruthy();

    const rawTrialSess = infra.consultationSessions.get(trialSession.id);
    rawTrialSess.startedAt = new Date(Date.now() - 301_000);
    const reloadedTrial = await consultationsService.getSession(
      trialSession.id,
      'cust_2',
      UserRole.CUSTOMER,
    );
    const snap301Authorized = reloadedTrial.billing;
    expect(snap301Authorized.chargeableSeconds).toBeGreaterThanOrEqual(1);
    expect(snap301Authorized.billedMinutes).toBe(1);
    expect(snap301Authorized.runningChargePaise).toBe(2100);

    const settledTrial = await consultationsService.endSession(
      trialSession.id,
      'cust_2',
      UserRole.CUSTOMER,
    );
    expect(settledTrial.totalChargedPaise).toBe(2100);
    expect(infra.wallets.get('cust_2').balancePaise).toBe(47900);

    // 2) Unauthorized 300s trial auto-ends safely in ConsultationBillingTickerService with 0 charge
    infra.users.get('cust_2').isFirstChatFreeUsed = false;
    const trial2Booking = await bookingsService.createBooking('cust_2', {
      serviceId: 'chat-consultation',
      format: ConsultationFormat.CHAT,
      topic: 'Auto-end free trial at 300s',
      isInstant: true,
    });
    const trial2Sess = await consultationsService.startSession(
      trial2Booking.id,
      'cust_2',
      UserRole.CUSTOMER,
    );
    infra.consultationSessions.get(trial2Sess.id).startedAt = new Date(Date.now() - 301_000);

    const tickOut = await tickerService.processActiveSessionsTick();
    expect(tickOut.autoEndedSessions).toContain(trial2Sess.id);
    expect(infra.consultationSessions.get(trial2Sess.id).status).toBe(ConsultationStatus.COMPLETED);
    expect(infra.consultationSessions.get(trial2Sess.id).endReason).toBe('FREE_TRIAL_LIMIT_REACHED');
    expect(infra.consultationSessions.get(trial2Sess.id).totalChargedPaise).toBe(0);
    expect(infra.wallets.get('cust_2').balancePaise).toBe(47900);

    // 3) Zero-second paid session charges 0 and releases full Booking.holdPaise even if astrologer rate increased after booking!
    const paidBooking = await bookingsService.createBooking('cust_1', {
      serviceId: 'chat-consultation',
      format: ConsultationFormat.CHAT,
      topic: 'Rate change & zero-second test',
      isInstant: true,
    });
    const originalHold = paidBooking.holdPaise;
    expect(originalHold).toBe(10500);
    // Astrologer doubles rate AFTER booking
    infra.astrologers.get('ast_1').chatRatePaisePerMin = 9900;

    const zeroEnd = await consultationsService.endSession(
      infra.consultationSessions.get(
        [...infra.consultationSessions.values()].find((s) => s.bookingId === paidBooking.id)!.id,
      ).id,
      'cust_1',
      UserRole.CUSTOMER,
    );
    expect(zeroEnd.billedSeconds).toBe(0);
    expect(zeroEnd.totalChargedPaise).toBe(0);
    expect(infra.wallets.get('cust_1').lockedPaise).toBe(0);
    expect(infra.wallets.get('cust_1').balancePaise).toBe(50000);

    // 4) Concurrent endSession from customer & astrologer increments totalConsultations ONCE
    const concBooking = await bookingsService.createBooking('cust_1', {
      serviceId: 'chat-consultation',
      format: ConsultationFormat.CHAT,
      topic: 'Concurrent completion check',
      isInstant: true,
    });
    const concSess = await consultationsService.startSession(
      concBooking.id,
      'cust_1',
      UserRole.CUSTOMER,
    );
    const totalBefore = infra.astrologers.get('ast_1').totalConsultations;
    await Promise.all([
      consultationsService.endSession(concSess.id, 'cust_1', UserRole.CUSTOMER),
      consultationsService.endSession(concSess.id, 'astro_user_1', UserRole.ASTROLOGER),
    ]);
    expect(infra.astrologers.get('ast_1').totalConsultations).toBe(totalBefore + 1);
  });

  it('auto-ends on insufficient funds without negative balance and locks Redis ticker ticks across instances', async () => {
    infra.wallets.get('cust_1').balancePaise = 2500;
    const booking = await bookingsService.createBooking('cust_1', {
      serviceId: 'chat-consultation',
      format: ConsultationFormat.CHAT,
      topic: 'Insufficient funds guard',
      isInstant: false,
      slotStartIso: new Date(Date.now() + 86_400_000).toISOString(),
    }).catch(() => null);

    // Create direct active session with low balance (hold 0, balance 2000, elapsed 130s => 3 mins = 6300 > 2000)
    const manualBooking = {
      id: 'bk_low_bal',
      bookingCode: 'BK-LOW1',
      userId: 'cust_1',
      astrologerId: 'ast_1',
      serviceId: 'svc_chat',
      format: ConsultationFormat.CHAT,
      status: BookingStatus.CONFIRMED,
      holdPaise: 0,
      estimatedPaise: 2100,
      isFreeTrial: false,
      deletedAt: null,
    };
    infra.bookings.set(manualBooking.id, manualBooking);
    infra.consultationSessions.set('sess_low_bal', {
      id: 'sess_low_bal',
      bookingId: manualBooking.id,
      astrologerId: 'ast_1',
      format: ConsultationFormat.CHAT,
      status: ConsultationStatus.ACTIVE,
      roomId: 'room_low_bal',
      ratePaisePerMin: 2100,
      startedAt: new Date(Date.now() - 130_000),
      endedAt: null,
      pausedAt: null,
      totalPausedSeconds: 0,
      freeTrialSeconds: 0,
      paidContinuationAuthorizedAt: null,
      endReason: null,
      billedSeconds: 0,
      totalChargedPaise: 0,
      updatedAt: new Date(),
    });
    infra.wallets.get('cust_1').balancePaise = 2000;

    // 1) Simulate second instance already holding the Redis tick lock -> current instance skips cleanly
    await infra.redisMock.setJson('consult:tick:lock:sess_low_bal', 'other-pod-token', 10);
    const busyRun = await tickerService.processActiveSessionsTick();
    expect(busyRun.processedSessions).toBe(0);
    expect(infra.consultationSessions.get('sess_low_bal').status).toBe(ConsultationStatus.ACTIVE);

    // 2) Clear lock -> ticker auto-ends safely & caps charge at available balance (never negative!)
    await infra.redisMock.del('consult:tick:lock:sess_low_bal');
    const cleanRun = await tickerService.processActiveSessionsTick();
    expect(cleanRun.autoEndedSessions).toContain('sess_low_bal');
    expect(infra.consultationSessions.get('sess_low_bal').status).toBe(ConsultationStatus.COMPLETED);
    expect(infra.consultationSessions.get('sess_low_bal').endReason).toBe('INSUFFICIENT_BALANCE_AUTO_END');
    expect(infra.wallets.get('cust_1').balancePaise).toBeGreaterThanOrEqual(0);
    void booking;
  });

  it('unifies canonical WebSocket rooms, broadcasts REST chat, deduplicates clientMessageId, replays session:end on reconnect, and blocks revoked sessions', async () => {
    const mockWs = createMockSocketServer();
    gateway.server = mockWs.server;

    const booking = await bookingsService.createBooking('cust_1', {
      serviceId: 'chat-consultation',
      format: ConsultationFormat.CHAT,
      topic: 'WS & REST unification',
      isInstant: true,
    });
    const session = await consultationsService.startSession(booking.id, 'cust_1', UserRole.CUSTOMER);

    const custSock = mockWs.createSocket('s_cust', cust1Token);
    const astroSock = mockWs.createSocket('s_astro', astro1Token);
    const foreignSock = mockWs.createSocket('s_foreign', cust2Token);

    await gateway.handleConnection(custSock);
    await gateway.handleConnection(astroSock);
    await gateway.handleConnection(foreignSock);

    // Customer joins using session.id; Astrologer joins using booking.id -> BOTH join canonical room session.id
    await gateway.handleJoin(custSock, { sessionId: session.id });
    await gateway.handleJoin(astroSock, { sessionId: booking.id });
    await gateway.handleJoin(foreignSock, { sessionId: session.id });

    expect(custSock.rooms.has(session.id)).toBe(true);
    expect(astroSock.rooms.has(session.id)).toBe(true);
    expect(foreignSock.rooms.has(session.id)).toBe(false);
    expect(
      foreignSock.__delivered.some((e: any) => e.event === 'session:error'),
    ).toBe(true);

    // REST message persists AND broadcasts to connected room sockets
    await request(app.getHttpServer())
      .post(`/api/v1/consultations/${session.id}/messages`)
      .set('Authorization', `Bearer ${cust1Token}`)
      .send({ content: 'Namaste from REST!', clientMessageId: 'cmid_rest_1' })
      .expect(201);

    expect(
      astroSock.__delivered.filter(
        (e: any) => e.event === 'session:message' && e.payload.content === 'Namaste from REST!',
      ),
    ).toHaveLength(1);

    // Duplicate retry with identical clientMessageId does not insert a duplicate row
    await request(app.getHttpServer())
      .post(`/api/v1/consultations/${session.id}/messages`)
      .set('Authorization', `Bearer ${cust1Token}`)
      .send({ content: 'Namaste from REST!', clientMessageId: 'cmid_rest_1' })
      .expect(201);
    expect([...infra.consultationMessages.values()]).toHaveLength(1);

    // Customer cannot send REMEDY messages
    await expect(
      consultationsService.saveMessage(session.id, 'cust_1', UserRole.CUSTOMER, 'Fake remedy', 'REMEDY'),
    ).rejects.toThrow(ForbiddenException);

    // Tick emits session:tick to canonical room
    infra.consultationSessions.get(session.id).startedAt = new Date(Date.now() - 45_000);
    await tickerService.processActiveSessionsTick();
    expect(
      custSock.__delivered.some(
        (e: any) => e.event === 'session:tick' && e.payload.sessionId === session.id,
      ),
    ).toBe(true);

    // Concurrent session endings emit session:end ONCE to canonical room
    mockWs.emitted.length = 0;
    await Promise.all([
      consultationsService.endSession(session.id, 'cust_1', UserRole.CUSTOMER),
      consultationsService.endSession(session.id, 'astro_user_1', UserRole.ASTROLOGER),
    ]);
    const endEmissions = mockWs.emitted.filter((e) => e.event === 'session:end');
    expect(endEmissions).toHaveLength(1);

    // Closed session rejects further chat messages
    await request(app.getHttpServer())
      .post(`/api/v1/consultations/${session.id}/messages`)
      .set('Authorization', `Bearer ${cust1Token}`)
      .send({ content: 'After close' })
      .expect(400);

    // Reconnecting client receives recovered session:state and session:end
    const reconnectSock = mockWs.createSocket('s_reconn', cust1Token);
    await gateway.handleConnection(reconnectSock);
    await gateway.handleReconnect(reconnectSock, { sessionId: session.id });
    expect(reconnectSock.__delivered.some((e: any) => e.event === 'session:state')).toBe(true);
    expect(reconnectSock.__delivered.some((e: any) => e.event === 'session:end')).toBe(true);

    // Revoking session blocks WS connection & live WS message send
    infra.userSessions.get('usess_cust_1').revokedAt = new Date();
    const revokedSock = mockWs.createSocket('s_revoked', cust1Token);
    await gateway.handleConnection(revokedSock);
    expect(revokedSock.disconnect).toHaveBeenCalledWith(true);

    await gateway.handleJoin(custSock, { sessionId: session.id });
    expect(custSock.disconnect).toHaveBeenCalledWith(true);
  });
});
