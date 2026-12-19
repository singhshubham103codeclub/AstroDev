import 'reflect-metadata';
import { INestApplication, VersioningType } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { PrismaClient, UserRole } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import cookieParser from 'cookie-parser';
import { randomUUID } from 'crypto';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { io } from 'socket.io-client';
import { ConsultationsGateway } from './websocket/consultations.gateway';
import { CustomerGovernanceService } from './modules/admin/customer-governance.service';
import { AppModule } from './app.module';
import { GlobalExceptionFilter } from './common/filters/http-exception.filter';
import { ResponseEnvelopeInterceptor } from './common/interceptors/response.interceptor';
import { getJwtAccessSecret } from './config/env';
import { RedisService } from './database/redis.service';

async function bootLiveApp(): Promise<INestApplication> {
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();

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

describe('Phase 2A.3 Live PostgreSQL + Redis Auth Security Integration Suite', () => {
  const prisma = new PrismaClient();
  const runTag = `authpg_${Date.now()}_${randomUUID().slice(0, 8)}`;
  const createdUserIds: string[] = [];
  const createdIdentifiers: string[] = [];

  let appA: INestApplication;
  let appB: INestApplication;
  let customerRoleId = '';
  let adminRoleId = '';

  beforeAll(async () => {
    if (process.env.SKIP_DB_CONNECT === 'true' || !process.env.DATABASE_URL) {
      throw new Error(
        'Real PostgreSQL integration tests require SKIP_DB_CONNECT !== "true" and DATABASE_URL.',
      );
    }
    if (process.env.SKIP_REDIS_CONNECT === 'true') {
      throw new Error(
        'Real Redis integration tests require SKIP_REDIS_CONNECT !== "true" and reachable REDIS_URL.',
      );
    }

    await prisma.$queryRaw`SELECT 1`;
    const customerRole = await prisma.role.findUniqueOrThrow({ where: { code: UserRole.CUSTOMER } });
    const adminRole = await prisma.role.findUniqueOrThrow({ where: { code: UserRole.ADMIN } });
    customerRoleId = customerRole.id;
    adminRoleId = adminRole.id;

    appA = await bootLiveApp();
    appB = await bootLiveApp();

    const healthA = await appA.get(RedisService).checkHealth();
    const healthB = await appB.get(RedisService).checkHealth();
    if (healthA.status !== 'up' || healthB.status !== 'up') {
      throw new Error(`Redis health check failed: A=${healthA.error}, B=${healthB.error}`);
    }
  });

  beforeEach(async () => {
    const client = appA.get(RedisService).getClient();
    if (client) {
      const keys = await client.keys('rl:*');
      const pwKeys = await client.keys('auth:pwfail:*');
      const delKeys = [...keys, ...pwKeys];
      if (delKeys.length > 0) {
        await client.del(...delKeys);
      }
    }
  });

  afterAll(async () => {
    if (createdIdentifiers.length > 0) {
      await prisma.otpVerification
        .deleteMany({ where: { identifier: { in: createdIdentifiers } } })
        .catch(() => undefined);
    }
    if (createdUserIds.length > 0) {
      await prisma.adminAuditLog.deleteMany({where:{ actorId:{in:createdUserIds} }});
      await prisma.userSession
        .deleteMany({ where: { userId: { in: createdUserIds } } })
        .catch(() => undefined);
      await prisma.wallet
        .deleteMany({ where: { userId: { in: createdUserIds } } })
        .catch(() => undefined);
      await prisma.user
        .deleteMany({ where: { id: { in: createdUserIds } } })
        .catch(() => undefined);
    }

    const client = appA?.get(RedisService).getClient();
    if (client) {
      const keys = await client.keys('rl:*');
      const revKeys = await client.keys('auth:revoked:session:*');
      const pwKeys = await client.keys('auth:pwfail:*');
      const all = [...keys, ...revKeys, ...pwKeys];
      if (all.length > 0) {
        await client.del(...all).catch(() => undefined);
      }
    }

    if (appA) await appA.close();
    if (appB) await appB.close();
    await prisma.$disconnect();
  });

  async function createTestUser(role: UserRole) {
    const password = 'SecPassword#2026';
    const email = `${runTag}_${randomUUID().slice(0, 6)}@test.astrodev.in`.toLowerCase();
    const user = await prisma.user.create({
      data: {
        roleId: role === UserRole.ADMIN ? adminRoleId : customerRoleId,
        fullName: `${runTag} ${role}`,
        email,
        passwordHash: await bcrypt.hash(password, 10),
        isEmailVerified: true,
        wallet: { create: { balancePaise: 5000, lockedPaise: 0 } },
      },
    });
    createdUserIds.push(user.id);
    return { user, email, password };
  }

  const login = (account: { email: string; password: string }) =>
    request(appA.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ identifier: account.email, password: account.password });
  const me = (accessToken: string) =>
    request(appB.getHttpServer()).get('/api/v1/auth/me').auth(accessToken, { type: 'bearer' });
  const refresh = (refreshToken: string) =>
    request(appB.getHttpServer()).post('/api/v1/auth/refresh').send({ refreshToken });
  const change = (id: string, token: string, isActive: boolean, reason?: string) =>
    request(appA.getHttpServer())
      .patch(`/api/v1/admin/customers/${id}/status`)
      .auth(token, { type: 'bearer' })
      .send({ isActive, reason });

  it('suspends all devices, evicts remote sockets, audits once and requires a new login', async () => {
    const admin = await createTestUser(UserRole.ADMIN);
    const account = await createTestUser(UserRole.CUSTOMER);
    const { id } = account.user;
    const token = (await login(admin).expect(200)).body.data.accessToken;
    const devices = [
      (await login(account).expect(200)).body.data,
      (await login(account).expect(200)).body.data,
    ];
    const key = `auth:revoked:user:${id}`;
    const client = appB.get(RedisService).getClient()!;
    await appB.listen(0, '127.0.0.1');
    const url = (await appB.getUrl()) + '/consultations';
    const connect = () =>
      io(url, {
        transports: ['websocket'],
        auth: { token: devices[0].accessToken },
        reconnection: false,
        forceNew: true,
      });
    const socket = connect();
    const errors: string[] = [];
    socket.on('session:error', ({ code }) => errors.push(code));
    try {
      await vi.waitFor(
        () => {
          const peers = appB.get(ConsultationsGateway).server.sockets.values();
          expect([...peers].some((peer) => peer.data.user?.sub === id)).toBe(true);
        },
        { timeout: 3000 },
      );
      const results = await Promise.all([
        change(id, token, false, '  Policy review  '),
        change(id, token, false, 'Policy review'),
      ]);
      for (const { status, body } of results) {
        expect(status).toBe(200);
        expect(body.data).toMatchObject({ id, isActive: false, role: { code: 'CUSTOMER' } });
        for (const field of [
          'passwordHash',
          'sessions',
          'roleId',
          'role.permissions',
          'wallet.userId',
        ])
          expect(body.data).not.toHaveProperty(field);
      }
      await vi.waitFor(() => expect(socket.connected).toBe(false), { timeout: 3000 });
      expect(errors).toContain('ACCOUNT_DISABLED');
      const attempt = connect();
      try {
        const rejected = vi.fn();
        attempt.on('session:error', rejected);
        await vi.waitFor(() =>
          expect(rejected).toHaveBeenCalledWith(
            expect.objectContaining({ code: 'ACCOUNT_DISABLED' }),
          ),
        );
        expect(attempt.connected).toBe(false);
      } finally {
        attempt.disconnect();
      }

      expect(await client.get(key)).toBe('1');
      const ttl = await client.ttl(key);
      expect(ttl).toBeGreaterThan(870);
      expect(ttl).toBeLessThanOrEqual(900);
      const sessions = await prisma.userSession.findMany({ where: { userId: id } });
      expect(sessions).toHaveLength(2);
      for (const session of sessions) {
        expect(session.revokedAt).toBeInstanceOf(Date);
        expect(session.revokedReason).toBe('ACCOUNT_DISABLED');
        expect(await client.get(`auth:revoked:session:${session.id}`)).toBe('1');
      }
      for (const device of devices) {
        expect((await me(device.accessToken).expect(401)).body.error.code).toBe('ACCOUNT_DISABLED');
        expect((await refresh(device.refreshToken).expect(401)).body.error.code).toBe(
          'ACCOUNT_DISABLED',
        );
      }
      expect((await login(account).expect(401)).body.error.code).toBe('ACCOUNT_DISABLED');
      createdIdentifiers.push(account.email);
      const otp = await request(appB.getHttpServer())
        .post('/api/v1/auth/otp/request')
        .send({ identifier: account.email, channel: 'EMAIL' })
        .expect(201);
      const verification = await request(appB.getHttpServer())
        .post('/api/v1/auth/otp/verify')
        .send({ identifier: account.email, code: otp.body.data.devOtpPreview })
        .expect(401);
      expect(verification.body.error.code).toBe('ACCOUNT_DISABLED');
      await change(id, token, true).expect(200);
      await change(id, token, true).expect(200);
      expect(await client.get(key)).toBeNull();
      for (const device of devices) {
        expect((await me(device.accessToken).expect(401)).body.error.code).toBe('SESSION_REVOKED');
        expect((await refresh(device.refreshToken).expect(401)).body.error.code).toBe(
          'SESSION_REVOKED',
        );
      }
      // A delayed suspension cache write cannot disable a newly authenticated session.
      await client.set(key, '1', 'EX', 900);
      const fresh = (await login(account).expect(200)).body.data;
      await me(fresh.accessToken).expect(200);
      await refresh(fresh.refreshToken).expect(200);
      const logs = await prisma.adminAuditLog.findMany({
        where: { entityId: id },
        orderBy: { createdAt: 'asc' },
      });
      expect(logs).toHaveLength(2);
      expect(logs[0]).toMatchObject({
        actorId: admin.user.id,
        entityId: id,
        entityType: 'USER',
        action: 'CUSTOMER_SUSPENDED',
        beforeJson: { isActive: true },
        afterJson: { isActive: false, reason: 'Policy review' },
        ipAddress: expect.any(String),
        createdAt: sessions[0]!.revokedAt,
      });
      expect(logs[1]).toMatchObject({
        actorId: admin.user.id,
        action: 'CUSTOMER_ACTIVATED',
        beforeJson: { isActive: false },
        afterJson: { isActive: true, reason: null },
        createdAt: expect.any(Date),
      });
    } finally {
      socket.disconnect();
      await client.del(key);
    }
  }, 15000);

  it('does not revive sessions left behind by a legacy account deactivation', async () => {
    const admin = await createTestUser(UserRole.ADMIN);
    const account = await createTestUser(UserRole.CUSTOMER);
    const { id } = account.user;
    const token = (await login(admin).expect(200)).body.data.accessToken;
    const device = (await login(account).expect(200)).body.data;
    await prisma.user.update({ where: { id }, data: { isActive: false } });
    await change(id, token, true).expect(200);
    await me(device.accessToken).expect(401);
    await refresh(device.refreshToken).expect(401);
    const fresh = (await login(account).expect(200)).body.data;
    await change(id, token, true).expect(200);
    await me(fresh.accessToken).expect(200);
  });

  it('rolls back the status and sessions when the audit insert fails', async () => {
    const account = await createTestUser(UserRole.CUSTOMER);
    const { id } = account.user;
    const device = (await login(account).expect(200)).body.data;
    // Missing actor violates the audit foreign key at the end of the real transaction.
    await expect(
      appA.get(CustomerGovernanceService).updateStatus(randomUUID(), id, { isActive: false }, null),
    ).rejects.toMatchObject({ code: 'P2003' });
    expect((await prisma.user.findUniqueOrThrow({ where: { id } })).isActive).toBe(true);
    expect(await prisma.adminAuditLog.count({ where: { entityId: id } })).toBe(0);
    expect(await appA.get(RedisService).getString(`auth:revoked:user:${id}`)).toBeNull();
    await me(device.accessToken).expect(200);
    await refresh(device.refreshToken).expect(200);
  });

  it('fails closed on cache outage and serializes suspension with refresh on another instance', async () => {
    const admin = await createTestUser(UserRole.ADMIN);
    const account = await createTestUser(UserRole.CUSTOMER);
    const { id } = account.user;
    const token = (await login(admin).expect(200)).body.data.accessToken;
    const device = (await login(account).expect(200)).body.data;
    const redis = appA.get(RedisService);
    const writes = vi.spyOn(redis, 'setString').mockRejectedValue(new Error('cache offline'));
    const reads = vi
      .spyOn(appB.get(RedisService), 'getString')
      .mockRejectedValue(new Error('cache offline'));
    try {
      const [rotation] = await Promise.all([
        refresh(device.refreshToken),
        change(id, token, false).expect(200),
      ]);
      expect([200, 401]).toContain(rotation.status);
      if (rotation.status === 401) expect(rotation.body.error.code).toBe('ACCOUNT_DISABLED');
      expect(await prisma.userSession.count({ where: { userId: id, revokedAt: null } })).toBe(0);
      const credentials = rotation.status === 200 ? rotation.body.data : device;
      expect((await me(credentials.accessToken).expect(401)).body.error.code).toBe(
        'ACCOUNT_DISABLED',
      );
      expect((await refresh(credentials.refreshToken).expect(401)).body.error.code).toBe(
        'ACCOUNT_DISABLED',
      );
      await change(id, token, true).expect(200);
      await me(credentials.accessToken).expect(401);
      await refresh(credentials.refreshToken).expect(401);
      await me(device.accessToken).expect(401);
    } finally {
      writes.mockRestore();
      reads.mockRestore();
    }
  });

  it('has applied additive user_sessions lineage columns and family index in PostgreSQL', async () => {
    const cols = await prisma.$queryRaw<Array<{ column_name: string }>>`
      SELECT column_name
      FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'user_sessions'
    `;
    const colNames = cols.map((c) => c.column_name);
    for (const expectedCol of [
      'family_id',
      'parent_session_id',
      'replaced_by_session_id',
      'rotated_at',
      'revoked_reason',
      'reuse_attempts',
    ]) {
      expect(colNames).toContain(expectedCol);
    }

    const indexes = await prisma.$queryRaw<Array<{ indexname: string }>>`
      SELECT indexname
      FROM pg_indexes
      WHERE schemaname = 'public' AND tablename = 'user_sessions'
    `;
    expect(indexes.map((i) => i.indexname)).toContain('user_sessions_family_id_revoked_at_idx');
  });

  it('enforces concurrent PostgreSQL refresh locking without duplicate sessions and revokes full token family in PG + Redis on reuse', async () => {
    const { email, password } = await createTestUser(UserRole.CUSTOMER);

    const loginRes = await request(appA.getHttpServer())
      .post('/api/v1/auth/login')
      .set('User-Agent', 'LivePgClient/1.0')
      .send({ identifier: email, password })
      .expect(200);

    const rt1 = loginRes.body.data.refreshToken as string;
    const at1 = loginRes.body.data.accessToken as string;
    const dec1 = appA.get(JwtService).decode(at1) as { sessionId: string };
    const rootSession = await prisma.userSession.findUniqueOrThrow({ where: { id: dec1.sessionId } });

    // Real concurrent PostgreSQL race across appA & appB
    const results = await Promise.all([
      request(appA.getHttpServer())
        .post('/api/v1/auth/refresh')
        .set('User-Agent', 'LivePgClient/1.0')
        .send({ refreshToken: rt1 }),
      request(appB.getHttpServer())
        .post('/api/v1/auth/refresh')
        .set('User-Agent', 'LivePgClient/1.0')
        .send({ refreshToken: rt1 }),
      request(appA.getHttpServer())
        .post('/api/v1/auth/refresh')
        .set('User-Agent', 'LivePgClient/1.0')
        .send({ refreshToken: rt1 }),
    ]);

    const winners = results.filter((r) => r.status === 200);
    const losers = results.filter((r) => r.status === 401);
    expect(winners).toHaveLength(1);
    expect(losers).toHaveLength(2);

    const activeInFamily = await prisma.userSession.findMany({
      where: { familyId: rootSession.familyId, revokedAt: null },
    });
    expect(activeInFamily).toHaveLength(1);

    const rt2 = winners[0]!.body.data.refreshToken as string;
    const at2 = winners[0]!.body.data.accessToken as string;
    expect(rt2).not.toBe(rt1);

    // Winner access token still works across appB
    await request(appB.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${at2}`)
      .expect(200);

    // Genuine reuse from different User-Agent triggers full family revocation in PG & Redis
    const theftRes = await request(appB.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('User-Agent', 'StolenReplay/2.0')
      .send({ refreshToken: rt1 })
      .expect(401);
    expect(theftRes.body.error.code).toBe('SESSION_REVOKED');

    const familyAfterTheft = await prisma.userSession.findMany({
      where: { familyId: rootSession.familyId },
    });
    expect(familyAfterTheft.every((s) => s.revokedAt !== null)).toBe(true);
    expect(familyAfterTheft.some((s) => s.revokedReason === 'REUSE_DETECTED')).toBe(true);

    // Both AT2 and RT2 rejected on appA & appB
    await request(appA.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${at2}`)
      .expect(401);
    await request(appA.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: rt2 })
      .expect(401);
  });

  it('propagates logout revocation (including expired access tokens) and live role/account state across instances', async () => {
    const { user, email, password } = await createTestUser(UserRole.ADMIN);

    const loginRes = await request(appA.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ identifier: email, password })
      .expect(200);
    const { accessToken, refreshToken } = loginRes.body.data as {
      accessToken: string;
      refreshToken: string;
    };
    const dec = appA.get(JwtService).decode(accessToken) as { sessionId: string };

    // Live role downgrade takes effect immediately despite valid ADMIN claim inside JWT
    await prisma.user.update({ where: { id: user.id }, data: { roleId: customerRoleId } });
    const downgraded = await request(appB.getHttpServer())
      .get('/api/v1/admin/analytics')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(403);
    expect(downgraded.body.error.code).toBe('FORBIDDEN_ROLE');

    // Suspension takes effect immediately
    await prisma.user.update({ where: { id: user.id }, data: { roleId: adminRoleId, isActive: false } });
    const suspended = await request(appB.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(401);
    expect(suspended.body.error.code).toBe('ACCOUNT_DISABLED');

    await prisma.user.update({ where: { id: user.id }, data: { isActive: true } });

    // Logout using expired access JWT still revokes persisted session in PG + Redis
    const expiredJwt = await appA.get(JwtService).signAsync(
      { sub: user.id, role: UserRole.ADMIN, sessionId: dec.sessionId },
      { secret: getJwtAccessSecret(), expiresIn: '-5s' },
    );
    await request(appA.getHttpServer())
      .post('/api/v1/auth/logout')
      .set('Origin', 'http://localhost:3001')
      .set('Authorization', `Bearer ${expiredJwt}`)
      .set('Content-Type', 'application/json')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({})
      .expect(200);

    // Instance B rejects original AT immediately via Redis
    const redisRevoked = await request(appB.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(401);
    expect(redisRevoked.body.error.code).toBe('SESSION_REVOKED');

    // Clear Redis revocation key to confirm PostgreSQL remains durable source of truth (never fail-open)
    await appB.get(RedisService).del(`auth:revoked:session:${dec.sessionId}`);
    const pgRevoked = await request(appB.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(401);
    expect(pgRevoked.body.error.code).toBe('SESSION_REVOKED');

    await request(appB.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken })
      .expect(401);
  });

  it('enforces real shared Redis-backed throttling across appA and appB', async () => {
    for (let i = 1; i <= 5; i++) {
      const phone = `+9199000010${String(i).padStart(2, '0')}`;
      createdIdentifiers.push(phone);
      const targetApp = i % 2 === 1 ? appA : appB;
      await request(targetApp.getHttpServer())
        .post('/api/v1/auth/otp/request')
        .send({ identifier: phone, channel: 'SMS' })
        .expect(201);
    }

    const blockedPhone = '+919900001099';
    createdIdentifiers.push(blockedPhone);
    const blocked = await request(appB.getHttpServer())
      .post('/api/v1/auth/otp/request')
      .send({ identifier: blockedPhone, channel: 'SMS' })
      .expect(429);
    expect(blocked.body.error.code).toBe('TOO_MANY_REQUESTS');
    expect(blocked.headers['retry-after']).toBeDefined();
  });
});
