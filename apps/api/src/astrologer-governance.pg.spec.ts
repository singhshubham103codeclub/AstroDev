import 'reflect-metadata';
import { randomUUID } from 'crypto';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AstrologerVerificationStatus,
  BookingStatus,
  ConsultationFormat,
  PayoutStatus,
  UserRole,
} from '@astrodev/types';
import { PrismaService } from './database/prisma.service';
import { RedisService } from './database/redis.service';
import {
  HmacPaymentGatewayAdapter,
  RtcMediaAdapter,
} from './integrations/adapters/default-providers.adapter';
import type { JobsService } from './jobs/jobs.module';
import { AstrologerGovernanceService } from './modules/admin/astrologer-governance.service';
import { AstrologerPanelController } from './modules/astrologer-panel/astrologer-panel.module';
import { BookingsService } from './modules/bookings/bookings.service';
import { ConsultationsService } from './modules/consultations/consultations.service';
import { earnings } from './modules/payouts/earnings';
import { PayoutsService } from './modules/payouts/payouts.service';
import { AvailabilityService } from './modules/services/availability.service';
import { ServicesController } from './modules/services/services.module';
import { WalletService } from './modules/wallet/wallet.service';

describe('Astrologer governance in PostgreSQL', () => {
  const db = new PrismaService();
  const redis = new RedisService();
  const jobs = { enqueueNotification: async () => undefined } as unknown as JobsService;
  const wallet = new WalletService(db, jobs, new HmacPaymentGatewayAdapter());
  const availability = new AvailabilityService(db);
  const bookings = new BookingsService(db, jobs, wallet, availability);
  const sessions = new ConsultationsService(db, wallet, new RtcMediaAdapter());
  const payouts = new PayoutsService(db);
  const catalog = new ServicesController(db, redis, availability);
  const panel = new AstrologerPanelController(db, availability, sessions, payouts, redis);
  const governance = new AstrologerGovernanceService(db, redis);

  const adminId = randomUUID();
  const astrologerUserId = randomUUID();
  const customerId = randomUUID();
  const slug = `ast-${randomUUID().slice(0, 12)}`;
  const ids = [adminId, astrologerUserId, customerId];
  let astrologerId = '';
  let serviceId = '';
  let walletId = '';

  const futureSlotIso = () => {
    const now = new Date();
    const tomorrow = new Date(now.getTime() + 48 * 3600_000);
    // Pick 10:00 IST (04:30 UTC) which sits inside the default 09:00-21:00 IST window.
    tomorrow.setUTCHours(4, 30, 0, 0);
    return tomorrow.toISOString();
  };

  beforeEach(async () => {
    if (!process.env.DATABASE_URL || process.env.SKIP_DB_CONNECT === 'true') {
      throw new Error('Requires isolated database');
    }

    serviceId = (
      await db.service.findFirstOrThrow({
        where: { slug: 'audio-consultation', isActive: true },
      })
    ).id;

    for (const [id, code] of [
      [adminId, UserRole.ADMIN],
      [astrologerUserId, UserRole.ASTROLOGER],
      [customerId, UserRole.CUSTOMER],
    ] as const) {
      await db.user.create({
        data: { id, fullName: `Test ${code}`, role: { connect: { code } } },
      });
    }

    walletId = (await db.wallet.create({ data: { userId: customerId, balancePaise: 500_000 } })).id;
    const created = await db.astrologer.create({
      data: {
        userId: astrologerUserId,
        slug,
        displayName: 'Acharya Governance Test',
        title: 'Jyotish Scholar',
        lineage: 'Kashi Lineage',
        bio: 'Initial biography for astrologer governance integration testing.',
        experienceYears: 12,
        languages: ['English', 'Hindi'],
        specializations: ['Vedic Jyotish'],
        chatRatePaisePerMin: 2100,
        audioRatePaisePerMin: 3100,
        videoRatePaisePerMin: 4100,
        isOnline: true,
        verifiedStatus: AstrologerVerificationStatus.VERIFIED,
      },
    });
    astrologerId = created.id;
  });

  afterEach(async () => {
    await db.adminAuditLog.deleteMany({ where: { actorId: adminId } });
    await db.notification.deleteMany({ where: { userId: { in: ids } } });
    await db.astrologerPayout.deleteMany({ where: { astrologerId } });
    await db.walletTransaction.deleteMany({ where: { userId: customerId } });
    await db.payment.deleteMany({ where: { userId: customerId } });
    await db.wallet.deleteMany({ where: { userId: customerId } });
    await db.bookingSlot.deleteMany({ where: { astrologerId } });
    await db.consultationSession.deleteMany({ where: { astrologerId } });
    await db.booking.deleteMany({ where: { astrologerId } });
    await db.astrologer.deleteMany({ where: { id: astrologerId } });
    await db.user.deleteMany({ where: { id: { in: ids } } });
  });

  afterAll(async () => {
    await redis.onModuleDestroy();
    await db.$disconnect();
  });

  it('persists updates by CUID and slug, writes accurate audit diff, and avoids duplicate no-op logs', async () => {
    const bySlug = await governance.updateAstrologer(
      adminId,
      slug,
      {
        displayName: 'Acharya Updated Name',
        chatRatePaisePerMin: 2150,
        languages: ['English', 'Hindi', 'Sanskrit'],
      },
      '203.0.113.10',
    );
    expect(bySlug.displayName).toBe('Acharya Updated Name');
    expect(bySlug.chatRatePaisePerMin).toBe(2150);
    expect(bySlug.audioRatePaisePerMin).toBe(3100);

    // Repeat identical update via CUID -> no new audit row
    const repeated = await governance.updateAstrologer(
      adminId,
      astrologerId,
      {
        displayName: 'Acharya Updated Name',
        chatRatePaisePerMin: 2150,
        languages: ['English', 'Hindi', 'Sanskrit'],
      },
      '203.0.113.10',
    );
    expect(repeated.id).toBe(astrologerId);

    const logs = await db.adminAuditLog.findMany({
      where: { entityType: 'ASTROLOGER', entityId: astrologerId },
      orderBy: { createdAt: 'asc' },
    });
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({
      actorId: adminId,
      action: 'ASTROLOGER_UPDATED',
      entityType: 'ASTROLOGER',
      entityId: astrologerId,
      ipAddress: '203.0.113.10',
      beforeJson: {
        displayName: 'Acharya Governance Test',
        chatRatePaisePerMin: 2100,
        languages: ['English', 'Hindi'],
      },
      afterJson: {
        displayName: 'Acharya Updated Name',
        chatRatePaisePerMin: 2150,
        languages: ['English', 'Hindi', 'Sanskrit'],
        changedFields: ['displayName', 'languages', 'chatRatePaisePerMin'],
      },
    });

    // Panel overview reflects persisted changes immediately
    const overview = await panel.overview({ sub: astrologerUserId, role: UserRole.ASTROLOGER });
    expect(overview.astrologer.displayName).toBe('Acharya Updated Name');
    expect(overview.astrologer.chatRatePaisePerMin).toBe(2150);
  });

  it('rolls back astrologer changes and skips cache invalidation when audit creation fails', async () => {
    const primary = await db.astrologer.findUniqueOrThrow({
      where: { slug: 'acharya-dev-sharma' },
    });
    const delSpy = vi.spyOn(redis, 'del');

    const failingTx = {
      $queryRaw: db.$queryRaw.bind(db),
      astrologer: db.astrologer,
      adminAuditLog: {
        create: async () => {
          throw new Error('forced audit failure');
        },
      },
    };
    const faultyPrisma = {
      $transaction: async <T>(fn: (tx: typeof failingTx) => Promise<T>) =>
        db.$transaction(async (realTx) =>
          fn({
            $queryRaw: realTx.$queryRaw.bind(realTx),
            astrologer: realTx.astrologer,
            adminAuditLog: {
              create: async () => {
                throw new Error('forced audit failure');
              },
            },
          }),
        ),
    } as unknown as PrismaService;

    const faultySvc = new AstrologerGovernanceService(faultyPrisma, redis);
    await expect(
      faultySvc.updateAstrologer(
        adminId,
        primary.id,
        { displayName: 'Should Rollback' },
        '198.51.100.1',
      ),
    ).rejects.toThrow('forced audit failure');

    const reloaded = await db.astrologer.findUniqueOrThrow({ where: { id: primary.id } });
    expect(reloaded.displayName).toBe(primary.displayName);
    expect(delSpy).not.toHaveBeenCalled();
    delSpy.mockRestore();
  });

  it('serializes concurrent updates without losing either change', async () => {
    const otherDb = new PrismaService();
    const otherSvc = new AstrologerGovernanceService(otherDb, redis);
    try {
      await Promise.all([
        governance.updateAstrologer(adminId, astrologerId, { chatRatePaisePerMin: 2650 }, '10.0.0.1'),
        otherSvc.updateAstrologer(adminId, astrologerId, { videoRatePaisePerMin: 5225 }, '10.0.0.2'),
      ]);

      const persisted = await db.astrologer.findUniqueOrThrow({ where: { id: astrologerId } });
      expect(persisted.chatRatePaisePerMin).toBe(2650);
      expect(persisted.videoRatePaisePerMin).toBe(5225);

      const logs = await db.adminAuditLog.findMany({
        where: { entityType: 'ASTROLOGER', entityId: astrologerId },
      });
      expect(logs).toHaveLength(2);
    } finally {
      await otherDb.$disconnect();
    }
  });

  it('enforces REVIEW and offline booking rules while preserving existing bookings, payments, payouts and earnings', async () => {
    // 1. Seed a historical completed consultation, payment, and payout record
    const existingBooking = await bookings.createBooking(customerId, {
      serviceId,
      astrologerId,
      format: ConsultationFormat.AUDIO,
      topic: 'Existing confirmed booking',
      isInstant: true,
    });
    expect(existingBooking.holdPaise).toBe(15500);
    expect(existingBooking.session?.ratePaisePerMin).toBe(3100);

    const payment = await db.payment.create({
      data: {
        userId: customerId,
        provider: 'RAZORPAY',
        gatewayOrderId: `ord_${randomUUID().slice(0, 12)}`,
        amountPaise: 50000,
        status: 'CAPTURED',
        idempotencyKey: `pay_${randomUUID()}`,
      },
    });
    const completedBooking = await db.booking.create({
      data: {
        bookingCode: `CMP-${randomUUID().slice(0, 8)}`,
        userId: customerId,
        astrologerId,
        serviceId,
        format: ConsultationFormat.AUDIO,
        topic: 'Completed historical session',
        status: BookingStatus.COMPLETED,
        scheduledStartAt: new Date(Date.now() - 3600_000),
        scheduledEndAt: new Date(Date.now() - 3000_000),
        estimatedPaise: 31000,
        session: {
          create: {
            astrologerId,
            format: ConsultationFormat.AUDIO,
            status: 'COMPLETED',
            roomId: `room_${randomUUID()}`,
            ratePaisePerMin: 3100,
            startedAt: new Date(Date.now() - 3600_000),
            endedAt: new Date(Date.now() - 3000_000),
            billedSeconds: 600,
            totalChargedPaise: 31000,
            commissionPercent: 20,
          },
        },
      },
      include: { session: true },
    });
    await db.walletTransaction.create({
      data: {
        walletId,
        userId: customerId,
        type: 'CONSULTATION_DEBIT',
        amountPaise: -31000,
        balanceAfterPaise: 469000,
        referenceType: 'CONSULTATION_SESSION',
        referenceId: completedBooking.session!.id,
        description: 'Historical debit',
      },
    });
    const payout = await db.astrologerPayout.create({
      data: {
        payoutCode: `PAY-${randomUUID().slice(0, 8)}`,
        astrologerId,
        amountPaise: 10000,
        commissionPaise: 0,
        netAmountPaise: 10000,
        bankLabel: 'HDFC ****1234',
        status: PayoutStatus.SETTLED,
        gatewayReference: `UTR${randomUUID().slice(0, 8).toUpperCase()}`,
      },
    });
    const earningsBefore = await earnings(db, astrologerId);

    // 2. Admin updates pricing -> new bookings use new rate; existing records stay untouched
    await governance.updateAstrologer(adminId, astrologerId, { audioRatePaisePerMin: 5050 }, null);
    const newerBooking = await bookings.createBooking(customerId, {
      serviceId,
      astrologerId,
      format: ConsultationFormat.AUDIO,
      topic: 'New booking at updated rate',
      isInstant: true,
    });
    expect(newerBooking.holdPaise).toBe(25250);
    expect(newerBooking.session?.ratePaisePerMin).toBe(5050);

    const existingReloaded = await db.booking.findUniqueOrThrow({
      where: { id: existingBooking.id },
      include: { session: true },
    });
    expect(existingReloaded.holdPaise).toBe(15500);
    expect(existingReloaded.session!.ratePaisePerMin).toBe(3100);
    expect((await db.payment.findUniqueOrThrow({ where: { id: payment.id } })).amountPaise).toBe(50000);
    expect((await db.astrologerPayout.findUniqueOrThrow({ where: { id: payout.id } })).netAmountPaise).toBe(10000);
    expect((await earnings(db, astrologerId)).totalEarnedPaise).toBe(earningsBefore.totalEarnedPaise);

    // 3. Set offline -> instant booking rejected, scheduled booking still allowed
    await governance.updateAstrologer(adminId, astrologerId, { isOnline: false }, null);
    await expect(
      bookings.createBooking(customerId, {
        serviceId,
        astrologerId,
        format: ConsultationFormat.AUDIO,
        topic: 'Instant while offline',
        isInstant: true,
      }),
    ).rejects.toMatchObject({ status: 400, response: { code: 'ASTROLOGER_OFFLINE' } });

    const scheduled = await bookings.createBooking(customerId, {
      serviceId,
      astrologerId,
      format: ConsultationFormat.AUDIO,
      topic: 'Scheduled while offline',
      isInstant: false,
      slotStartIso: futureSlotIso(),
    });
    expect(scheduled.status).toBe(BookingStatus.CONFIRMED);

    // 4. Set REVIEW -> new instant & scheduled bookings rejected, existing confirmed booking untouched
    await governance.updateAstrologer(
      adminId,
      astrologerId,
      { isOnline: true, verifiedStatus: AstrologerVerificationStatus.REVIEW },
      null,
    );
    await expect(
      bookings.createBooking(customerId, {
        serviceId,
        astrologerId,
        format: ConsultationFormat.AUDIO,
        topic: 'Instant while in review',
        isInstant: true,
      }),
    ).rejects.toMatchObject({ status: 400, response: { code: 'ASTROLOGER_UNAVAILABLE' } });

    await expect(
      bookings.createBooking(customerId, {
        serviceId,
        astrologerId,
        format: ConsultationFormat.AUDIO,
        topic: 'Scheduled while in review',
        isInstant: false,
        slotStartIso: new Date(Date.parse(futureSlotIso()) + 3600_000).toISOString(),
      }),
    ).rejects.toMatchObject({ status: 400, response: { code: 'ASTROLOGER_UNAVAILABLE' } });

    expect((await db.booking.findUniqueOrThrow({ where: { id: existingBooking.id } })).status).toBe(
      BookingStatus.CONFIRMED,
    );
  });

  it('invalidates Redis catalog cache on primary astrologer update and reflects live profile/services', async () => {
    const primary = await db.astrologer.findUniqueOrThrow({
      where: { slug: 'acharya-dev-sharma' },
    });
    const chatService = await db.service.findUniqueOrThrow({
      where: { slug: 'chat-consultation' },
    });
    const originalRate = primary.chatRatePaisePerMin;

    try {
      await redis.setJson('astrologer:primary', { stale: true }, 60);
      await redis.setJson('services:list:all', [chatService], 60);
      await redis.setJson('services:list:CONSULTATION', [chatService], 60);

      const nextRate = originalRate === 2100 ? 2250 : 2100;
      await governance.updateAstrologer(
        adminId,
        'primary',
        { chatRatePaisePerMin: nextRate },
        '127.0.0.1',
      );

      expect(await redis.getJson('astrologer:primary')).toBeNull();
      expect(await redis.getJson('services:list:all')).toBeNull();
      expect(await redis.getJson('services:list:CONSULTATION')).toBeNull();

      const publicPrimary = await catalog.getPrimaryAstrologer();
      expect(publicPrimary.chatRatePaisePerMin).toBe(nextRate);

      const publicServices = await catalog.listServices('CONSULTATION');
      expect(publicServices.find((s) => s.slug === 'chat-consultation')?.ratePerMinPaise).toBe(
        nextRate,
      );
    } finally {
      await governance.updateAstrologer(
        adminId,
        'primary',
        { chatRatePaisePerMin: originalRate },
        '127.0.0.1',
      );
    }
  });
});
