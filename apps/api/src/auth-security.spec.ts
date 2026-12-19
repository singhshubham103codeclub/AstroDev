import 'reflect-metadata';
import { INestApplication, VersioningType } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { UserRole } from '@astrodev/types';
import * as bcrypt from 'bcryptjs';
import cookieParser from 'cookie-parser';
import * as crypto from 'crypto';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppModule } from './app.module';
import { GlobalExceptionFilter } from './common/filters/http-exception.filter';
import { ResponseEnvelopeInterceptor } from './common/interceptors/response.interceptor';
import { getJwtAccessSecret, validateEnv } from './config/env';
import { PrismaService } from './database/prisma.service';
import { RedisService } from './database/redis.service';
import { AuthService } from './modules/auth/auth.service';
import { AuthSessionValidatorService } from './modules/auth/session-security.service';
import { ConsultationsGateway } from './websocket/consultations.gateway';

interface SimUser {
  id: string;
  roleId: string;
  fullName: string;
  email: string | null;
  phone: string | null;
  passwordHash: string | null;
  isActive: boolean;
  isEmailVerified: boolean;
  isPhoneVerified: boolean;
  isFirstChatFreeUsed: boolean;
  preferredLanguage: string;
  deletedAt: Date | null;
}

interface SimSession {
  id: string;
  userId: string;
  familyId: string;
  parentSessionId: string | null;
  replacedBySessionId: string | null;
  refreshTokenHash: string;
  userAgent: string | null;
  ipAddress: string | null;
  expiresAt: Date;
  rotatedAt: Date | null;
  revokedAt: Date | null;
  revokedReason: string | null;
  reuseAttempts: number;
  createdAt: Date;
}

interface SimOtp {
  id: string;
  userId?: string;
  identifier: string;
  channel: string;
  codeHash: string;
  attempts: number;
  maxAttempts: number;
  expiresAt: Date;
  consumedAt: Date | null;
  createdAt: Date;
}

