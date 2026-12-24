import 'reflect-metadata';
import { randomUUID } from 'crypto';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  BookingStatus,
  ConsultationFormat,
  ConsultationStatus,
  ServiceCategory,
  UserRole,
} from '@astrodev/types';
import { PrismaService } from './database/prisma.service';
import { HmacPaymentGatewayAdapter } from './integrations/adapters/default-providers.adapter';
import type { JobsService } from './jobs/jobs.module';
import { BookingGovernanceService } from './modules/admin/booking-governance.service';
import { BookingsService } from './modules/bookings/bookings.service';
import { ConsultationsService } from './modules/consultations/consultations.service';
import { AvailabilityService } from './modules/services/availability.service';
import { WalletService } from './modules/wallet/wallet.service';

describe('Admin booking governance in PostgreSQL', () => {
  const db = new PrismaService();
  const jobs = { enqueueNotification: async () => undefined } as unknown as JobsService;
  const wallet = new WalletService(db, jobs, new HmacPaymentGatewayAdapter());
  const availability = new AvailabilityService(db);
  const bookingsService = new BookingsService(db, jobs, wallet, availability);
  const consultations = new ConsultationsService(db, wallet, {
    providerName: 'mock',
    getMode: () => 'unconfigured',
    issueParticipantToken: async () => ({
      provider: 'mock',
      mode: 'unconfigured',
      roomId: 'room',
      wsUrl: null,
      token: 'tok',
      isConfigured: false,
    }),
  });
  const governance = new BookingGovernanceService(db, consultations, wallet);

  const adminId = randomUUID();
  const customerId = randomUUID();
  const astrologerUserId = randomUUID();
  const astrologerId = randomUUID();
  const serviceId = randomUUID();
  const slotId = randomUUID();
  const createdBookingIds: string[] = [];

  beforeEach(async () => {
    if (!process.env.DATABASE_URL || process.env.SKIP_DB_CONNECT === 'true') {
      throw new Error('Requires isolated database');
    }
    createdBookingIds.length = 0;

    await db.user.create({
      data: { id: adminId, fullName: 'Gov Admin', role: { connect: { code: UserRole.ADMIN } } },
    });
    await db.user.create({
      data: {
        id: customerId,
        fullName: 'Gov Customer',
        role: { connect: { code: UserRole.CUSTOMER } },
      },
    });
    await db.user.create({
      data: {
        id: astrologerUserId,
        fullName: 'Gov Astrologer',
        role: { connect: { code: UserRole.ASTROLOGER } },
      },
    });
    await db.astrologer.create({
      data: {
        id: astrologerId,
        userId: astrologerUserId,
        slug: `ast-gov-${randomUUID().slice(0, 8)}`,
        displayName: 'Acharya Governance',
        title: 'Jyotish',
        lineage: 'Kashi',
        bio: 'Testing booking governance',
        experienceYears: 12,
        languages: ['English', 'Hindi'],
        specializations: ['Vedic'],
        chatRatePaisePerMin: 2100,
        audioRatePaisePerMin: 3100,
        videoRatePaisePerMin: 4100,
        isOnline: true,
        verifiedStatus: 'VERIFIED',
      },
    });
    await db.service.create({
      data: {
        id: serviceId,
        slug: `svc-gov-${randomUUID().slice(0, 8)}`,
        name: 'Governance Chat',
        category: ServiceCategory.CONSULTATION,
        description: 'PG integration test consultation',
        durationMinutes: 15,
        pricePaise: 31500,
        ratePerMinPaise: 2100,
        isActive: true,
      },
    });
    await db.wallet.create({
      data: { userId: customerId, balancePaise: 100_000, lockedPaise: 0 },
    });
  });

  afterEach(async () => {
    await db.adminAuditLog.deleteMany({ where: { actorId: adminId } });
    await db.notification.deleteMany({ where: { userId: { in: [adminId, customerId] } } });
    await db.bookingStatusHistory.deleteMany({ where: { bookingId: { in: createdBookingIds } } });
    await db.bookingSlot.deleteMany({ where: { OR: [{ id: slotId }, { bookingId: { in: createdBookingIds } }] } });
    await db.consultationSession.deleteMany({ where: { bookingId: { in: createdBookingIds } } });
    await db.walletTransaction.deleteMany({ where: { userId: customerId } });
    await db.booking.deleteMany({ where: { id: { in: createdBookingIds } } });
    await db.wallet.deleteMany({ where: { userId: customerId } });
    await db.service.deleteMany({ where: { id: serviceId } });
    await db.astrologer.deleteMany({ where: { id: astrologerId } });
    await db.user.deleteMany({ where: { id: { in: [adminId, customerId, astrologerUserId] } } });
  });

  afterAll(async () => {
    await db.$disconnect();
  });

  async function seedBookingWithHold(opts: {
    status?: BookingStatus;
    holdPaise?: number;
    isFreeTrial?: boolean;
    startedAt?: Date | null;
    sessionStatus?: ConsultationStatus;
    scheduledStartAt?: Date;
    scheduledEndAt?: Date;
    withSlot?: boolean;
  }) {
    const id = randomUUID();
    const holdPaise = opts.holdPaise ?? 10_500;
    const start = opts.scheduledStartAt ?? new Date(Date.now() + 3_600_000);
    const end = opts.scheduledEndAt ?? new Date(start.getTime() + 900_000);

    await db.booking.create({
      data: {
        id,
        bookingCode: `AST-PG-${randomUUID().slice(0, 8).toUpperCase()}`,
        userId: customerId,
        astrologerId,
        serviceId,
        format: ConsultationFormat.CHAT,
        topic: 'PG Governance Test',
        status: opts.status ?? BookingStatus.CONFIRMED,
        isInstant: false,
        isFreeTrial: opts.isFreeTrial ?? false,
        scheduledStartAt: start,
        scheduledEndAt: end,
        estimatedPaise: 31_500,
        holdPaise,
      },
    });
    createdBookingIds.push(id);

    await db.consultationSession.create({
      data: {
        bookingId: id,
        astrologerId,
        format: ConsultationFormat.CHAT,
        roomId: `room_${id}`,
        ratePaisePerMin: 2100,
        status: opts.sessionStatus ?? ConsultationStatus.SCHEDULED,
        startedAt: opts.startedAt ?? null,
      },
    });

    if (opts.withSlot) {
      await db.bookingSlot.create({
        data: {
          id: slotId,
          astrologerId,
          slotStartUtc: start,
          slotEndUtc: end,
          isReserved: true,
          bookingId: id,
        },
      });
    }

    if (holdPaise > 0) {
      await db.$transaction((tx) =>
        wallet.holdBalanceInTx(tx, customerId, holdPaise, id, 'PG Test Hold'),
      );
    }

    return id;
  }

  it('cancels unstarted booking atomically, releases hold & slot, closes session, and deduplicates retries', async () => {
    const bookingId = await seedBookingWithHold({ holdPaise: 10_500, withSlot: true });

    const cancelled = await governance.updateStatus(
      adminId,
      bookingId,
      { status: BookingStatus.CANCELLED, reason: 'Customer requested cancellation' },
      '203.0.113.10',
    );
    expect(cancelled.status).toBe(BookingStatus.CANCELLED);
    expect(cancelled.holdPaise).toBe(0);

    const w = await db.wallet.findUniqueOrThrow({ where: { userId: customerId } });
    expect(w.balancePaise).toBe(100_000);
    expect(w.lockedPaise).toBe(0);

    const slot = await db.bookingSlot.findUniqueOrThrow({ where: { id: slotId } });
    expect(slot.isReserved).toBe(false);
    expect(slot.bookingId).toBeNull();

    const sess = await db.consultationSession.findUniqueOrThrow({ where: { bookingId } });
    expect(sess.status).toBe(ConsultationStatus.CANCELLED);

    // Retry must be idempotent with no duplicate audit, history, notification, or wallet release
    await governance.updateStatus(adminId, bookingId, {
      status: BookingStatus.CANCELLED,
      reason: 'Duplicate retry',
    });

    expect(await db.adminAuditLog.count({ where: { entityId: bookingId } })).toBe(1);
    expect(await db.bookingStatusHistory.count({ where: { bookingId } })).toBe(1);
    expect(await db.notification.count({ where: { userId: customerId } })).toBe(1);
    expect(
      await db.walletTransaction.count({
        where: { idempotencyKey: `booking_release_${bookingId}` },
      }),
    ).toBe(1);
  });

  it('enforces Rule #1, Rule #2, and Rule #3 against real PostgreSQL state', async () => {
    // Rule #1: PENDING_PAYMENT -> CONFIRMED fails without hold, passes with valid hold
    const pendingNoHold = await seedBookingWithHold({
      status: BookingStatus.PENDING_PAYMENT,
      holdPaise: 0,
    });
    await expect(
      governance.updateStatus(adminId, pendingNoHold, {
        status: BookingStatus.CONFIRMED,
        reason: 'No hold present',
      }),
    ).rejects.toMatchObject({ response: { code: 'INVALID_STATUS_TRANSITION' } });

    const pendingWithHold = await seedBookingWithHold({
      status: BookingStatus.PENDING_PAYMENT,
      holdPaise: 10_500,
    });
    const confirmed = await governance.updateStatus(adminId, pendingWithHold, {
      status: BookingStatus.CONFIRMED,
      reason: 'Active hold verified',
    });
    expect(confirmed.status).toBe(BookingStatus.CONFIRMED);

    // Rule #2: CONFIRMED -> COMPLETED fails when unstarted, succeeds once started
    await expect(
      governance.updateStatus(adminId, pendingWithHold, {
        status: BookingStatus.COMPLETED,
        reason: 'Unstarted consultation',
      }),
    ).rejects.toMatchObject({ response: { code: 'INVALID_STATUS_TRANSITION' } });

    // Start then reject Rule #3 (IN_PROGRESS -> CANCELLED)
    await governance.updateStatus(adminId, pendingWithHold, {
      status: BookingStatus.IN_PROGRESS,
      reason: 'Starting live session',
    });
    await expect(
      governance.updateStatus(adminId, pendingWithHold, {
        status: BookingStatus.CANCELLED,
        reason: 'Should not discard active charges',
      }),
    ).rejects.toMatchObject({ response: { code: 'INVALID_STATUS_TRANSITION' } });

    // Complete & settle exactly once
    const completed = await governance.updateStatus(adminId, pendingWithHold, {
      status: BookingStatus.COMPLETED,
      reason: 'Completing live consultation',
    });
    expect(completed.status).toBe(BookingStatus.COMPLETED);
    expect(completed.session?.status).toBe(ConsultationStatus.COMPLETED);

    const ast = await db.astrologer.findUniqueOrThrow({ where: { id: astrologerId } });
    expect(ast.totalConsultations).toBe(1);
    const w = await db.wallet.findUniqueOrThrow({ where: { userId: customerId } });
    expect(w.lockedPaise).toBe(0);
    expect(w.balancePaise).toBeGreaterThanOrEqual(0);
  });

  it('marks expired unstarted booking NO_SHOW with single notification and handles concurrent cancel race', async () => {
    const expiredId = await seedBookingWithHold({
      holdPaise: 10_500,
      scheduledStartAt: new Date(Date.now() - 3_600_000),
      scheduledEndAt: new Date(Date.now() - 1_800_000),
    });

    const [r1, r2] = await Promise.all([
      governance.updateStatus(adminId, expiredId, {
        status: BookingStatus.NO_SHOW,
        reason: 'Concurrent no-show 1',
      }),
      governance.updateStatus(adminId, expiredId, {
        status: BookingStatus.NO_SHOW,
        reason: 'Concurrent no-show 2',
      }),
    ]);

    expect(r1.status).toBe(BookingStatus.NO_SHOW);
    expect(r2.status).toBe(BookingStatus.NO_SHOW);
    expect(await db.notification.count({ where: { userId: customerId } })).toBe(1);
    expect(await db.adminAuditLog.count({ where: { entityId: expiredId } })).toBe(1);

    const raceBookingId = await seedBookingWithHold({ holdPaise: 10_500 });
    await Promise.all([
      governance.updateStatus(adminId, raceBookingId, {
        status: BookingStatus.CANCELLED,
        reason: 'Admin cancel race',
      }),
      bookingsService.cancelBooking(customerId, raceBookingId, 'Customer cancel race').catch(() => null),
    ]);
    const w = await db.wallet.findUniqueOrThrow({ where: { userId: customerId } });
    expect(w.lockedPaise).toBe(0);
    expect(w.balancePaise).toBe(100_000);
  });
});
