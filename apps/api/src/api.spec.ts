import 'reflect-metadata';
import { Test } from '@nestjs/testing';
import { INestApplication, ServiceUnavailableException, VersioningType } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { UserRole } from '@astrodev/types';
import request from 'supertest';
import * as crypto from 'crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppModule } from './app.module';
import { GlobalExceptionFilter } from './common/filters/http-exception.filter';
import { ResponseEnvelopeInterceptor } from './common/interceptors/response.interceptor';
import { getJwtAccessSecret, validateEnv } from './config/env';
import { PrismaService } from './database/prisma.service';
import { RedisService } from './database/redis.service';
import {
  ConsoleEmailAdapter,
  ConsoleSmsOtpAdapter,
  HmacPaymentGatewayAdapter,
  RtcMediaAdapter,
} from './integrations/adapters/default-providers.adapter';

describe('AstroDev API Integration', () => {
  let app: INestApplication;
  const mockWebhookEvents = new Map<string, unknown>();

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.SKIP_DB_CONNECT = 'true';
    process.env.SKIP_REDIS_CONNECT = 'true';
    process.env.PAYMENT_WEBHOOK_SECRET = 'integration_webhook_secret_12345';

    const settings = {
      id: 'global', platformCommissionPercent: 20, gstPercent: 18, maintenanceMode: false,
      maintenanceBanner: '', freeTrialEnabled: true, minRechargeInr: 275, updatedBy: 'admin_1',
      createdAt: new Date(), updatedAt: new Date(),
    };
    const mockPrisma = {
      $executeRaw: vi.fn().mockResolvedValue(1),
      platformSetting: {
        findUnique: async () => ({ ...settings }),
        update: async ({ data }: { data: Partial<typeof settings> }) => Object.assign(settings, data),
      },
      promoCode: { findMany: async () => [] },
      checkHealth: vi.fn().mockResolvedValue({ status: 'up', latencyMs: 1 }),
      kundliReport: {
        create: vi.fn().mockResolvedValue({ id: 'kr_test_1' }),
      },
      horoscope: {
        findUnique: vi.fn().mockResolvedValue(null),
      },
      paymentWebhookEvent: {
        findUnique: vi.fn().mockImplementation(async ({ where }: { where: { eventId: string } }) =>
          mockWebhookEvents.get(where.eventId) ?? null,
        ),
        create: vi.fn().mockImplementation(async ({ data }: { data: { eventId: string } }) => {
          mockWebhookEvents.set(data.eventId, data);
          return data;
        }),
      },
      payment: {
        findUnique: vi.fn().mockResolvedValue(null),
        aggregate: vi.fn().mockResolvedValue({ _sum: { amountPaise: 0 }, _count: { id: 0 } }),
      },
      wallet: {
        upsert: vi.fn().mockResolvedValue({
          id: 'wal_test_1',
          userId: 'cust_1',
          balancePaise: 5000,
          lockedPaise: 0,
          currency: 'INR',
        }),
      },
      walletTransaction: {
        findMany: vi.fn().mockResolvedValue([]),
      },
      user: {
        count: vi.fn().mockResolvedValue(1),
      },
      userSession: {
        findUnique: vi.fn().mockImplementation(async ({ where }: { where: { id: string } }) => {
          if (where.id === 'sess_cust_1') {
            return {
              id: 'sess_cust_1',
              userId: 'cust_1',
              expiresAt: new Date(Date.now() + 60_000),
              revokedAt: null,
              user: {
                id: 'cust_1',
                email: 'cust@astrodev.in',
                phone: null,
                isActive: true,
                deletedAt: null,
                role: { code: UserRole.CUSTOMER },
              },
            };
          }
          if (where.id === 'sess_admin_1') {
            return {
              id: 'sess_admin_1',
              userId: 'admin_1',
              expiresAt: new Date(Date.now() + 60_000),
              revokedAt: null,
              user: {
                id: 'admin_1',
                email: 'admin@astrodev.in',
                phone: null,
                isActive: true,
                deletedAt: null,
                role: { code: UserRole.ADMIN },
              },
            };
          }
          return null;
        }),
      },
      booking: {
        count: vi.fn().mockResolvedValue(0),
      },
      refund: {
        aggregate: vi.fn().mockResolvedValue({ _sum: { amountPaise: 0 }, _count: { id: 0 } }),
      },
      adminAuditLog: {
        create: vi.fn().mockResolvedValue({}),
        findMany: vi.fn().mockResolvedValue([]),
      },
      $transaction: vi.fn().mockImplementation(async (fn: (tx: unknown) => Promise<unknown>) => fn(mockPrisma)),
    };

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
      .useValue(mockPrisma)
      .overrideProvider(RedisService)
      .useValue(mockRedis)
      .compile();

    app = moduleRef.createNestApplication({ rawBody: true });
    app.setGlobalPrefix('api');
    app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
    app.useGlobalFilters(new GlobalExceptionFilter());
    app.useGlobalInterceptors(new ResponseEnvelopeInterceptor());
    await app.init();
  });

  afterAll(async () => {
    if (app) await app.close();
  });

  it('exposes only public configuration and protects both admin operations', async () => {
    const http = request(app.getHttpServer());
    const url = '/api/v1/admin/settings';
    const config = await http.get('/api/v1/platform/config').expect(200);
    expect(config.body.data).toEqual({
      maintenanceMode: false, maintenanceBanner: '', minRechargeInr: 275, freeTrialEnabled: true,
      rechargePacks: expect.any(Array), activePromos: [],
    });
    await http.get(url).expect(401);
    await http.patch(url).send({ maintenanceMode: true }).expect(401);
    const token = (id: string, role: UserRole) => 'Bearer ' + app.get(JwtService).sign(
      { sub: id, role, sessionId: 'sess_' + id }, { secret: getJwtAccessSecret() },
    );
    const customer = token('cust_1', UserRole.CUSTOMER);
    const admin = token('admin_1', UserRole.ADMIN);
    await http.get(url).set('Authorization', customer).expect(403);
    await http.patch(url).set('Authorization', customer).send({ maintenanceMode: true }).expect(403);
    const current = await http.get(url).set('Authorization', admin).expect(200);
    const expectedUpdatedAt = current.body.data.updatedAt;
    const patch = (body: object) => http.patch(url).set('Authorization', admin).send(body);
    await patch({ maintenanceMode: true }).expect(400);
    for (const invalid of [{}, { updatedBy: 'cust_1' }, { platformCommissionPercent: 61 },
      { gstPercent: -1 }, { minRechargeInr: 49 }, { minRechargeInr: 50.5 }]) {
      await patch({ expectedUpdatedAt, ...invalid }).expect(400);
    }
    const saved = await patch({ expectedUpdatedAt, maintenanceMode: true }).expect(200);
    expect(saved.body.data).toMatchObject({ updatedBy: 'admin_1', minRechargeInr: 275, maintenanceMode: true });
    const blocked = await http.post('/api/v1/payments/recharge/initiate').set('Authorization', customer)
      .send({ amountInr: 500, idempotencyKey: 'blocked-recharge' }).expect(503);
    expect(blocked.body.error.code).toBe('MAINTENANCE_MODE');
    await patch({ expectedUpdatedAt: saved.body.data.updatedAt, maintenanceMode: false }).expect(200);
  });

  it('GET /api/v1/health returns wrapped ok response', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/health').expect(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.status).toBe('ok');
  });

  it('POST /api/v1/astrology/kundli computes real sidereal chart', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/astrology/kundli')
      .send({
        fullName: 'Rahul Sharma',
        birthDate: '1994-08-14',
        birthTime: '16:25',
        birthPlace: 'Varanasi, India',
        latitude: 25.3176,
        longitude: 82.9739,
        timezoneOffsetMinutes: 330,
      })
      .expect(201);

    expect(res.body.success).toBe(true);
    expect(res.body.data.reportId).toBe('kr_test_1');
    expect(res.body.data.calculation.planets).toHaveLength(9);
  });

  it('GET /api/v1/wallet rejects unauthenticated requests with 401', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/wallet').expect(401);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('AUTH_REQUIRED');
  });

  it('JwtAuthGuard and RolesGuard enforce valid tokens and role-based access', async () => {
    const jwtService = app.get(JwtService);
    const secret = getJwtAccessSecret();
    const customerToken = await jwtService.signAsync(
      { sub: 'cust_1', role: UserRole.CUSTOMER, sessionId: 'sess_cust_1' },
      { secret },
    );
    const adminToken = await jwtService.signAsync(
      { sub: 'admin_1', role: UserRole.ADMIN, sessionId: 'sess_admin_1' },
      { secret },
    );
    const legacyNoSessionToken = await jwtService.signAsync(
      { sub: 'cust_1', role: UserRole.CUSTOMER },
      { secret },
    );

    const legacyRes = await request(app.getHttpServer())
      .get('/api/v1/wallet')
      .set('Authorization', `Bearer ${legacyNoSessionToken}`)
      .expect(401);
    expect(legacyRes.body.error.code).toBe('INVALID_TOKEN');

    const invalidRes = await request(app.getHttpServer())
      .get('/api/v1/wallet')
      .set('Authorization', 'Bearer invalid.jwt.token')
      .expect(401);
    expect(invalidRes.body.error.code).toBe('INVALID_TOKEN');

    const walletRes = await request(app.getHttpServer())
      .get('/api/v1/wallet')
      .set('Authorization', `Bearer ${customerToken}`)
      .expect(200);
    expect(walletRes.body.success).toBe(true);
    expect(walletRes.body.data.availablePaise).toBe(5000);

    const forbiddenRes = await request(app.getHttpServer())
      .get('/api/v1/admin/analytics')
      .set('Authorization', `Bearer ${customerToken}`)
      .expect(403);
    expect(forbiddenRes.body.error.code).toBe('FORBIDDEN_ROLE');

    const adminRes = await request(app.getHttpServer())
      .get('/api/v1/admin/analytics')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(adminRes.body.success).toBe(true);
  });

  it('POST /api/v1/payments/webhooks/:provider verifies HMAC against the exact raw request body', async () => {
    // Non-canonical JSON formatting (whitespace + key spacing) so JSON.stringify(parsed) would NOT match
    const exactRawBody = '{\n  "eventId":   "evt_raw_body_1",\n  "eventType": "payment.captured"\n}';
    const validSig = crypto
      .createHmac('sha256', 'integration_webhook_secret_12345')
      .update(exactRawBody, 'utf8')
      .digest('hex');

    await request(app.getHttpServer())
      .post('/api/v1/payments/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('x-webhook-signature', 'invalid_sig')
      .send(exactRawBody)
      .expect(401);

    const okRes = await request(app.getHttpServer())
      .post('/api/v1/payments/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('x-webhook-signature', validSig)
      .send(exactRawBody)
      .expect(201);

    expect(okRes.body.success).toBe(true);
    expect(okRes.body.data.processed).toBe(true);
  });

  it('HmacPaymentGatewayAdapter strictly verifies HMAC signatures', () => {
    process.env.PAYMENT_KEY_SECRET = 'unit_test_secret_123';
    const adapter = new HmacPaymentGatewayAdapter();
    const orderId = 'order_abc';
    const payId = 'pay_xyz';
    const validSig = crypto
      .createHmac('sha256', 'unit_test_secret_123')
      .update(`${orderId}|${payId}`)
      .digest('hex');

    expect(
      adapter.verifyPaymentSignature({
        gatewayOrderId: orderId,
        gatewayPaymentId: payId,
        gatewaySignature: validSig,
      }),
    ).toBe(true);

    expect(
      adapter.verifyPaymentSignature({
        gatewayOrderId: orderId,
        gatewayPaymentId: payId,
        gatewaySignature: 'tampered_signature',
      }),
    ).toBe(false);
  });

  it('validateEnv rejects default or placeholder secrets in production', () => {
    expect(() =>
      validateEnv({
        NODE_ENV: 'production',
      }),
    ).toThrow(/Production security validation failed/);

    expect(() =>
      validateEnv({
        NODE_ENV: 'production',
        JWT_ACCESS_SECRET: 'dev-astrodev-access-secret-key-2026',
        JWT_REFRESH_SECRET: 'replace-with-at-least-32-chars-refresh-secret',
        OTP_HASH_SECRET: 'strong_random_otp_secret_value_at_least_32_chars',
      }),
    ).toThrow(/Production security validation failed/);

    const valid = validateEnv({
      NODE_ENV: 'production',
      JWT_ACCESS_SECRET: 'prod_access_secret_very_strong_key_2026_abc',
      JWT_REFRESH_SECRET: 'prod_refresh_secret_very_strong_key_2026_xyz',
      OTP_HASH_SECRET: 'prod_otp_hash_secret_very_strong_key_2026_123',
      ALLOW_DEV_SANDBOX_GATEWAY: 'false',
    });
    expect(valid.NODE_ENV).toBe('production');
  });

  it('external adapters reject unconfigured production calls and never fake success', async () => {
    const prevEnv = { ...process.env };
    try {
      process.env.NODE_ENV = 'production';
      delete process.env.SMS_API_KEY;
      delete process.env.EMAIL_API_KEY;
      delete process.env.PAYMENT_KEY_ID;
      delete process.env.PAYMENT_KEY_SECRET;
      delete process.env.RTC_WS_URL;
      delete process.env.RTC_API_KEY;
      delete process.env.RTC_API_SECRET;
      process.env.ALLOW_DEV_SANDBOX_GATEWAY = 'true'; // Must still be forbidden in production

      const sms = new ConsoleSmsOtpAdapter();
      const email = new ConsoleEmailAdapter();
      const pay = new HmacPaymentGatewayAdapter();
      const rtc = new RtcMediaAdapter();

      expect(sms.getMode()).toBe('unconfigured');
      expect(email.getMode()).toBe('unconfigured');
      expect(pay.getMode()).toBe('unconfigured');
      expect(rtc.getMode()).toBe('unconfigured');

      await expect(sms.sendOtp('+919876543210', '123456')).rejects.toThrow(
        ServiceUnavailableException,
      );
      await expect(
        email.sendEmail({ to: 'a@b.com', subject: 'OTP', html: '123456' }),
      ).rejects.toThrow(ServiceUnavailableException);
      await expect(
        pay.createOrder({ amountPaise: 10000, currency: 'INR', receipt: 'r1' }),
      ).rejects.toThrow(ServiceUnavailableException);
      await expect(
        rtc.issueParticipantToken({
          roomId: 'room_1',
          userId: 'u1',
          displayName: 'Test',
          role: 'GUEST',
          format: 'VIDEO',
        }),
      ).rejects.toThrow(ServiceUnavailableException);
    } finally {
      process.env = prevEnv;
    }
  });
});
