import 'reflect-metadata';
import { Test } from '@nestjs/testing';
import { INestApplication, VersioningType } from '@nestjs/common';
import request from 'supertest';
import * as crypto from 'crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppModule } from './app.module';
import { GlobalExceptionFilter } from './common/filters/http-exception.filter';
import { ResponseEnvelopeInterceptor } from './common/interceptors/response.interceptor';
import { PrismaService } from './database/prisma.service';
import { RedisService } from './database/redis.service';
import { HmacPaymentGatewayAdapter } from './integrations/adapters/default-providers.adapter';

describe('AstroDev API Integration', () => {
  let app: INestApplication;

  beforeAll(async () => {
    process.env.SKIP_DB_CONNECT = 'true';
    process.env.SKIP_REDIS_CONNECT = 'true';

    const mockPrisma = {
      checkHealth: vi.fn().mockResolvedValue({ status: 'up', latencyMs: 1 }),
      kundliReport: {
        create: vi.fn().mockResolvedValue({ id: 'kr_test_1' }),
      },
      horoscope: {
        findUnique: vi.fn().mockResolvedValue(null),
      },
    };

    const mockRedis = {
      checkHealth: vi.fn().mockResolvedValue({ status: 'up', latencyMs: 1 }),
      getJson: vi.fn().mockResolvedValue(null),
      setJson: vi.fn().mockResolvedValue(undefined),
    };

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue(mockPrisma)
      .overrideProvider(RedisService)
      .useValue(mockRedis)
      .compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
    app.useGlobalFilters(new GlobalExceptionFilter());
    app.useGlobalInterceptors(new ResponseEnvelopeInterceptor());
    await app.init();
  });

  afterAll(async () => {
    if (app) await app.close();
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
});
