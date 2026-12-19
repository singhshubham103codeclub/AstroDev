import 'reflect-metadata';
import { INestApplication, VersioningType } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { UserRole } from '@astrodev/types';
import {
  createReviewSchema,
  moderateReviewSchema,
  publicReviewsQuerySchema,
} from '@astrodev/validations';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppModule } from './app.module';
import { GlobalExceptionFilter } from './common/filters/http-exception.filter';
import { ResponseEnvelopeInterceptor } from './common/interceptors/response.interceptor';
import { AuthSessionValidatorService } from './modules/auth/session-security.service';
import { ReviewsService, summarizeRatings } from './modules/reviews/reviews.service';

describe('Review contracts, auth and publication', () => {
  let app: INestApplication;
  const submit = {
    bookingId: 'bk_123',
    topic: 'Career',
    rating: 5,
    comment: 'A helpful conversation.',
  };
  const summary = summarizeRatings([]);
  const response = { items: [], meta: { page: 1, total: 0, limit: 12, totalPages: 1, summary } };
  const service = {
    create: vi
      .fn()
      .mockResolvedValue({ id: 'r1', moderationStatus: 'FLAGGED', isPublished: false }),
    listPublic: vi.fn().mockResolvedValue(response),
    listAdmin: vi.fn().mockResolvedValue(response),
    moderate: vi.fn().mockResolvedValue({ id: 'r1', moderationStatus: 'VISIBLE' }),
  };
  beforeAll(async () => {
    process.env.SKIP_DB_CONNECT = 'true';
    process.env.SKIP_REDIS_CONNECT = 'true';
    const mod = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(ReviewsService)
      .useValue(service)
      .overrideProvider(AuthSessionValidatorService)
      .useValue({
        registerSuspensionHandler: vi.fn(),
        validateAccessToken: async (role: UserRole) => ({ sub: 'actor', role }),
      })
      .compile();
    app = mod.createNestApplication();
    app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1', prefix: 'api/v' });
    app.useGlobalFilters(new GlobalExceptionFilter());
    app.useGlobalInterceptors(new ResponseEnvelopeInterceptor());
    await app.init();
  });
  afterAll(async () => app.close());

  it('requires a booking, rejects forged fields, invalid ratings, sorts and moderation input', () => {
    for (const extra of [
      { bookingId: undefined },
      { rating: 0 },
      { rating: 6 },
      { rating: 2.5 },
      { isVerified: true },
      { isPublished: true },
      { moderationStatus: 'VISIBLE' },
      { format: 'CHAT' },
    ]) {
      expect(createReviewSchema.safeParse({ ...submit, ...extra }).success).toBe(false);
    }
    expect(publicReviewsQuerySchema.safeParse({ sort: 'lowest' }).success).toBe(false);
    for (const extra of [
      { reason: '  x ' },
      { reason: 'a'.repeat(301) },
      { expectedModeratedAt: 'invalid' },
      { moderationStatus: 'OTHER' },
    ]) {
      expect(
        moderateReviewSchema.safeParse({ moderationStatus: 'VISIBLE', ...extra }).success,
      ).toBe(false);
    }
  });

  it('keeps summaries in pagination metadata and validates filters', async () => {
    const server = request(app.getHttpServer());
    const res = await server.get('/api/v1/reviews?rating=4&format=CHAT&sort=highest').expect(200);
    expect(res.body).toMatchObject({ success: true, data: [], meta: { summary } });
    expect(service.listPublic).toHaveBeenCalledWith({
      page: 1,
      limit: 12,
      format: 'CHAT',
      rating: 4,
      sort: 'highest',
    });
    await server.get('/api/v1/reviews?rating=6').expect(400);
    await server.get('/api/v1/reviews?limit=101').expect(400);
  });

  it('enforces JWT, customer role, body validation and five attempts per ten minutes', async () => {
    const post = () => request(app.getHttpServer()).post('/api/v1/reviews');
    await post().send(submit).expect(401);
    await post().auth(UserRole.ADMIN, { type: 'bearer' }).send(submit).expect(403);
    await post()
      .auth(UserRole.CUSTOMER, { type: 'bearer' })
      .send({ ...submit, bookingId: undefined })
      .expect(400);
    await post()
      .auth(UserRole.CUSTOMER, { type: 'bearer' })
      .send({ ...submit, rating: 8 })
      .expect(400);
    await post().auth(UserRole.CUSTOMER, { type: 'bearer' }).send(submit).expect(201);
    expect(service.create).toHaveBeenCalledWith('actor', submit);
    await post().auth(UserRole.CUSTOMER, { type: 'bearer' }).send(submit).expect(429);
    expect(service.create).toHaveBeenCalledTimes(1);
  });

  it('restricts both moderation routes to administrators', async () => {
    const server = request(app.getHttpServer());
    const url = '/api/v1/admin/reviews';
    const patch = () => server.patch(url + '/r1/moderation');
    await server.get(url).expect(401);
    await server.get(url).auth(UserRole.CUSTOMER, { type: 'bearer' }).expect(403);
    await patch().auth(UserRole.ASTROLOGER, { type: 'bearer' }).expect(403);
    await server
      .get(url + '?moderationStatus=HIDDEN&rating=1')
      .auth(UserRole.ADMIN, { type: 'bearer' })
      .expect(200);
    expect(service.listAdmin).toHaveBeenCalledWith({
      page: 1,
      limit: 20,
      rating: 1,
      moderationStatus: 'HIDDEN',
    });
    await patch()
      .auth(UserRole.ADMIN, { type: 'bearer' })
      .send({ moderationStatus: 'INVALID' })
      .expect(400);
    const body = { moderationStatus: 'VISIBLE', expectedModeratedAt: null };
    await patch().auth(UserRole.ADMIN, { type: 'bearer' }).send(body).expect(200);
    expect(service.moderate).toHaveBeenCalledWith('actor', 'r1', body);
  });
});