function createSharedSimulatedInfra() {
  const roles = new Map<string, { id: string; code: string; name: string }>([
    ['CUSTOMER', { id: 'role_cust', code: 'CUSTOMER', name: 'Customer' }],
    ['ASTROLOGER', { id: 'role_ast', code: 'ASTROLOGER', name: 'Astrologer' }],
    ['ADMIN', { id: 'role_admin', code: 'ADMIN', name: 'Administrator' }],
  ]);

  const users = new Map<string, SimUser>();
  const wallets = new Map<string, { id: string; userId: string; balancePaise: number; lockedPaise: number; currency: string }>();
  const sessions = new Map<string, SimSession>();
  const otps = new Map<string, SimOtp>();
  const kvStore = new Map<string, { value: string; expiresAtMs: number }>();

  let seq = 0;
  const nextId = (prefix: string) => `${prefix}_${++seq}_${crypto.randomUUID().slice(0, 8)}`;
  let txMutex = Promise.resolve();
  let redisOnline = true;

  const findRoleById = (roleId: string) =>
    [...roles.values()].find((r) => r.id === roleId) ?? { id: roleId, code: 'CUSTOMER', name: 'Customer' };

  const attachUserRelations = (u: SimUser | null | undefined) =>
    u
      ? {
          ...u,
          role: findRoleById(u.roleId),
          wallet: wallets.get(u.id) ?? { id: `wal_${u.id}`, userId: u.id, balancePaise: 5000, lockedPaise: 0, currency: 'INR' },
        }
      : null;

  const buildPrismaClient = () => {
    const client: any = {
      $executeRaw: vi.fn().mockResolvedValue(1),
      checkHealth: vi.fn().mockResolvedValue({ status: 'up', latencyMs: 1 }),
      role: {
        upsert: async ({ where }: any) => roles.get(where.code) ?? roles.get('CUSTOMER'),
        findUnique: async ({ where }: any) => roles.get(where.code) ?? null,
      },
      user: {
        count: async () => users.size,
        findUnique: async ({ where }: any) => attachUserRelations(users.get(where.id)),
        findFirst: async ({ where }: any) => {
          for (const u of users.values()) {
            if (where.deletedAt === null && u.deletedAt !== null) continue;
            if (where.isActive !== undefined && u.isActive !== where.isActive) continue;
            const matchesOr = where.OR?.some(
              (cond: any) =>
                (cond.email && cond.email === u.email) || (cond.phone && cond.phone === u.phone),
            );
            if (!where.OR || matchesOr) {
              return attachUserRelations(u);
            }
          }
          return null;
        },
        create: async ({ data }: any) => {
          const id = data.id ?? nextId('usr');
          const user: SimUser = {
            id,
            roleId: data.roleId,
            fullName: data.fullName,
            email: data.email ?? null,
            phone: data.phone ?? null,
            passwordHash: data.passwordHash ?? null,
            isActive: data.isActive ?? true,
            isEmailVerified: data.isEmailVerified ?? false,
            isPhoneVerified: data.isPhoneVerified ?? false,
            isFirstChatFreeUsed: false,
            preferredLanguage: 'en',
            deletedAt: null,
          };
          users.set(id, user);
          if (data.wallet?.create) {
            wallets.set(id, {
              id: nextId('wal'),
              userId: id,
              balancePaise: data.wallet.create.balancePaise ?? 0,
              lockedPaise: 0,
              currency: 'INR',
            });
          }
          return attachUserRelations(user);
        },
        update: async ({ where, data }: any) => {
          const u = users.get(where.id);
          if (!u) throw new Error('User not found');
          Object.assign(u, data);
          return attachUserRelations(u);
        },
      },
      userSession: {
        create: async ({ data }: any) => {
          const rec: SimSession = {
            id: nextId('sess'),
            userId: data.userId,
            familyId: data.familyId ?? nextId('fam'),
            parentSessionId: data.parentSessionId ?? null,
            replacedBySessionId: null,
            refreshTokenHash: data.refreshTokenHash,
            userAgent: data.userAgent ?? null,
            ipAddress: data.ipAddress ?? null,
            expiresAt: data.expiresAt,
            rotatedAt: null,
            revokedAt: null,
            revokedReason: null,
            reuseAttempts: 0,
            createdAt: new Date(),
          };
          sessions.set(rec.id, rec);
          return { ...rec };
        },
        findUnique: async ({ where, include }: any) => {
          const found = where.id
            ? (sessions.get(where.id) ?? null)
            : where.refreshTokenHash
              ? ([...sessions.values()].find((s) => s.refreshTokenHash === where.refreshTokenHash) ??
                null)
              : null;
          if (!found) return null;
          return {
            ...found,
            ...(include?.user || true ? { user: attachUserRelations(users.get(found.userId)) } : {}),
          };
        },
        findMany: async ({ where }: any) => {
          return [...sessions.values()]
            .filter((s) => {
              if (where?.familyId && s.familyId !== where.familyId) return false;
              if (where?.revokedAt === null && s.revokedAt !== null) return false;
              return true;
            })
            .map((s) => ({ ...s }));
        },
        update: async ({ where, data }: any) => {
          const s = sessions.get(where.id);
          if (!s) throw new Error('Session not found');
          Object.assign(s, data);
          return { ...s };
        },
        updateMany: async ({ where, data }: any) => {
          let count = 0;
          for (const s of sessions.values()) {
            const matchId = where.id ? s.id === where.id : true;
            const matchHash = where.refreshTokenHash
              ? s.refreshTokenHash === where.refreshTokenHash
              : true;
            const matchFamily = where.familyId ? s.familyId === where.familyId : true;
            const matchRevoked = where.revokedAt === null ? s.revokedAt === null : true;
            const matchReuse =
              where.reuseAttempts !== undefined ? s.reuseAttempts === where.reuseAttempts : true;
            if (matchId && matchHash && matchFamily && matchRevoked && matchReuse) {
              if (data.reuseAttempts?.increment) {
                s.reuseAttempts += data.reuseAttempts.increment;
              } else {
                Object.assign(s, data);
              }
              count += 1;
            }
          }
          return { count };
        },
      },
      otpVerification: {
        findFirst: async ({ where }: any) => {
          return (
            [...otps.values()]
              .filter(
                (o) =>
                  o.identifier === where.identifier &&
                  (where.consumedAt === null ? o.consumedAt === null : true),
              )
              .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0] ?? null
          );
        },
        create: async ({ data }: any) => {
          const rec: SimOtp = {
            id: nextId('otp'),
            userId: data.userId,
            identifier: data.identifier,
            channel: data.channel,
            codeHash: data.codeHash,
            attempts: 0,
            maxAttempts: data.maxAttempts ?? 5,
            expiresAt: data.expiresAt,
            consumedAt: null,
            createdAt: new Date(),
          };
          otps.set(rec.id, rec);
          return { ...rec };
        },
        update: async ({ where, data }: any) => {
          const o = otps.get(where.id);
          if (!o) throw new Error('OTP not found');
          Object.assign(o, data);
          return { ...o };
        },
        updateMany: async ({ where, data }: any) => {
          let count = 0;
          for (const o of otps.values()) {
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
              count += 1;
            }
          }
          return { count };
        },
      },
      wallet: {
        upsert: async ({ where }: any) =>
          wallets.get(where.userId) ?? {
            id: nextId('wal'),
            userId: where.userId,
            balancePaise: 5000,
            lockedPaise: 0,
            currency: 'INR',
          },
      },
      walletTransaction: { findMany: async () => [] },
      booking: { count: async () => 0 },
      payment: { aggregate: async () => ({ _sum: { amountPaise: 0 }, _count: { id: 0 } }) },
      refund: { aggregate: async () => ({ _sum: { amountPaise: 0 }, _count: { id: 0 } }) },
      adminAuditLog: { findMany: async () => [] },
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
    };
    return client;
  };

  const buildRedisService = () => ({
    isAvailable: () => redisOnline,
    checkHealth: async () =>
      redisOnline ? { status: 'up' as const, latencyMs: 1 } : { status: 'down' as const, error: 'offline' },
    getString: async (key: string) => {
      if (!redisOnline) return null;
      const entry = kvStore.get(key);
      if (!entry) return null;
      if (entry.expiresAtMs <= Date.now()) {
        kvStore.delete(key);
        return null;
      }
      return entry.value;
    },
    setString: async (key: string, value: string, ttlSeconds: number) => {
      if (!redisOnline) return false;
      kvStore.set(key, { value, expiresAtMs: Date.now() + Math.max(1, ttlSeconds) * 1000 });
      return true;
    },
    del: async (...keys: string[]) => {
      if (!redisOnline) return;
      for (const key of keys) kvStore.delete(key);
    },
    getJson: async () => null,
    setJson: async () => undefined,
    evalScript: async (script: string, keys: string[], args: (string | number)[]) => {
      if (!redisOnline) return { ok: false as const, error: 'Simulated Redis outage' };
      const now = Date.now();
      const getValid = (key: string) => {
        const entry = kvStore.get(key);
        if (!entry || entry.expiresAtMs <= now) {
          kvStore.delete(key);
          return null;
        }
        return entry;
      };

      if (script.includes('auth:pwfail') || keys[0]?.startsWith('auth:pwfail:')) {
        const key = keys[0]!;
        const ttlSec = Number(args[0]);
        const cur = getValid(key);
        const next = (cur ? Number.parseInt(cur.value, 10) : 0) + 1;
        kvStore.set(key, {
          value: String(next),
          expiresAtMs: cur ? cur.expiresAtMs : now + ttlSec * 1000,
        });
        return { ok: true as const, result: next };
      }

      const [hitsKey, blockKey] = keys;
      const ttlMs = Number(args[0]);
      const limit = Number(args[1]);
      const blockMs = Number(args[2]);

      const blocked = getValid(blockKey!);
      if (blocked) {
        const curHits = getValid(hitsKey!);
        const curVal = curHits ? Number.parseInt(curHits.value, 10) : 0;
        const timeToExpire = curHits
          ? Math.ceil((curHits.expiresAtMs - now) / 1000)
          : Math.ceil(ttlMs / 1000);
        return {
          ok: true as const,
          result: [curVal + 1, timeToExpire, 1, Math.ceil((blocked.expiresAtMs - now) / 1000)],
        };
      }

      const curHits = getValid(hitsKey!);
      const nextHits = (curHits ? Number.parseInt(curHits.value, 10) : 0) + 1;
      const hitsExpiresAtMs = curHits ? curHits.expiresAtMs : now + ttlMs;
      kvStore.set(hitsKey!, { value: String(nextHits), expiresAtMs: hitsExpiresAtMs });
      const timeToExpire = Math.max(1, Math.ceil((hitsExpiresAtMs - now) / 1000));

      if (nextHits > limit) {
        if (blockMs > 0) {
          kvStore.set(blockKey!, { value: '1', expiresAtMs: now + blockMs });
          return {
            ok: true as const,
            result: [nextHits, timeToExpire, 1, Math.ceil(blockMs / 1000)],
          };
        }
        return { ok: true as const, result: [nextHits, timeToExpire, 1, timeToExpire] };
      }

      return { ok: true as const, result: [nextHits, timeToExpire, 0, 0] };
    },
  });

  async function seedUser(opts: {
    id?: string;
    email: string;
    phone?: string;
    password: string;
    role: UserRole;
    isActive?: boolean;
    deletedAt?: Date | null;
  }) {
    const roleObj = roles.get(opts.role)!;
    const id = opts.id ?? nextId('usr');
    const user: SimUser = {
      id,
      roleId: roleObj.id,
      fullName: `User ${opts.role}`,
      email: opts.email.toLowerCase(),
      phone: opts.phone ?? null,
      passwordHash: await bcrypt.hash(opts.password, 10),
      isActive: opts.isActive ?? true,
      isEmailVerified: true,
      isPhoneVerified: Boolean(opts.phone),
      isFirstChatFreeUsed: false,
      preferredLanguage: 'en',
      deletedAt: opts.deletedAt ?? null,
    };
    users.set(id, user);
    wallets.set(id, {
      id: nextId('wal'),
      userId: id,
      balancePaise: 5000,
      lockedPaise: 0,
      currency: 'INR',
    });
    return user;
  }

  return {
    roles,
    users,
    wallets,
    sessions,
    otps,
    kvStore,
    setRedisOnline: (online: boolean) => {
      redisOnline = online;
    },
    seedUser,
    buildPrismaClient,
    buildRedisService,
  };
}

