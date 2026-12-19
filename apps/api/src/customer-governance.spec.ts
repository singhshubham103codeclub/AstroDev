import 'reflect-metadata';
import { INestApplication, VersioningType } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { UserRole } from '@astrodev/types';
import { updateCustomerStatusSchema } from '@astrodev/validations';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppModule } from './app.module';
import { GlobalExceptionFilter } from './common/filters/http-exception.filter';
import { ResponseEnvelopeInterceptor } from './common/interceptors/response.interceptor';
import { PrismaService } from './database/prisma.service';
import { AuthSessionValidatorService } from './modules/auth/session-security.service';

describe('Customer status contract', () => {
  let app: INestApplication;
  const patch = (id = 'customer') =>
    request(app.getHttpServer()).patch(`/api/v1/admin/customers/${id}/status`);
  const admin = (id?: string) => patch(id).auth('admin', { type: 'bearer' });
  const input = { isActive: false };
  const changed = vi.fn();
  const audit = vi.fn();
  const revoke = vi.fn().mockResolvedValue([]);
  const user = {
    id: 'customer',
    isActive: true,
    role: { code: UserRole.CUSTOMER, name: 'Customer' },
    createdAt: new Date(),
    updatedAt: new Date(),
    deletedAt: null,
  };
  const tx = {
    $executeRaw: vi.fn(),
    user: {
      findUnique: async ({ where }: { where: { id: string } }) => {
        if (where.id === 'missing') return null;
        if (where.id === 'deleted') return { ...user, deletedAt: new Date() };
        if (where.id === 'customer') return user;
        return { ...user, role: { code: where.id.toUpperCase() } };
      },
      update: async ({ data }: { data: { isActive: boolean } }) => Object.assign(user, data),
    },
    userSession: { updateManyAndReturn: revoke },
    adminAuditLog: { create: audit },
  };
  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue({ $transaction: (fn: (client: typeof tx) => unknown) => fn(tx) })
      .overrideProvider(AuthSessionValidatorService)
      .useValue({
        registerSuspensionHandler: vi.fn(),
        accountStatusChanged: changed,
        validateAccessToken: async (sub: string) => ({ sub, role: sub.toUpperCase() }),
      })
      .compile();
    app = mod.createNestApplication();
    app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1', prefix: 'api/v' });
    app.useGlobalFilters(new GlobalExceptionFilter());
    app.useGlobalInterceptors(new ResponseEnvelopeInterceptor());
    await app.init();
  });
  afterAll(async () => app.close());

  it('accepts a boolean and an optional trimmed reason only', () => {
    expect(updateCustomerStatusSchema.parse({ ...input, reason: '  abc  ' }).reason).toBe('abc');
    expect(
      updateCustomerStatusSchema.safeParse({ ...input, reason: 'x'.repeat(300) }).success,
    ).toBe(true);
    for (const bad of [
      null,
      {},
      { isActive: 'false' },
      { ...input, actorId: 'spoof' },
      ...[' ', 'ab', 'x'.repeat(301), null].map((reason) => ({ ...input, reason })),
    ]) {
      expect(updateCustomerStatusSchema.safeParse(bad).success).toBe(false);
    }
  });

  it('enforces guards, target protection, validation, idempotency and rate limit', async () => {
    let hits = 0;
    const check = async (req: request.Test, status: number, code: string) => {
      hits++;
      const { body } = await req.expect(status);
      expect(body.error.code).toBe(code);
    };
    await check(patch().send(input), 401, 'AUTH_REQUIRED');
    for (const role of ['customer', 'astrologer']) {
      await check(patch().auth(role, { type: 'bearer' }).send(input), 403, 'FORBIDDEN_ROLE');
    }
    await check(admin('admin').send(input), 400, 'CANNOT_SUSPEND_SELF');
    for (const id of ['astrologer', 'ADMIN'])
      await check(admin(id).send(input), 403, 'FORBIDDEN_ROLE');
    for (const id of ['missing', 'deleted'])
      await check(admin(id).send(input), 404, 'USER_NOT_FOUND');
    await check(admin('bad!').send(input), 400, 'VALIDATION_ERROR');
    await check(admin().send({ ...input, reason: 'x' }), 400, 'VALIDATION_ERROR');
    await check(admin().send({ isActive: 0 }), 400, 'VALIDATION_ERROR');
    expect(audit).not.toHaveBeenCalled();
    for (; hits < 30; hits++) {
      const result = await admin().send(input).expect(200);
      expect(result.body.data.isActive).toBe(false);
    }
    await check(admin().send(input), 429, 'TOO_MANY_REQUESTS');
    expect(audit).toHaveBeenCalledTimes(1);
    expect(revoke).toHaveBeenCalledTimes(1);
    expect(changed).toHaveBeenCalledTimes(1);
  });
});
