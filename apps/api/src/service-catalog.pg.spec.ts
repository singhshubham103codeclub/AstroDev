import 'reflect-metadata';
import { randomUUID } from 'crypto';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ConsultationFormat, ServiceCategory, UserRole } from '@astrodev/types';
import { PrismaService } from './database/prisma.service';
import { RedisService } from './database/redis.service';
import { HmacPaymentGatewayAdapter } from './integrations/adapters/default-providers.adapter';
import type { JobsService } from './jobs/jobs.module';
import { ServiceCatalogService } from './modules/admin/service-catalog.service';
import { AstrologyService } from './modules/astrology/astrology.service';
import { BookingsService } from './modules/bookings/bookings.service';
import { AvailabilityService } from './modules/services/availability.service';
import { ServicesController } from './modules/services/services.module';
import { WalletService } from './modules/wallet/wallet.service';

describe('Service catalog governance in PostgreSQL and Redis', () => {
  const db = new PrismaService();
  const redis = new RedisService();
  const jobs = { enqueueNotification: async () => undefined } as unknown as JobsService;
  const wallet = new WalletService(db, jobs, new HmacPaymentGatewayAdapter());
  const availability = new AvailabilityService(db);
  const catalog = new ServiceCatalogService(db, redis);
  const publicCatalog = new ServicesController(db, redis, availability);
  const bookings = new BookingsService(db, jobs, wallet, availability);
  const astrology = new AstrologyService(db, redis, wallet);

  const adminId = randomUUID();
  const customerId = randomUUID();
  const slug = `svc-pg-${randomUUID().slice(0, 10)}`;
  const consultSlug = `svc-consult-${randomUUID().slice(0, 10)}`;
  const createdServiceIds: string[] = [];

  beforeEach(async () => {
    if (!process.env.DATABASE_URL || process.env.SKIP_DB_CONNECT === 'true') {
      throw new Error('Requires isolated database');
    }
    createdServiceIds.length = 0;

    await db.user.create({
      data: { id: adminId, fullName: 'Catalog Admin', role: { connect: { code: UserRole.ADMIN } } },
    });
    await db.user.create({
      data: {
        id: customerId,
        fullName: 'Catalog Customer',
        role: { connect: { code: UserRole.CUSTOMER } },
      },
    });
    await db.wallet.create({ data: { userId: customerId, balancePaise: 1_000_000 } });
  });

  afterEach(async () => {
    await db.adminAuditLog.deleteMany({ where: { actorId: adminId } });
    await db.notification.deleteMany({ where: { userId: { in: [adminId, customerId] } } });
    await db.walletTransaction.deleteMany({ where: { userId: customerId } });
    await db.poojaOrder.deleteMany({ where: { userId: customerId } });
    await db.bookingSlot.deleteMany({ where: { booking: { userId: customerId } } });
    await db.consultationSession.deleteMany({ where: { booking: { userId: customerId } } });
    await db.booking.deleteMany({ where: { userId: customerId } });
    await db.wallet.deleteMany({ where: { userId: customerId } });
    if (createdServiceIds.length > 0) {
      await db.service.deleteMany({ where: { id: { in: createdServiceIds } } });
    }
    await db.service.deleteMany({ where: { slug: { in: [slug, consultSlug] } } });
    await db.user.deleteMany({ where: { id: { in: [adminId, customerId] } } });
    await redis.del(
      'services:list:all',
      'services:list:POOJA',
      'services:list:DOSSIER',
      'services:list:TAROT',
      'services:list:CONSULTATION',
    );
  });

  afterAll(async () => {
    await redis.onModuleDestroy();
    await db.$disconnect();
  });

  it('persists services, hides disabled items publicly, keeps them visible in admin, and invalidates category caches', async () => {
    const created = await catalog.upsertService(
      adminId,
      {
        slug,
        name: 'PG Test Pooja',
        category: ServiceCategory.POOJA,
        description: 'Live PostgreSQL and Redis test ritual.',
        durationMinutes: 60,
        pricePaise: 215075,
      },
      '203.0.113.9',
    );
    createdServiceIds.push(created.id);

    // Warm public caches
    const pubBefore = await publicCatalog.listServices(ServiceCategory.POOJA);
    expect(pubBefore.some((s) => s.id === created.id)).toBe(true);
    await publicCatalog.listServices();
    expect(await redis.getJson('services:list:all')).not.toBeNull();
    expect(await redis.getJson('services:list:POOJA')).not.toBeNull();

    // Disable -> excluded from public, retained in admin, caches cleared
    const disabled = await catalog.toggleService(adminId, created.id, '203.0.113.9');
    expect(disabled.isActive).toBe(false);
    expect(await redis.getJson('services:list:all')).toBeNull();
    expect(await redis.getJson('services:list:POOJA')).toBeNull();

    const pubAfter = await publicCatalog.listServices(ServiceCategory.POOJA);
    expect(pubAfter.some((s) => s.id === created.id)).toBe(false);

    const adminDisabled = await catalog.listServices({ page: 1, limit: 20, isActive: false, search: slug });
    expect(adminDisabled.items.map((i) => i.id)).toEqual([created.id]);

    // Edit while disabled preserves isActive: false and invalidates old + new categories
    await redis.setJson('services:list:all', [], 60);
    await redis.setJson('services:list:POOJA', [], 60);
    await redis.setJson('services:list:DOSSIER', [], 60);
    const moved = await catalog.upsertService(
      adminId,
      {
        slug,
        name: 'PG Test Dossier',
        category: ServiceCategory.DOSSIER,
        description: 'Moved category while disabled.',
        durationMinutes: 60,
        pricePaise: 325050,
      },
      '203.0.113.9',
    );
    expect(moved.isActive).toBe(false);
    expect(moved.category).toBe(ServiceCategory.DOSSIER);
    expect(await redis.getJson('services:list:all')).toBeNull();
    expect(await redis.getJson('services:list:POOJA')).toBeNull();
    expect(await redis.getJson('services:list:DOSSIER')).toBeNull();

    // Repeat identical update -> no duplicate audit entry
    await catalog.upsertService(
      adminId,
      {
        slug,
        name: 'PG Test Dossier',
        category: ServiceCategory.DOSSIER,
        description: 'Moved category while disabled.',
        durationMinutes: 60,
        pricePaise: 325050,
      },
      '203.0.113.9',
    );

    const logs = await db.adminAuditLog.findMany({
      where: { entityType: 'SERVICE', entityId: created.id },
      orderBy: { createdAt: 'asc' },
    });
    expect(logs).toHaveLength(3);
    expect(logs[0]?.action).toBe('SERVICE_UPSERTED');
    expect(logs[1]?.action).toBe('SERVICE_TOGGLED');
    expect(logs[2]?.action).toBe('SERVICE_UPSERTED');
    expect(logs[2]?.ipAddress).toBe('203.0.113.9');
    expect(logs[2]?.beforeJson).toMatchObject({ category: 'POOJA', pricePaise: 215075 });
    expect(logs[2]?.afterJson).toMatchObject({
      category: 'DOSSIER',
      pricePaise: 325050,
      changedFields: ['name', 'category', 'description', 'pricePaise'],
    });
  });

  it('rolls back changes and skips cache invalidation when audit creation fails', async () => {
    const created = await catalog.upsertService(
      adminId,
      {
        slug,
        name: 'Rollback Service',
        category: ServiceCategory.POOJA,
        description: 'Should remain unchanged on audit error.',
        durationMinutes: 60,
        pricePaise: 100000,
      },
      '198.51.100.1',
    );
    createdServiceIds.push(created.id);
    await redis.setJson('services:list:all', [created], 60);
    const delSpy = vi.spyOn(redis, 'del');

    const faultyPrisma = {
      $transaction: async <T>(fn: (tx: unknown) => Promise<T>) =>
        db.$transaction(async (realTx) =>
          fn({
            $queryRaw: realTx.$queryRaw.bind(realTx),
            service: realTx.service,
            adminAuditLog: {
              create: async () => {
                throw new Error('forced audit failure');
              },
            },
          }),
        ),
    } as unknown as PrismaService;
    const faultySvc = new ServiceCatalogService(faultyPrisma, redis);

    await expect(faultySvc.toggleService(adminId, created.id, '198.51.100.1')).rejects.toThrow(
      'forced audit failure',
    );
    expect((await db.service.findUniqueOrThrow({ where: { id: created.id } })).isActive).toBe(true);
    expect(delSpy).not.toHaveBeenCalled();
    delSpy.mockRestore();
  });

  it('blocks disabled service purchases despite stale Redis cache and preserves historical order pricing', async () => {
    const pooja = await catalog.upsertService(
      adminId,
      {
        slug,
        name: 'Authoritative Pooja',
        category: ServiceCategory.POOJA,
        description: 'Used to verify authoritative PostgreSQL purchase checks.',
        durationMinutes: 60,
        pricePaise: 150000,
      },
      null,
    );
    createdServiceIds.push(pooja.id);

    const consult = await catalog.upsertService(
      adminId,
      {
        slug: consultSlug,
        name: 'Authoritative Chat',
        category: ServiceCategory.CONSULTATION,
        description: 'Used to verify booking locks.',
        durationMinutes: 15,
        pricePaise: 31500,
        ratePerMinPaise: 2100,
      },
      null,
    );
    createdServiceIds.push(consult.id);

    // Purchase original pooja order
    const originalOrder = await astrology.createPoojaOrder(customerId, {
      serviceId: pooja.id,
      sankalpName: 'Test Seeker',
      preferredDate: '2026-12-30',
      idempotencyKey: `pooja_orig_${randomUUID()}`,
    });
    expect(originalOrder.amountPaise).toBe(150000);

    // Simulate Redis failure during disable by leaving stale active cache entry behind
    await redis.setJson('services:list:POOJA', [pooja], 120);
    const brokenRedis = {
      del: vi.fn(async () => undefined),
      getJson: redis.getJson.bind(redis),
      setJson: redis.setJson.bind(redis),
    } as unknown as RedisService;
    const resilientCatalog = new ServiceCatalogService(db, brokenRedis);

    // Reprice & disable in PostgreSQL
    await resilientCatalog.upsertService(
      adminId,
      {
        slug,
        name: 'Authoritative Pooja',
        category: ServiceCategory.POOJA,
        description: 'Used to verify authoritative PostgreSQL purchase checks.',
        durationMinutes: 60,
        pricePaise: 250000,
      },
      null,
    );
    await resilientCatalog.toggleService(adminId, pooja.id, null);
    await resilientCatalog.toggleService(adminId, consult.id, null);

    // Historical order keeps original price
    const reloadedOrder = await db.poojaOrder.findUniqueOrThrow({ where: { id: originalOrder.id } });
    expect(reloadedOrder.amountPaise).toBe(150000);

    // New purchases blocked even though Redis still contains the stale active pooja
    expect(await redis.getJson('services:list:POOJA')).not.toBeNull();
    await expect(
      astrology.createPoojaOrder(customerId, {
        serviceId: pooja.id,
        sankalpName: 'Test Seeker',
        preferredDate: '2026-12-31',
        idempotencyKey: `pooja_blocked_${randomUUID()}`,
      }),
    ).rejects.toMatchObject({ status: 404, response: { code: 'POOJA_NOT_FOUND' } });

    await expect(
      bookings.createBooking(customerId, {
        serviceId: consult.id,
        format: ConsultationFormat.CHAT,
        topic: 'Blocked disabled consultation',
        isInstant: true,
      }),
    ).rejects.toMatchObject({ status: 404, response: { code: 'SERVICE_NOT_FOUND' } });

    // Re-activating makes new pooja purchase succeed at updated price (250000)
    await catalog.toggleService(adminId, pooja.id, null);
    const updatedOrder = await astrology.createPoojaOrder(customerId, {
      serviceId: pooja.id,
      sankalpName: 'Test Seeker',
      preferredDate: '2026-12-31',
      idempotencyKey: `pooja_new_${randomUUID()}`,
    });
    expect(updatedOrder.amountPaise).toBe(250000);
  });

  it('serializes concurrent service edits cleanly', async () => {
    const created = await catalog.upsertService(
      adminId,
      {
        slug,
        name: 'Concurrent Service',
        category: ServiceCategory.POOJA,
        description: 'Concurrent update test offering.',
        durationMinutes: 60,
        pricePaise: 100000,
      },
      null,
    );
    createdServiceIds.push(created.id);

    const otherDb = new PrismaService();
    const otherCatalog = new ServiceCatalogService(otherDb, redis);
    try {
      await Promise.all([
        catalog.upsertService(
          adminId,
          {
            slug,
            name: 'Concurrent Service A',
            category: ServiceCategory.POOJA,
            description: 'Concurrent update test offering.',
            durationMinutes: 60,
            pricePaise: 120000,
          },
          '10.0.0.1',
        ),
        otherCatalog.toggleService(adminId, created.id, '10.0.0.2'),
      ]);

      const reloaded = await db.service.findUniqueOrThrow({ where: { id: created.id } });
      expect(reloaded.isActive).toBe(false);
      expect(reloaded.pricePaise).toBe(120000);
    } finally {
      await otherDb.$disconnect();
    }
  });
});
