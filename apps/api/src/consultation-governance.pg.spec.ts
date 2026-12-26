import 'reflect-metadata';
import { randomUUID } from 'crypto';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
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
import { ConsultationGovernanceService } from './modules/admin/consultation-governance.service';
import { BookingsService } from './modules/bookings/bookings.service';
import { ConsultationsService } from './modules/consultations/consultations.service';
import { AvailabilityService } from './modules/services/availability.service';
import { WalletService } from './modules/wallet/wallet.service';

describe('Admin consultation governance in PostgreSQL', () => {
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
  const governance = new ConsultationGovernanceService(db, consultations);

  const emitToRoom = vi.fn(async () => undefined);
  consultations.registerRoomEmitter(emitToRoom);

  const adminId = randomUUID();
  const customerId = randomUUID();
  const astrologerUserId = randomUUID();
  const astrologerId = randomUUID();
  const serviceId = randomUUID();
  const createdBookingIds: string[] = [];

  beforeEach(async () => {
    if (!process.env.DATABASE_URL || process.env.SKIP_DB_CONNECT === 'true') {
      throw new Error('Requires isolated database');
    }
    createdBookingIds.length = 0;
    emitToRoom.mockClear();

    await db.user.create({
      data: { id: adminId, fullName: 'Mod Admin', role: { connect: { code: UserRole.ADMIN } } },
    });
    await db.user.create({
      data: {
        id: customerId,
        fullName: 'Mod Customer',
        role: { connect: { code: UserRole.CUSTOMER } },
      },
    });
    await db.user.create({
      data: {
        id: astrologerUserId,
        fullName: 'Mod Astrologer',
        role: { connect: { code: UserRole.ASTROLOGER } },
      },
    });
    await db.astrologer.create({
      data: {
        id: astrologerId,
        userId: astrologerUserId,
        slug: `ast-mod-${randomUUID().slice(0, 8)}`,
        displayName: 'Acharya Moderation',
        title: 'Jyotish',
        lineage: 'Kashi',
        bio: 'Testing consultation governance',
        experienceYears: 10,
        languages: ['English', 'Hindi'],
        specializations: ['Vedic'],
        chatRatePaisePerMin: 2000,
        audioRatePaisePerMin: 3000,
        videoRatePaisePerMin: 4000,
        isOnline: true,
        verifiedStatus: 'VERIFIED',
      },
    });
    await db.service.create({
      data: {
        id: serviceId,
        slug: `svc-mod-${randomUUID().slice(0, 8)}`,
        name: 'Moderation Chat',
        category: ServiceCategory.CONSULTATION,
        description: 'PG integration test consultation',
        durationMinutes: 15,
        pricePaise: 30000,
        ratePerMinPaise: 2000,
        isActive: true,
      },
    });
    await db.wallet.create({
      data: { userId: customerId, balancePaise: 100_000, lockedPaise: 0 },
    });
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await db.adminAuditLog.deleteMany({ where: { actorId: adminId } });
    await db.notification.deleteMany({ where: { userId: { in: [adminId, customerId] } } });
    await db.bookingStatusHistory.deleteMany({ where: { bookingId: { in: createdBookingIds } } });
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

  async function seedSession(opts: {
    status?: ConsultationStatus;
    startedAt?: Date | null;
    pausedAt?: Date | null;
    holdPaise?: number;
    isFreeTrial?: boolean;
  }) {
    const bookingId = randomUUID();
    const holdPaise = opts.isFreeTrial ? 0 : (opts.holdPaise ?? 10_000);
    await db.booking.create({
      data: {
        id: bookingId,
        bookingCode: `AST-MOD-${randomUUID().slice(0, 8).toUpperCase()}`,
        userId: customerId,
        astrologerId,
        serviceId,
        format: ConsultationFormat.CHAT,
        topic: 'PG Moderation Test',
        status:
          opts.status === ConsultationStatus.ACTIVE || opts.status === ConsultationStatus.PAUSED
            ? BookingStatus.IN_PROGRESS
            : BookingStatus.CONFIRMED,
        isInstant: false,
        isFreeTrial: opts.isFreeTrial ?? false,
        scheduledStartAt: new Date(Date.now() - 180_000),
        scheduledEndAt: new Date(Date.now() + 720_000),
        estimatedPaise: 30_000,
        holdPaise,
      },
    });
    createdBookingIds.push(bookingId);

    const session = await db.consultationSession.create({
      data: {
        bookingId,
        astrologerId,
        format: ConsultationFormat.CHAT,
        roomId: `room_${bookingId}`,
        ratePaisePerMin: 2000,
        status: opts.status ?? ConsultationStatus.ACTIVE,
        startedAt: opts.startedAt === undefined ? new Date(Date.now() - 125_000) : opts.startedAt,
        pausedAt: opts.pausedAt ?? null,
      },
    });

    if (holdPaise > 0) {
      await db.$transaction((tx) =>
        wallet.holdBalanceInTx(tx, customerId, holdPaise, bookingId, 'PG Mod Hold'),
      );
    }

    return { bookingId, sessionId: session.id };
  }

  it('persists moderation notes, prevents duplicates, and strips private fields from non-admin responses', async () => {
    const { bookingId, sessionId } = await seedSession({ status: ConsultationStatus.ACTIVE });

    const moderated = await governance.moderateConsultation(
      adminId,
      sessionId,
      { isFlagged: true, moderatorNote: 'CONFIDENTIAL_REVIEW_NOTE' },
      '203.0.113.55',
    );
    expect(moderated.isFlagged).toBe(true);
    expect(moderated.moderatorNote).toBe('CONFIDENTIAL_REVIEW_NOTE');

    // Duplicate retry creates no second audit row
    await governance.moderateConsultation(adminId, sessionId, {
      isFlagged: true,
      moderatorNote: 'CONFIDENTIAL_REVIEW_NOTE',
    });
    expect(
      await db.adminAuditLog.count({
        where: { entityId: sessionId, action: 'SESSION_MODERATOR_NOTE' },
      }),
    ).toBe(1);

    // Non-admin queries MUST NOT leak isFlagged or moderatorNote
    const customerSession = await consultations.getSession(sessionId, customerId, UserRole.CUSTOMER);
    expect('isFlagged' in customerSession).toBe(false);
    expect('moderatorNote' in customerSession).toBe(false);

    const customerBooking = await bookingsService.getBooking(customerId, bookingId);
    expect('isFlagged' in (customerBooking.session as Record<string, unknown>)).toBe(false);
    expect('moderatorNote' in (customerBooking.session as Record<string, unknown>)).toBe(false);

    const customerList = await bookingsService.listUserBookings(customerId);
    expect('isFlagged' in (customerList.items[0]!.session as Record<string, unknown>)).toBe(false);
    expect('moderatorNote' in (customerList.items[0]!.session as Record<string, unknown>)).toBe(false);
  });

  it('force-ends active paid, paused, and free-trial sessions cleanly without leaking private reason', async () => {
    const active = await seedSession({ status: ConsultationStatus.ACTIVE, holdPaise: 10_000 });
    const privateReason = 'PRIVATE_ADMIN_REASON_PG_999';

    const endedActive = await governance.forceEndConsultation(
      adminId,
      active.sessionId,
      { reason: privateReason },
      '203.0.113.77',
    );
    expect(endedActive.status).toBe(ConsultationStatus.COMPLETED);
    expect(endedActive.summaryNote).toBeNull();
    expect(endedActive.totalChargedPaise).toBeGreaterThan(0);

    const history = await db.bookingStatusHistory.findFirstOrThrow({
      where: { bookingId: active.bookingId, toStatus: BookingStatus.COMPLETED },
    });
    expect(history.reason).toBe('Consultation ended by administrator');
    expect(history.reason).not.toContain(privateReason);

    const notif = await db.notification.findFirstOrThrow({ where: { userId: customerId } });
    expect(notif.body).not.toContain(privateReason);

    const audit = await db.adminAuditLog.findFirstOrThrow({
      where: { entityId: active.sessionId, action: 'SESSION_FORCE_ENDED' },
    });
    expect((audit.afterJson as { reason?: string }).reason).toBe(privateReason);
    expect(emitToRoom).toHaveBeenCalledWith(
      active.sessionId,
      'session:end',
      expect.objectContaining({ status: ConsultationStatus.COMPLETED }),
    );

    // Paused session force-end excludes paused interval
    const paused = await seedSession({
      status: ConsultationStatus.PAUSED,
      startedAt: new Date(Date.now() - 180_000),
      pausedAt: new Date(Date.now() - 120_000),
      holdPaise: 10_000,
    });
    const endedPaused = await governance.forceEndConsultation(adminId, paused.sessionId, {
      reason: 'Stuck paused session',
    });
    expect(endedPaused.status).toBe(ConsultationStatus.COMPLETED);

    // Free-trial force-end charges 0
    const trial = await seedSession({
      status: ConsultationStatus.ACTIVE,
      startedAt: new Date(Date.now() - 60_000),
      isFreeTrial: true,
    });
    const endedTrial = await governance.forceEndConsultation(adminId, trial.sessionId, {
      reason: 'Free trial termination',
    });
    expect(endedTrial.totalChargedPaise).toBe(0);

    const w = await db.wallet.findUniqueOrThrow({ where: { userId: customerId } });
    expect(w.lockedPaise).toBe(0);
    expect(w.balancePaise).toBeGreaterThanOrEqual(0);
  });

  it('rolls back on audit failure and guarantees single settlement under concurrent termination', async () => {
    const rollbackTarget = await seedSession({ status: ConsultationStatus.ACTIVE, holdPaise: 10_000 });
    const spy = vi
      .spyOn(db, '$transaction')
      .mockImplementationOnce(async (fn: any) =>
        PrismaService.prototype.$transaction.call(db, async (tx: any) => {
          const wrappedTx = {
            ...tx,
            adminAuditLog: {
              ...tx.adminAuditLog,
              create: async () => {
                throw new Error('Simulated audit failure');
              },
            },
          };
          return fn(wrappedTx);
        }),
      );

    await expect(
      governance.forceEndConsultation(adminId, rollbackTarget.sessionId, {
        reason: 'Must roll back cleanly',
      }),
    ).rejects.toThrow('Simulated audit failure');
    spy.mockRestore();

    const stillActive = await db.consultationSession.findUniqueOrThrow({
      where: { id: rollbackTarget.sessionId },
    });
    expect(stillActive.status).toBe(ConsultationStatus.ACTIVE);
    expect(emitToRoom).not.toHaveBeenCalled();

    // Concurrent force-end race: exactly 1 succeeds, 1 throws SESSION_CLOSED
    const results = await Promise.allSettled([
      governance.forceEndConsultation(adminId, rollbackTarget.sessionId, {
        reason: 'Concurrent admin 1',
      }),
      governance.forceEndConsultation(adminId, rollbackTarget.sessionId, {
        reason: 'Concurrent admin 2',
      }),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(results.filter((r) => r.status === 'rejected')).toHaveLength(1);
    expect(
      await db.adminAuditLog.count({
        where: { entityId: rollbackTarget.sessionId, action: 'SESSION_FORCE_ENDED' },
      }),
    ).toBe(1);
    expect(
      await db.walletTransaction.count({
        where: { idempotencyKey: `consult_bill_${rollbackTarget.sessionId}` },
      }),
    ).toBe(1);
  });
});
