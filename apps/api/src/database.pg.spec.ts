import { execFileSync } from 'child_process';
import { randomUUID } from 'crypto';
import path from 'path';
import { PrismaClient, ServiceCategory, UserRole } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const API_ROOT = path.resolve(__dirname, '..');

async function expectConstraintFailure(
  action: () => Promise<unknown>,
  expectedPattern: RegExp,
): Promise<void> {
  let caught: unknown;
  try {
    await action();
  } catch (err) {
    caught = err;
  }

  expect(caught, 'Expected PostgreSQL constraint error but query succeeded').toBeDefined();
  const errorObj = caught as { code?: unknown; meta?: { code?: unknown; message?: unknown }; message?: unknown };
  const details = [
    String(errorObj.code ?? ''),
    String(errorObj.meta?.code ?? ''),
    String(errorObj.meta?.message ?? ''),
    String(errorObj.message ?? ''),
  ].join(' ');
  expect(details).toMatch(expectedPattern);
}

describe('Phase 2A.1 Real PostgreSQL Migration, Seed & Safety Constraint Suite', () => {
  const prisma = new PrismaClient();
  const runTag = `pgtest_${Date.now()}_${randomUUID().slice(0, 8)}`;

  let customerRoleId = '';
  let astrologerRoleId = '';
  let consultationServiceId = '';
  let poojaServiceId = '';
  let dossierServiceId = '';

  let testCustomerId = '';
  let testAstrologerUserAId = '';
  let testAstrologerUserBId = '';
  let testAstrologerAId = '';
  let testAstrologerBId = '';

  beforeAll(async () => {
    if (process.env.SKIP_DB_CONNECT === 'true' || !process.env.DATABASE_URL) {
      throw new Error(
        'Real PostgreSQL tests require SKIP_DB_CONNECT !== "true" and a reachable DATABASE_URL.',
      );
    }

    await prisma.$queryRaw`SELECT 1`;

    const customerRole = await prisma.role.findUniqueOrThrow({ where: { code: UserRole.CUSTOMER } });
    const astrologerRole = await prisma.role.findUniqueOrThrow({ where: { code: UserRole.ASTROLOGER } });
    customerRoleId = customerRole.id;
    astrologerRoleId = astrologerRole.id;

    const consultationSvc = await prisma.service.findFirstOrThrow({
      where: { category: ServiceCategory.CONSULTATION },
    });
    const poojaSvc = await prisma.service.findFirstOrThrow({
      where: { category: ServiceCategory.POOJA },
    });
    const dossierSvc = await prisma.service.findFirstOrThrow({
      where: { category: ServiceCategory.DOSSIER },
    });
    consultationServiceId = consultationSvc.id;
    poojaServiceId = poojaSvc.id;
    dossierServiceId = dossierSvc.id;

    const customer = await prisma.user.create({
      data: {
        roleId: customerRoleId,
        fullName: `${runTag} Seeker`,
        email: `${runTag}_seeker@test.astrodev.in`,
        wallet: { create: { balancePaise: 50000, lockedPaise: 0 } },
      },
    });
    testCustomerId = customer.id;

    const astroUserA = await prisma.user.create({
      data: {
        roleId: astrologerRoleId,
        fullName: `${runTag} Acharya A`,
        email: `${runTag}_astro_a@test.astrodev.in`,
      },
    });
    const astroUserB = await prisma.user.create({
      data: {
        roleId: astrologerRoleId,
        fullName: `${runTag} Acharya B`,
        email: `${runTag}_astro_b@test.astrodev.in`,
      },
    });
    testAstrologerUserAId = astroUserA.id;
    testAstrologerUserBId = astroUserB.id;

    const astroA = await prisma.astrologer.create({
      data: {
        userId: testAstrologerUserAId,
        displayName: `${runTag} Acharya A`,
        slug: `${runTag}-acharya-a`,
        title: 'Test Acharya',
        lineage: 'Kashi Test Lineage',
        bio: 'Real PostgreSQL constraint integration test astrologer.',
        experienceYears: 10,
        languages: ['English', 'Hindi'],
        specializations: ['Vedic Jyotish'],
        chatRatePaisePerMin: 2100,
        audioRatePaisePerMin: 3100,
        videoRatePaisePerMin: 4100,
      },
    });
    const astroB = await prisma.astrologer.create({
      data: {
        userId: testAstrologerUserBId,
        displayName: `${runTag} Acharya B`,
        slug: `${runTag}-acharya-b`,
        title: 'Test Acharya B',
        lineage: 'Kashi Test Lineage',
        bio: 'Secondary PostgreSQL constraint integration test astrologer.',
        experienceYears: 12,
        languages: ['English'],
        specializations: ['Kundli Matching'],
        chatRatePaisePerMin: 2100,
        audioRatePaisePerMin: 3100,
        videoRatePaisePerMin: 4100,
      },
    });
    testAstrologerAId = astroA.id;
    testAstrologerBId = astroB.id;
  }, 30_000);

  afterAll(async () => {
    if (testCustomerId || testAstrologerAId || testAstrologerBId) {
      await prisma.review.deleteMany({ where: { userId: testCustomerId } });
      await prisma.supportTicket.deleteMany({ where: { userId: testCustomerId } });
      await prisma.dossierOrder.deleteMany({ where: { userId: testCustomerId } });
      await prisma.poojaOrder.deleteMany({ where: { userId: testCustomerId } });
      await prisma.refund.deleteMany({ where: { userId: testCustomerId } });
      await prisma.autoRechargeConfig.deleteMany({ where: { userId: testCustomerId } });
      await prisma.notification.deleteMany({ where: { userId: testCustomerId } });
      await prisma.notificationBroadcast.deleteMany({ where: { createdBy: testCustomerId } });
      await prisma.astrologerPayout.deleteMany({
        where: { astrologerId: { in: [testAstrologerAId, testAstrologerBId].filter(Boolean) } },
      });
      await prisma.bookingSlot.deleteMany({
        where: { astrologerId: { in: [testAstrologerAId, testAstrologerBId].filter(Boolean) } },
      });
      await prisma.booking.deleteMany({ where: { userId: testCustomerId } });
      await prisma.wallet.deleteMany({ where: { userId: testCustomerId } });
      await prisma.astrologer.deleteMany({
        where: { id: { in: [testAstrologerAId, testAstrologerBId].filter(Boolean) } },
      });
      await prisma.user.deleteMany({
        where: { id: { in: [testCustomerId, testAstrologerUserAId, testAstrologerUserBId].filter(Boolean) } },
      });
    }
    await prisma.$disconnect();
  }, 30_000);

  it('has clean applied baseline migration, btree_gist extension, and constraints in PostgreSQL', async () => {
    const migrations = await prisma.$queryRaw<
      Array<{ migration_name: string; finished_at: Date | null; rolled_back_at: Date | null }>
    >`
      SELECT migration_name, finished_at, rolled_back_at
      FROM _prisma_migrations
      WHERE migration_name = '20261207180000_init'
    `;
    expect(migrations).toHaveLength(1);
    const baselineMigration = migrations[0];
    if (!baselineMigration) {
      throw new Error('Expected baseline migration 20261207180000_init in _prisma_migrations');
    }
    expect(baselineMigration.finished_at).not.toBeNull();
    expect(baselineMigration.rolled_back_at).toBeNull();

    const tables = await prisma.$queryRaw<Array<{ table_name: string }>>`
      SELECT table_name
      FROM information_schema.tables
      WHERE table_schema = current_schema()
        AND table_type = 'BASE TABLE'
    `;
    const tableNames = tables.map((t) => t.table_name);
    for (const expected of [
      'auto_recharge_configs',
      'support_tickets',
      'astrologer_payouts',
      'platform_settings',
      'notification_broadcasts',
      'dossier_orders',
      'promo_codes',
      'booking_slots',
      'wallets',
    ]) {
      expect(tableNames).toContain(expected);
    }

    const extensions = await prisma.$queryRaw<Array<{ extname: string }>>`
      SELECT extname FROM pg_extension WHERE extname = 'btree_gist'
    `;
    expect(extensions).toHaveLength(1);

    const constraints = await prisma.$queryRaw<Array<{ conname: string; contype: string }>>`
      SELECT conname, contype::text AS contype
      FROM pg_constraint
      WHERE conname IN (
        'booking_slots_valid_range_check',
        'booking_slots_no_overlap_excl',
        'wallets_balance_non_negative_check',
        'wallets_locked_non_negative_check',
        'wallets_locked_lte_balance_check'
      )
    `;
    expect(constraints).toHaveLength(5);
  });

  it('is idempotent under repeat prisma migrate deploy and repeat seed execution', async () => {
    const migrateOut = execFileSync('bunx', ['prisma', 'migrate', 'deploy'], {
      cwd: API_ROOT,
      env: process.env,
      encoding: 'utf8',
    });
    expect(migrateOut).toContain('No pending migrations to apply');

    const countSnapshot = () =>
      Promise.all([
        prisma.role.count(),
        prisma.user.count(),
        prisma.astrologer.count(),
        prisma.astrologerAvailability.count(),
        prisma.review.count(),
        prisma.walletTransaction.count(),
        prisma.service.count({ where: { category: ServiceCategory.POOJA } }),
        prisma.service.count({ where: { category: ServiceCategory.DOSSIER } }),
        prisma.platformSetting.count(),
        prisma.promoCode.count(),
      ]);

    const beforeCounts = await countSnapshot();

    execFileSync('bun', ['run', 'db:seed'], { cwd: API_ROOT, env: process.env, encoding: 'utf8' });
    execFileSync('bun', ['run', 'db:seed'], { cwd: API_ROOT, env: process.env, encoding: 'utf8' });

    const afterCounts = await countSnapshot();

    expect(afterCounts[0]).toBe(3); // roles
    expect(afterCounts[6]).toBe(6); // POOJA services
    expect(afterCounts[7]).toBe(3); // DOSSIER services
    expect(afterCounts[8]).toBe(1); // global PlatformSetting
    expect(afterCounts[9]).toBeGreaterThanOrEqual(2); // WELCOME100 & VEDIC150
    expect(afterCounts).toEqual(beforeCounts);
  }, 30_000);

  it('enforces foreign-key integrity across core and Phase 2A.1 tables', async () => {
    await expectConstraintFailure(
      () =>
        prisma.booking.create({
          data: {
            bookingCode: `${runTag}-bad-fk`,
            userId: 'nonexistent_user_id',
            astrologerId: testAstrologerAId,
            serviceId: consultationServiceId,
            format: 'CHAT',
            topic: 'FK Test',
            scheduledStartAt: new Date('2030-01-01T10:00:00.000Z'),
            scheduledEndAt: new Date('2030-01-01T10:30:00.000Z'),
            estimatedPaise: 63000,
          },
        }),
      /P2003|23503|foreign key/i,
    );

    await expectConstraintFailure(
      () =>
        prisma.astrologerPayout.create({
          data: {
            payoutCode: `${runTag}-bad-payout-fk`,
            astrologerId: 'nonexistent_astrologer_id',
            amountPaise: 100000,
            commissionPaise: 20000,
            netAmountPaise: 80000,
            bankLabel: 'HDFC ****1234',
          },
        }),
      /P2003|23503|foreign key/i,
    );

    await expectConstraintFailure(
      () =>
        prisma.dossierOrder.create({
          data: {
            orderCode: `${runTag}-bad-dossier-fk`,
            userId: testCustomerId,
            serviceId: 'nonexistent_service_id',
            subjectName: 'Test Subject',
            birthSnapshot: { birthDate: '1995-05-15' },
            amountPaise: 49900,
          },
        }),
      /P2003|23503|foreign key/i,
    );
  });

  it('enforces booking_slots PostgreSQL exclusion & range constraints across overlap, adjacent, multi-astrologer, and released scenarios', async () => {
    const t = (iso: string) => new Date(iso);

    // 1. Primary reservation: Astrologer A 10:00-10:30 UTC
    await prisma.bookingSlot.create({
      data: {
        astrologerId: testAstrologerAId,
        slotStartUtc: t('2030-05-01T10:00:00.000Z'),
        slotEndUtc: t('2030-05-01T10:30:00.000Z'),
        isReserved: true,
      },
    });

    // 2. Same astrologer + overlapping interval 10:15-10:45 UTC MUST fail with exclusion constraint
    await expectConstraintFailure(
      () =>
        prisma.bookingSlot.create({
          data: {
            astrologerId: testAstrologerAId,
            slotStartUtc: t('2030-05-01T10:15:00.000Z'),
            slotEndUtc: t('2030-05-01T10:45:00.000Z'),
            isReserved: true,
          },
        }),
      /booking_slots_no_overlap_excl|23P01|exclusion/i,
    );

    // 3. Same astrologer + inverted range MUST fail CHECK constraint
    await expectConstraintFailure(
      () =>
        prisma.bookingSlot.create({
          data: {
            astrologerId: testAstrologerAId,
            slotStartUtc: t('2030-05-01T15:30:00.000Z'),
            slotEndUtc: t('2030-05-01T15:00:00.000Z'),
            isReserved: true,
          },
        }),
      /booking_slots_valid_range_check|23514|range lower bound/i,
    );

    // 4. Same astrologer + adjacent non-overlapping interval 10:30-11:00 UTC MUST succeed
    const adjacent = await prisma.bookingSlot.create({
      data: {
        astrologerId: testAstrologerAId,
        slotStartUtc: t('2030-05-01T10:30:00.000Z'),
        slotEndUtc: t('2030-05-01T11:00:00.000Z'),
        isReserved: true,
      },
    });
    expect(adjacent.isReserved).toBe(true);

    // 5. Different astrologer (Astrologer B) at the exact same interval 10:00-10:30 UTC MUST succeed
    const otherAstro = await prisma.bookingSlot.create({
      data: {
        astrologerId: testAstrologerBId,
        slotStartUtc: t('2030-05-01T10:00:00.000Z'),
        slotEndUtc: t('2030-05-01T10:30:00.000Z'),
        isReserved: true,
      },
    });
    expect(otherAstro.astrologerId).toBe(testAstrologerBId);

    // 6. Released slot (is_reserved = false) MUST NOT block a new overlapping reservation
    const releasedSlot = await prisma.bookingSlot.create({
      data: {
        astrologerId: testAstrologerAId,
        slotStartUtc: t('2030-05-01T12:00:00.000Z'),
        slotEndUtc: t('2030-05-01T12:30:00.000Z'),
        isReserved: true,
      },
    });
    await prisma.bookingSlot.update({
      where: { id: releasedSlot.id },
      data: { isReserved: false, bookingId: null },
    });

    const replacement = await prisma.bookingSlot.create({
      data: {
        astrologerId: testAstrologerAId,
        slotStartUtc: t('2030-05-01T12:15:00.000Z'),
        slotEndUtc: t('2030-05-01T12:45:00.000Z'),
        isReserved: true,
      },
    });
    expect(replacement.isReserved).toBe(true);

    // 7. Concurrent overlapping reservation attempts for same astrologer: at most 1 succeeds
    const concurrentResults = await Promise.allSettled([
      prisma.bookingSlot.create({
        data: {
          astrologerId: testAstrologerAId,
          slotStartUtc: t('2030-05-01T14:00:00.000Z'),
          slotEndUtc: t('2030-05-01T14:30:00.000Z'),
          isReserved: true,
        },
      }),
      prisma.bookingSlot.create({
        data: {
          astrologerId: testAstrologerAId,
          slotStartUtc: t('2030-05-01T14:15:00.000Z'),
          slotEndUtc: t('2030-05-01T14:45:00.000Z'),
          isReserved: true,
        },
      }),
    ]);
    const fulfilledCount = concurrentResults.filter((r) => r.status === 'fulfilled').length;
    const rejectedCount = concurrentResults.filter((r) => r.status === 'rejected').length;
    expect(fulfilledCount).toBe(1);
    expect(rejectedCount).toBe(1);
  });

  it('enforces wallet CHECK constraints rejecting negative balance, negative locked, and locked > balance', async () => {
    await expectConstraintFailure(
      () =>
        prisma.$executeRaw`
          UPDATE wallets SET balance_paise = -1 WHERE user_id = ${testCustomerId}
        `,
      /wallets_balance_non_negative_check|23514/i,
    );

    await expectConstraintFailure(
      () =>
        prisma.$executeRaw`
          UPDATE wallets SET locked_paise = -1 WHERE user_id = ${testCustomerId}
        `,
      /wallets_locked_non_negative_check|23514/i,
    );

    await expectConstraintFailure(
      () =>
        prisma.$executeRaw`
          UPDATE wallets SET locked_paise = balance_paise + 1 WHERE user_id = ${testCustomerId}
        `,
      /wallets_locked_lte_balance_check|23514/i,
    );

    // Equal locked_paise == balance_paise is valid and allowed
    await prisma.$executeRaw`
      UPDATE wallets SET locked_paise = balance_paise WHERE user_id = ${testCustomerId}
    `;
    const wallet = await prisma.wallet.findUniqueOrThrow({ where: { userId: testCustomerId } });
    expect(wallet.lockedPaise).toBe(wallet.balancePaise);

    // Restore unlocked balance cleanly
    await prisma.$executeRaw`
      UPDATE wallets SET locked_paise = 0 WHERE user_id = ${testCustomerId}
    `;
  });

  it('enforces idempotency uniqueness and review booking uniqueness (while permitting NULL bookingId reviews)', async () => {
    await prisma.poojaOrder.create({
      data: {
        orderCode: `${runTag}-POO-1`,
        userId: testCustomerId,
        serviceId: poojaServiceId,
        sankalpName: 'Test Sankalp',
        preferredDate: '2030-06-01',
        amountPaise: 510000,
        idempotencyKey: `${runTag}_pooja_key`,
      },
    });

    await expectConstraintFailure(
      () =>
        prisma.poojaOrder.create({
          data: {
            orderCode: `${runTag}-POO-2`,
            userId: testCustomerId,
            serviceId: poojaServiceId,
            sankalpName: 'Duplicate Sankalp',
            preferredDate: '2030-06-01',
            amountPaise: 510000,
            idempotencyKey: `${runTag}_pooja_key`,
          },
        }),
      /P2002|23505|unique/i,
    );

    await prisma.dossierOrder.create({
      data: {
        orderCode: `${runTag}-DOS-1`,
        userId: testCustomerId,
        serviceId: dossierServiceId,
        subjectName: 'Test Subject',
        birthSnapshot: { birthDate: '1994-03-11', birthPlace: 'Varanasi' },
        amountPaise: 49900,
        idempotencyKey: `${runTag}_dossier_key`,
      },
    });

    await expectConstraintFailure(
      () =>
        prisma.dossierOrder.create({
          data: {
            orderCode: `${runTag}-DOS-2`,
            userId: testCustomerId,
            serviceId: dossierServiceId,
            subjectName: 'Test Subject',
            birthSnapshot: { birthDate: '1994-03-11', birthPlace: 'Varanasi' },
            amountPaise: 49900,
            idempotencyKey: `${runTag}_dossier_key`,
          },
        }),
      /P2002|23505|unique/i,
    );

    const booking = await prisma.booking.create({
      data: {
        bookingCode: `${runTag}-BK-1`,
        userId: testCustomerId,
        astrologerId: testAstrologerAId,
        serviceId: consultationServiceId,
        format: 'CHAT',
        topic: 'Review Uniqueness Test',
        scheduledStartAt: new Date('2030-07-01T10:00:00.000Z'),
        scheduledEndAt: new Date('2030-07-01T10:30:00.000Z'),
        estimatedPaise: 63000,
        holdPaise: 63000,
      },
    });

    await prisma.review.create({
      data: {
        userId: testCustomerId,
        bookingId: booking.id,
        rating: 5,
        topic: 'Career',
        comment: 'First verified booking review.',
      },
    });

    await expectConstraintFailure(
      () =>
        prisma.review.create({
          data: {
            userId: testCustomerId,
            bookingId: booking.id,
            rating: 4,
            topic: 'Career',
            comment: 'Duplicate booking review must fail.',
          },
        }),
      /P2002|23505|unique/i,
    );

    // PostgreSQL treats NULL booking_id values as distinct, so multiple general reviews remain valid
    await prisma.review.createMany({
      data: [
        {
          userId: testCustomerId,
          rating: 5,
          topic: 'Kundli',
          comment: 'General review 1.',
        },
        {
          userId: testCustomerId,
          rating: 5,
          topic: 'Horoscope',
          comment: 'General review 2.',
        },
      ],
    });
  });
});
