import 'reflect-metadata';
import { INestApplication, VersioningType } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AstrologerVerificationStatus, UserRole } from '@astrodev/types';
import { adminUpdateAstrologerSchema } from '@astrodev/validations';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppModule } from './app.module';
import { GlobalExceptionFilter } from './common/filters/http-exception.filter';
import { ResponseEnvelopeInterceptor } from './common/interceptors/response.interceptor';
import { PrismaService } from './database/prisma.service';
import { RedisService } from './database/redis.service';
import { AuthSessionValidatorService } from './modules/auth/session-security.service';

describe('Astrologer governance contract', () => {
  let app: INestApplication;

  const patch = (id = 'ast_primary') =>
    request(app.getHttpServer()).patch(`/api/v1/admin/astrologers/${id}`);
  const asAdmin = (id = 'ast_primary') => patch(id).auth('admin', { type: 'bearer' });

  const baseAstrologer = () => ({
    id: 'ast_primary',
    userId: 'user_astro',
    slug: 'acharya-dev-sharma',
    displayName: 'Acharya Dev Sharma',
    title: 'Jyotish Acharya • Kashi Vidvat Parishad',
    lineage: 'Traditional Varanasi Vedic Jyotish',
    bio: 'Over 18 years guiding seekers with classical Parashari Jyotish.',
    experienceYears: 18,
    languages: ['English', 'Hindi'],
    specializations: ['Vedic Jyotish', 'Kundli Matching'],
    chatRatePaisePerMin: 2100,
    audioRatePaisePerMin: 3100,
    videoRatePaisePerMin: 4100,
    ratingAvg: 4.8,
    totalConsultations: 120,
    isOnline: true,
    verifiedStatus: AstrologerVerificationStatus.VERIFIED,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-12-01T00:00:00.000Z'),
  });

  let current = baseAstrologer();
  const auditCreate = vi.fn(async () => ({ id: 'audit_1' }));
  const redisDel = vi.fn(async () => undefined);

  const resolveIdFromQuery = (values: unknown[]): string | null => {
    const first = String(values[0] ?? '');
    if (first === current.id || first === current.slug) {
      return current.id;
    }
    return null;
  };

  const tx = {
    $queryRaw: vi.fn(async (_strings: TemplateStringsArray, ...values: unknown[]) => {
      const id = resolveIdFromQuery(values);
      return id ? [{ id }] : [];
    }),
    astrologer: {
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) =>
        where.id === current.id ? { ...current } : null,
      ),
      update: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        current = {
          ...current,
          ...data,
          updatedAt: new Date(current.updatedAt.getTime() + 1000),
        };
        return { ...current };
      }),
    },
    adminAuditLog: { create: auditCreate },
  };

  const prismaMock = {
    $transaction: (fn: (client: typeof tx) => unknown) => fn(tx),
    astrologer: {
      findFirst: vi.fn(async ({ where }: { where: { userId?: string; slug?: string } }) => {
        if (where.userId === 'user_astro' || where.slug === 'acharya-dev-sharma') {
          return { ...current };
        }
        return null;
      }),
      update: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        current = { ...current, ...data, updatedAt: new Date() };
        return { ...current };
      }),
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
        del: redisDel,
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
              : sub === 'user_astro'
                ? UserRole.ASTROLOGER
                : UserRole.CUSTOMER,
        }),
      })
      .compile();

    app = mod.createNestApplication();
    app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1', prefix: 'api/v' });
    app.useGlobalFilters(new GlobalExceptionFilter());
    app.useGlobalInterceptors(new ResponseEnvelopeInterceptor());
    await app.init();
  });

  beforeEach(() => {
    current = baseAstrologer();
    auditCreate.mockClear();
    redisDel.mockClear();
    tx.$queryRaw.mockClear();
    tx.astrologer.update.mockClear();
  });

  afterAll(async () => {
    await app.close();
  });

  it('validates trimming, bounds, arrays, verification enum and rejects unknown/empty fields', () => {
    const valid = adminUpdateAstrologerSchema.parse({
      displayName: '  Acharya Dev Sharma  ',
      title: '  Senior Jyotish Acharya  ',
      lineage: '  Kashi Lineage  ',
      bio: '  Classical Vedic astrologer with deep mastery in Parashari charts.  ',
      experienceYears: 20,
      languages: ['  Hindi  ', 'Sanskrit'],
      specializations: ['  Vedic Jyotish  '],
      chatRatePaisePerMin: 2150,
      audioRatePaisePerMin: 3175,
      videoRatePaisePerMin: 4125,
      isOnline: false,
      verifiedStatus: AstrologerVerificationStatus.REVIEW,
    });
    expect(valid.displayName).toBe('Acharya Dev Sharma');
    expect(valid.languages).toEqual(['Hindi', 'Sanskrit']);
    expect(valid.specializations).toEqual(['Vedic Jyotish']);

    for (const invalid of [
      {},
      null,
      { chatRatePaisePerMin: 0 },
      { chatRatePaisePerMin: -500 },
      { chatRatePaisePerMin: 2150.5 },
      { audioRatePaisePerMin: 99 },
      { videoRatePaisePerMin: 100_001 },
      { verifiedStatus: 'PENDING' },
      { verifiedStatus: 'SUSPENDED' },
      { isOnline: 'true' },
      { experienceYears: 0 },
      { experienceYears: 81 },
      { bio: 'Too short' },
      { languages: [] },
      { specializations: [] },
      { slug: 'tampered-slug' },
      { userId: 'tampered-user' },
      { ratingAvg: 5 },
      { totalConsultations: 99999 },
    ]) {
      expect(adminUpdateAstrologerSchema.safeParse(invalid).success).toBe(false);
    }
  });

  it('prevents astrologers from self-verifying through the panel profile endpoint', async () => {
    const res = await request(app.getHttpServer())
      .patch('/api/v1/astrologer-panel/profile')
      .auth('user_astro', { type: 'bearer' })
      .send({ verifiedStatus: 'VERIFIED' })
      .expect(400);

    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(prismaMock.astrologer.update).not.toHaveBeenCalled();
  });

  it('enforces auth, RBAC, validation, idempotency, safe response, audit diff and 30/min rate limit', async () => {
    let hits = 0;
    const expectError = async (req: request.Test, status: number, code: string) => {
      hits++;
      const res = await req.expect(status);
      expect(res.body.error.code).toBe(code);
    };

    // Unauthenticated & non-admin
    await expectError(patch().send({ isOnline: false }), 401, 'AUTH_REQUIRED');
    await expectError(
      patch().auth('customer', { type: 'bearer' }).send({ isOnline: false }),
      403,
      'FORBIDDEN_ROLE',
    );
    await expectError(
      patch().auth('user_astro', { type: 'bearer' }).send({ isOnline: false }),
      403,
      'FORBIDDEN_ROLE',
    );

    // Invalid params & bodies
    await expectError(asAdmin('bad!id').send({ isOnline: false }), 400, 'VALIDATION_ERROR');
    await expectError(asAdmin().send({}), 400, 'VALIDATION_ERROR');
    await expectError(asAdmin().send({ verifiedStatus: 'PENDING' }), 400, 'VALIDATION_ERROR');
    await expectError(asAdmin().send({ chatRatePaisePerMin: 50 }), 400, 'VALIDATION_ERROR');
    await expectError(asAdmin().send({ chatRatePaisePerMin: 2100.5 }), 400, 'VALIDATION_ERROR');
    await expectError(asAdmin().send({ ratingAvg: 5 }), 400, 'VALIDATION_ERROR');
    await expectError(asAdmin('missing_astrologer').send({ isOnline: false }), 404, 'ASTROLOGER_NOT_FOUND');
    expect(auditCreate).not.toHaveBeenCalled();
    expect(redisDel).not.toHaveBeenCalled();

    // 1. Profile partial update via primary alias
    hits++;
    const profileRes = await asAdmin('primary')
      .send({
        displayName: '  Acharya Dev Sharma Ji  ',
        lineage: 'Kashi Traditional Lineage',
        languages: ['English', 'Hindi', 'Sanskrit'],
      })
      .expect(200);
    expect(profileRes.body.data.displayName).toBe('Acharya Dev Sharma Ji');
    expect(profileRes.body.data.title).toBe(baseAstrologer().title);
    expect(profileRes.body.data.email).toBeUndefined();
    expect(profileRes.body.data.passwordHash).toBeUndefined();
    expect(auditCreate).toHaveBeenLastCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          actorId: 'admin',
          action: 'ASTROLOGER_UPDATED',
          entityType: 'ASTROLOGER',
          entityId: 'ast_primary',
          beforeJson: {
            displayName: 'Acharya Dev Sharma',
            lineage: 'Traditional Varanasi Vedic Jyotish',
            languages: ['English', 'Hindi'],
          },
          afterJson: {
            displayName: 'Acharya Dev Sharma Ji',
            lineage: 'Kashi Traditional Lineage',
            languages: ['English', 'Hindi', 'Sanskrit'],
            changedFields: ['displayName', 'lineage', 'languages'],
          },
        }),
      }),
    );
    expect(redisDel).toHaveBeenCalledTimes(1);

    // 2. Pricing update via slug preserves fractional INR in paise
    hits++;
    const priceRes = await asAdmin('acharya-dev-sharma')
      .send({
        chatRatePaisePerMin: 2150,
        audioRatePaisePerMin: 3175,
        videoRatePaisePerMin: 4125,
      })
      .expect(200);
    expect(priceRes.body.data.chatRatePaisePerMin).toBe(2150);
    expect(priceRes.body.data.audioRatePaisePerMin).toBe(3175);
    expect(priceRes.body.data.videoRatePaisePerMin).toBe(4125);
    expect(priceRes.body.data.displayName).toBe('Acharya Dev Sharma Ji');

    // 3. Online/offline & verification updates via CUID
    hits++;
    const statusRes = await asAdmin('ast_primary')
      .send({
        isOnline: false,
        verifiedStatus: AstrologerVerificationStatus.REVIEW,
      })
      .expect(200);
    expect(statusRes.body.data.isOnline).toBe(false);
    expect(statusRes.body.data.verifiedStatus).toBe('REVIEW');
    expect(auditCreate).toHaveBeenCalledTimes(3);
    expect(redisDel).toHaveBeenCalledTimes(3);

    // 4. Repeated identical requests are idempotent (no duplicate audit logs or cache invalidation)
    for (; hits < 30; hits++) {
      const idemRes = await asAdmin('ast_primary')
        .send({
          isOnline: false,
          verifiedStatus: AstrologerVerificationStatus.REVIEW,
        })
        .expect(200);
      expect(idemRes.body.data.isOnline).toBe(false);
      expect(idemRes.body.data.verifiedStatus).toBe('REVIEW');
    }
    expect(auditCreate).toHaveBeenCalledTimes(3);
    expect(redisDel).toHaveBeenCalledTimes(3);
    expect(tx.astrologer.update).toHaveBeenCalledTimes(3);

    // 31st hit hits rate limit
    await expectError(asAdmin('ast_primary').send({ isOnline: false }), 429, 'TOO_MANY_REQUESTS');
  });
});