async function bootAppWithInfra(infra: ReturnType<typeof createSharedSimulatedInfra>): Promise<INestApplication> {
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
  })
    .overrideProvider(PrismaService)
    .useValue(infra.buildPrismaClient())
    .overrideProvider(RedisService)
    .useValue(infra.buildRedisService())
    .compile();

  const app = moduleRef.createNestApplication({ rawBody: true });
  const expressApp = app.getHttpAdapter().getInstance();
  expressApp.set('trust proxy', false);
  app.use(cookieParser());
  app.setGlobalPrefix('api');
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
  app.useGlobalFilters(new GlobalExceptionFilter());
  app.useGlobalInterceptors(new ResponseEnvelopeInterceptor());
  await app.init();
  return app;
}

describe('Phase 2A.3 Production Auth & Security Foundation (Simulated DB/Redis Supertest Suite)', () => {
  const infra = createSharedSimulatedInfra();
  let appA: INestApplication;
  let appB: INestApplication;

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.SKIP_DB_CONNECT = 'true';
    process.env.SKIP_REDIS_CONNECT = 'true';
    process.env.CORS_ORIGINS = 'http://localhost:3000,http://localhost:3001';
    process.env.JWT_ACCESS_SECRET = 'test-access-secret-at-least-32-characters-long';
    process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-at-least-32-characters-long';
    process.env.OTP_HASH_SECRET = 'test-otp-hash-secret-at-least-32-characters-long';
    process.env.AUTH_REFRESH_REUSE_GRACE_MS = '5000';
    process.env.OTP_RESEND_COOLDOWN_SECONDS = '30';

    appA = await bootAppWithInfra(infra);
    appB = await bootAppWithInfra(infra);
  });

  beforeEach(() => {
    infra.sessions.clear();
    infra.otps.clear();
    infra.kvStore.clear();
    infra.users.clear();
    infra.wallets.clear();
    infra.setRedisOnline(true);
    process.env.AUTH_REFRESH_REUSE_GRACE_MS = '5000';
    process.env.OTP_RESEND_COOLDOWN_SECONDS = '30';
    process.env.RATE_LIMIT_FAIL_CLOSED = 'false';
  });

  afterAll(async () => {
    if (appA) await appA.close();
    if (appB) await appB.close();
  });

  it('enforces persisted session validity, blocks revoked/expired/disabled/deleted accounts and stale role claims even if Redis goes offline', async () => {
    const admin = await infra.seedUser({
      email: 'admin.sec@astrodev.in',
      password: 'Password123!',
      role: UserRole.ADMIN,
    });

    const loginRes = await request(appA.getHttpServer())
      .post('/api/v1/auth/login')
      .set('User-Agent', 'Mozilla/5.0 TestA')
      .send({ identifier: admin.email, password: 'Password123!' })
      .expect(200);

    const { accessToken } = loginRes.body.data;
    const jwtService = appA.get(JwtService);
    const decoded = jwtService.decode(accessToken) as { sub: string; sessionId: string; role: string };
    expect(decoded.sessionId).toBeTruthy();

    // Valid token + active session passes on second instance B
    await request(appB.getHttpServer())
      .get('/api/v1/admin/analytics')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);

    // 1) Missing token -> 401 AUTH_REQUIRED
    const missing = await request(appA.getHttpServer()).get('/api/v1/auth/me').expect(401);
    expect(missing.body.error.code).toBe('AUTH_REQUIRED');

    // 2) Invalid signature -> 401 INVALID_TOKEN
    const badSig = await request(appA.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', 'Bearer bad.jwt.sig')
      .expect(401);
    expect(badSig.body.error.code).toBe('INVALID_TOKEN');

    // 3) Token missing sessionId -> 401 INVALID_TOKEN
    const noSessJwt = await jwtService.signAsync(
      { sub: admin.id, role: UserRole.ADMIN },
      { secret: getJwtAccessSecret(), expiresIn: '5m' },
    );
    const noSess = await request(appA.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${noSessJwt}`)
      .expect(401);
    expect(noSess.body.error.code).toBe('INVALID_TOKEN');

    // 4) Expired access token -> 401 SESSION_EXPIRED
    const expiredJwt = await jwtService.signAsync(
      { sub: admin.id, role: UserRole.ADMIN, sessionId: decoded.sessionId },
      { secret: getJwtAccessSecret(), expiresIn: '-10s' },
    );
    const expiredRes = await request(appA.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${expiredJwt}`)
      .expect(401);
    expect(expiredRes.body.error.code).toBe('SESSION_EXPIRED');

    // 5) Changed user role in DB (downgrade ADMIN -> CUSTOMER while JWT still claims ADMIN!)
    infra.users.get(admin.id)!.roleId = infra.roles.get('CUSTOMER')!.id;
    const staleRoleRes = await request(appB.getHttpServer())
      .get('/api/v1/admin/analytics')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(403);
    expect(staleRoleRes.body.error.code).toBe('FORBIDDEN_ROLE');

    // Restore ADMIN role and suspend user (isActive = false), also disable Redis to prove fail-closed PG fallback!
    infra.users.get(admin.id)!.roleId = infra.roles.get('ADMIN')!.id;
    infra.users.get(admin.id)!.isActive = false;
    infra.setRedisOnline(false);

    const suspendedRes = await request(appA.getHttpServer())
      .get('/api/v1/admin/analytics')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(401);
    expect(suspendedRes.body.error.code).toBe('ACCOUNT_DISABLED');

    // 6) Soft-deleted user -> 401 ACCOUNT_DISABLED
    infra.users.get(admin.id)!.isActive = true;
    infra.users.get(admin.id)!.deletedAt = new Date();
    const deletedRes = await request(appA.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(401);
    expect(deletedRes.body.error.code).toBe('ACCOUNT_DISABLED');

    // 7) Revoked DB session -> 401 SESSION_REVOKED even while Redis is offline
    infra.users.get(admin.id)!.deletedAt = null;
    infra.sessions.get(decoded.sessionId)!.revokedAt = new Date();
    const revokedRes = await request(appB.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(401);
    expect(revokedRes.body.error.code).toBe('SESSION_REVOKED');
  });

  it('rejects WebSocket connections for revoked/expired sessions cleanly', async () => {
    const user = await infra.seedUser({
      email: 'ws@astrodev.in',
      password: 'Password123!',
      role: UserRole.CUSTOMER,
    });
    const loginRes = await request(appA.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ identifier: user.email, password: 'Password123!' })
      .expect(200);

    const token = loginRes.body.data.accessToken as string;
    const gateway = appA.get(ConsultationsGateway);

    const activeClient = {
      id: 'sock_1',
      handshake: { auth: { token }, headers: {} },
      data: {},
      disconnect: vi.fn(),
    } as any;
    await gateway.handleConnection(activeClient);
    expect(activeClient.disconnect).not.toHaveBeenCalled();
    expect(activeClient.data.user.sub).toBe(user.id);

    // Revoke session via logout on Instance B -> WS handshake on Instance A fails!
    await request(appB.getHttpServer())
      .post('/api/v1/auth/logout')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    const revokedClient = {
      id: 'sock_2',
      handshake: { auth: { token }, headers: {} },
      data: {},
      disconnect: vi.fn(),
    } as any;
    await gateway.handleConnection(revokedClient);
    expect(revokedClient.disconnect).toHaveBeenCalledWith(true);
  });

  it('rotates refresh tokens atomically, prevents duplicate active sessions on concurrency, tolerates single grace retry, and revokes token family on genuine reuse', async () => {
    const user = await infra.seedUser({
      email: 'refresh@astrodev.in',
      password: 'Password123!',
      role: UserRole.CUSTOMER,
    });

    const loginRes = await request(appA.getHttpServer())
      .post('/api/v1/auth/login')
      .set('User-Agent', 'BrowserClient/1.0')
      .send({ identifier: user.email, password: 'Password123!' })
      .expect(200);

    const rt1 = loginRes.body.data.refreshToken as string;
    const at1 = loginRes.body.data.accessToken as string;
    const decoded1 = appA.get(JwtService).decode(at1) as { sessionId: string };
    const rootSession = infra.sessions.get(decoded1.sessionId)!;
    // Raw refresh token is NEVER stored in DB
    expect(rootSession.refreshTokenHash).not.toBe(rt1);
    expect(rootSession.refreshTokenHash).toHaveLength(64);

    // Concurrent refresh race from same User-Agent within grace: ONLY ONE succeeds, ZERO duplicate active sessions!
    const [rA, rB] = await Promise.all([
      request(appA.getHttpServer())
        .post('/api/v1/auth/refresh')
        .set('User-Agent', 'BrowserClient/1.0')
        .send({ refreshToken: rt1 }),
      request(appA.getHttpServer())
        .post('/api/v1/auth/refresh')
        .set('User-Agent', 'BrowserClient/1.0')
        .send({ refreshToken: rt1 }),
    ]);

    const statuses = [rA.status, rB.status].sort();
    expect(statuses).toEqual([200, 401]);
    const winner = rA.status === 200 ? rA : rB;
    const loser = rA.status === 401 ? rA : rB;
    expect(loser.body.error.code).toBe('REFRESH_ALREADY_ROTATED');

    const rt2 = winner.body.data.refreshToken as string;
    const at2 = winner.body.data.accessToken as string;
    expect(rt2).not.toBe(rt1);

    const activeSessionsAfterRace = [...infra.sessions.values()].filter(
      (s) => s.familyId === rootSession.familyId && s.revokedAt === null,
    );
    expect(activeSessionsAfterRace).toHaveLength(1);
    expect(rootSession.replacedBySessionId).toBe(activeSessionsAfterRace[0]!.id);

    // Old access token from S1 is revoked across instances
    await request(appB.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${at1}`)
      .expect(401);

    // Legitimate child RT2 works cleanly because grace retry did NOT revoke S2
    await request(appB.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${at2}`)
      .expect(200);

    // Genuine reuse / theft: attacker replays RT1 from DIFFERENT User-Agent -> revokes ENTIRE family!
    const theftReplay = await request(appA.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('User-Agent', 'AttackerScript/9.9')
      .send({ refreshToken: rt1 })
      .expect(401);
    expect(theftReplay.body.error.code).toBe('SESSION_REVOKED');

    // Child RT2 AND access token AT2 are BOTH revoked across instances!
    const rt2AfterTheft = await request(appB.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('User-Agent', 'BrowserClient/1.0')
      .send({ refreshToken: rt2 })
      .expect(401);
    expect(rt2AfterTheft.body.error.code).toBe('SESSION_REVOKED');

    const at2AfterTheft = await request(appB.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${at2}`)
      .expect(401);
    expect(at2AfterTheft.body.error.code).toBe('SESSION_REVOKED');

    // Expired refresh token rejected with SESSION_EXPIRED
    const freshLogin = await request(appA.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ identifier: user.email, password: 'Password123!' })
      .expect(200);
    const rt3 = freshLogin.body.data.refreshToken as string;
    const dec3 = appA.get(JwtService).decode(freshLogin.body.data.accessToken) as { sessionId: string };
    infra.sessions.get(dec3.sessionId)!.expiresAt = new Date(Date.now() - 10_000);

    const expRefresh = await request(appA.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: rt3 })
      .expect(401);
    expect(expRefresh.body.error.code).toBe('SESSION_EXPIRED');
  });

  it('supports logout with valid or expired access tokens, clears cookies consistently, revokes sessions idempotently, and blocks cross-site CSRF', async () => {
    const user = await infra.seedUser({
      email: 'logout@astrodev.in',
      password: 'Password123!',
      role: UserRole.CUSTOMER,
    });

    const loginRes = await request(appA.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ identifier: user.email, password: 'Password123!' })
      .expect(200);

    const { accessToken, refreshToken } = loginRes.body.data;
    const cookiesHeader = (loginRes.headers['set-cookie'] as unknown as string[]).join('; ');
    const decoded = appA.get(JwtService).decode(accessToken) as { sessionId: string };

    // 1) Cross-site Origin CSRF attempt -> 403 CSRF_ORIGIN_FORBIDDEN
    await request(appA.getHttpServer())
      .post('/api/v1/auth/logout')
      .set('Origin', 'https://evil-attacker.example')
      .set('Cookie', cookiesHeader)
      .set('Content-Type', 'application/json')
      .expect(403);

    // 2) Cookie-only form-style POST without X-Requested-With / JSON Content-Type -> 403 CSRF_HEADER_REQUIRED
    await request(appA.getHttpServer())
      .post('/api/v1/auth/logout')
      .set('Cookie', cookiesHeader)
      .set('Content-Type', 'application/x-www-form-urlencoded')
      .send('foo=bar')
      .expect(403);

    // Session is STILL active because attacker CSRF attempts failed!
    expect(infra.sessions.get(decoded.sessionId)!.revokedAt).toBeNull();

    // 3) Logout with an EXPIRED access token succeeds (when allowed origin + JSON/CSRF header),
    // clears cookies with matching attributes, and revokes the persisted session!
    const expiredJwt = await appA.get(JwtService).signAsync(
      { sub: user.id, role: UserRole.CUSTOMER, sessionId: decoded.sessionId },
      { secret: getJwtAccessSecret(), expiresIn: '-5s' },
    );

    const logoutRes = await request(appA.getHttpServer())
      .post('/api/v1/auth/logout')
      .set('Origin', 'http://localhost:3000')
      .set('Authorization', `Bearer ${expiredJwt}`)
      .set('Content-Type', 'application/json')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({})
      .expect(200);

    expect(logoutRes.body.data).toEqual({ loggedOut: true });
    const clearedCookies = logoutRes.headers['set-cookie'] as unknown as string[];
    expect(clearedCookies.some((c) => c.includes('astrodev_access_token=;') && c.includes('Path=/') && c.includes('HttpOnly') && c.includes('SameSite=Lax'))).toBe(true);
    expect(clearedCookies.some((c) => c.includes('astrodev_refresh_token=;') && c.includes('Path=/') && c.includes('HttpOnly') && c.includes('SameSite=Lax'))).toBe(true);

    // Old unexpired access token AND refresh token are now blocked across BOTH instances!
    const afterLogoutMe = await request(appB.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(401);
    expect(afterLogoutMe.body.error.code).toBe('SESSION_REVOKED');

    await request(appB.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken })
      .expect(401);

    // Repeated logout is idempotent and does not leak token validity
    const repeatLogout = await request(appA.getHttpServer())
      .post('/api/v1/auth/logout')
      .send({ refreshToken })
      .expect(200);
    expect(repeatLogout.body.data).toEqual({ loggedOut: true });
  });

  it('enforces OTP cooldown, max attempts, shared cross-instance Redis rate limits, X-Forwarded-For safety, and password failure lockouts', async () => {
    // 1) Active OTP cooldown blocks rapid repeat OTP request on same identifier
    const otp1 = await request(appA.getHttpServer())
      .post('/api/v1/auth/otp/request')
      .send({ identifier: '+919876543210', channel: 'SMS' })
      .expect(201);
    expect(otp1.body.data.devOtpPreview).toMatch(/^\d{6}$/);

    const cooldownHit = await request(appA.getHttpServer())
      .post('/api/v1/auth/otp/request')
      .send({ identifier: '+919876543210', channel: 'SMS' })
      .expect(429);
    expect(cooldownHit.body.error.code).toBe('OTP_COOLDOWN');

    // 2) Rotating identifiers from same IP STILL hits strict HTTP route limit across appA + appB
    // (2 calls already recorded above for this IP: otp1 + cooldownHit -> 3 more succeed, 6th hits 429 TOO_MANY_REQUESTS!)
    for (let i = 1; i <= 3; i++) {
      await request(i % 2 === 0 ? appA.getHttpServer() : appB.getHttpServer())
        .post('/api/v1/auth/otp/request')
        .set('X-Forwarded-For', `198.51.100.${i}`) // Spoofed header ignored when TRUST_PROXY=false!
        .send({ identifier: `+91987654000${i}`, channel: 'SMS' })
        .expect(201);
    }

    const throttled = await request(appB.getHttpServer())
      .post('/api/v1/auth/otp/request')
      .set('X-Forwarded-For', '203.0.113.99')
      .send({ identifier: '+919876549999', channel: 'SMS' })
      .expect(429);
    expect(throttled.body.error.code).toBe('TOO_MANY_REQUESTS');
    expect(throttled.headers['retry-after']).toBeDefined();

    // 3) Password failure brute-force lockout across instances
    await infra.seedUser({
      email: 'victim@astrodev.in',
      password: 'CorrectPassword123!',
      role: UserRole.CUSTOMER,
    });
    for (let i = 0; i < 5; i++) {
      await request(i % 2 === 0 ? appA.getHttpServer() : appB.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ identifier: 'victim@astrodev.in', password: 'WrongPassword999!' })
        .expect(401);
    }
    const pwLocked = await request(appB.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ identifier: 'victim@astrodev.in', password: 'CorrectPassword123!' })
      .expect(429);
    expect(pwLocked.body.error.code).toBe('TOO_MANY_LOGIN_ATTEMPTS');
  });

  it('rejects insecure wildcard CORS_ORIGINS in production env validation and honors fail-closed throttler setting', async () => {
    expect(() =>
      validateEnv({
        NODE_ENV: 'production',
        JWT_ACCESS_SECRET: 'prod-access-secret-value-at-least-32-chars',
        JWT_REFRESH_SECRET: 'prod-refresh-secret-value-at-least-32-chars',
        OTP_HASH_SECRET: 'prod-otp-hash-secret-value-at-least-32-chars',
        CORS_ORIGINS: '*',
      }),
    ).toThrow(/wildcard/);

    process.env.SKIP_REDIS_CONNECT = 'false';
    process.env.RATE_LIMIT_FAIL_CLOSED = 'true';
    infra.setRedisOnline(false);

    const storageUnavailableRes = await request(appA.getHttpServer())
      .get('/api/v1/health')
      .expect(503);
    expect(storageUnavailableRes.body.error.code).toBe('RATE_LIMIT_BACKEND_UNAVAILABLE');

    process.env.SKIP_REDIS_CONNECT = 'true';
    process.env.RATE_LIMIT_FAIL_CLOSED = 'false';
  });

  it('validates AuthSessionValidatorService directly, enforces 2nd-replay family revocation, and never exposes devOtpPreview in production', async () => {
    const validator = appA.get(AuthSessionValidatorService);
    expect(validator).toBeDefined();

    // Test 2nd replay within grace window from same UA/IP triggers full family revocation
    const user = await infra.seedUser({
      email: 'grace2@astrodev.in',
      password: 'Password123!',
      role: UserRole.CUSTOMER,
    });
    const loginRes = await request(appA.getHttpServer())
      .post('/api/v1/auth/login')
      .set('User-Agent', 'GraceClient/1.0')
      .send({ identifier: user.email, password: 'Password123!' })
      .expect(200);
    const rt1 = loginRes.body.data.refreshToken as string;

    const rotRes = await request(appA.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('User-Agent', 'GraceClient/1.0')
      .send({ refreshToken: rt1 })
      .expect(200);
    const rt2 = rotRes.body.data.refreshToken as string;

    // 1st replay within grace rejects cleanly without nuking child RT2
    await request(appA.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('User-Agent', 'GraceClient/1.0')
      .send({ refreshToken: rt1 })
      .expect(401);
    // 2nd replay escalates to full family revocation!
    const secondReplay = await request(appA.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('User-Agent', 'GraceClient/1.0')
      .send({ refreshToken: rt1 })
      .expect(401);
    expect(secondReplay.body.error.code).toBe('SESSION_REVOKED');
    await request(appA.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('User-Agent', 'GraceClient/1.0')
      .send({ refreshToken: rt2 })
      .expect(401);

    // Production OTP check: no devOtpPreview returned even with real-mode provider configured
    const prevEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    process.env.JWT_ACCESS_SECRET = 'prod-access-secret-value-at-least-32-chars';
    process.env.JWT_REFRESH_SECRET = 'prod-refresh-secret-value-at-least-32-chars';
    process.env.OTP_HASH_SECRET = 'prod-otp-hash-secret-value-at-least-32-chars';
    try {
      const authServiceProd = new AuthService(
        infra.buildPrismaClient(),
        appA.get(JwtService),
        {
          providerName: 'msg91',
          getMode: () => 'real',
          sendOtp: vi.fn().mockResolvedValue({
            accepted: true,
            mode: 'real',
            providerMessageId: 'msg91_prod_1',
          }),
        },
        {
          providerName: 'resend',
          getMode: () => 'real',
          sendEmail: vi.fn().mockResolvedValue({
            accepted: true,
            mode: 'real',
            providerMessageId: 'resend_prod_1',
          }),
        },
        validator,
      );
      const prodOtp = await authServiceProd.requestOtp({
        identifier: 'prod.otp@astrodev.in',
        channel: 'EMAIL',
      });
      expect(prodOtp.sent).toBe(true);
      expect((prodOtp as { devOtpPreview?: string }).devOtpPreview).toBeUndefined();
    } finally {
      process.env.NODE_ENV = prevEnv;
      process.env.JWT_ACCESS_SECRET = 'test-access-secret-at-least-32-characters-long';
      process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-at-least-32-characters-long';
      process.env.OTP_HASH_SECRET = 'test-otp-hash-secret-at-least-32-characters-long';
    }
  });
});
