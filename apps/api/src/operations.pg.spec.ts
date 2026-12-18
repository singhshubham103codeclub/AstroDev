import 'reflect-metadata';
import { randomUUID } from 'crypto';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BookingStatus, ConsultationFormat, PayoutStatus, UserRole } from '@astrodev/types';
import { updatePayoutStatusSchema } from '@astrodev/validations';
import { RedisService } from './database/redis.service';
import { PrismaService } from './database/prisma.service';
import {
  HmacPaymentGatewayAdapter,
  RtcMediaAdapter,
} from './integrations/adapters/default-providers.adapter';
import type { JobsService } from './jobs/jobs.module';
import { AstrologerPanelController } from './modules/astrologer-panel/astrologer-panel.module';
import { BookingsService } from './modules/bookings/bookings.service';
import { ServicesController } from './modules/services/services.module';
import { AvailabilityService } from './modules/services/availability.service';
import { ConsultationsService } from './modules/consultations/consultations.service';
import { WalletService } from './modules/wallet/wallet.service';
import { earnings, reconcile } from './modules/payouts/earnings';
import { PlatformService, CONFIG_KEY } from './modules/platform/platform.service';
import { PayoutsService } from './modules/payouts/payouts.service';

describe('Astrologer operations in PostgreSQL', () => {
  const db = new PrismaService();
  const jobs = { enqueueNotification: async () => undefined } as unknown as JobsService;
  const wallet = new WalletService(db, jobs, new HmacPaymentGatewayAdapter());
  const availability = new AvailabilityService(db);
  const bookings = new BookingsService(db, jobs, wallet, availability);
  const sessions = new ConsultationsService(db, wallet, new RtcMediaAdapter());
  const payouts = new PayoutsService(db);
  const redis = new RedisService();
  const panel = new AstrologerPanelController(db, availability, sessions, payouts, redis);
  const astrologerId = randomUUID(),
    userId = randomUUID(),
    admin = randomUUID();
  const owner = { sub: astrologerId, role: UserRole.ASTROLOGER };
  const unlinked = { sub: admin, role: UserRole.ADMIN };
  const ids = [astrologerId, userId, admin];
  const start = { status: BookingStatus.IN_PROGRESS } as const;
  const complete = { status: BookingStatus.COMPLETED } as const;
  const missed = { status: BookingStatus.NO_SHOW } as const;
  const reject = { status: PayoutStatus.REJECTED, failureReason: 'Destination mismatch' } as const;
  const transfer = () =>
    ({
      status: PayoutStatus.SETTLED,
      gatewayReference: randomUUID().toUpperCase(),
      transferVerified: true,
    }) as const;
  const request = (idempotencyKey: string = randomUUID(), amountPaise = 50000) =>
    panel.request(owner, { idempotencyKey, amountPaise, bankLabel: 'Bank ****1234' });
  const summary = () => earnings(db, astrologerId);
  let serviceId: string, walletId: string;
  const book = () =>
    bookings.createBooking(userId, {
      serviceId,
      astrologerId,
      format: ConsultationFormat.AUDIO,
      topic: 'Consultation',
      isInstant: true,
    });
  async function expire(id: string) {
    const scheduledStartAt = new Date(Date.now() - 3600000),
      scheduledEndAt = new Date(Date.now() - 1800000);
    await db.booking.update({
      where: { id },
      data: {
        scheduledStartAt,
        scheduledEndAt,
        slot: {
          create: { astrologerId, slotStartUtc: scheduledStartAt, slotEndUtc: scheduledEndAt },
        },
      },
    });
  }
  async function charge(amount = 200003, commissionPercent = 25) {
    const now = new Date(),
      before = new Date(Date.now() - 30000);
    const booking = await db.booking.create({
      data: {
        bookingCode: randomUUID(),
        userId,
        astrologerId,
        serviceId,
        status: 'COMPLETED',
        format: 'CHAT',
        topic: 'Test',
        estimatedPaise: amount,
        scheduledStartAt: before,
        scheduledEndAt: now,
        session: {
          create: {
            format: 'CHAT',
            astrologerId,
            status: 'COMPLETED',
            startedAt: before,
            endedAt: now,
            ratePaisePerMin: 5000,
            roomId: randomUUID(),
            totalChargedPaise: amount,
            commissionPercent,
          },
        },
      },
      include: { session: true },
    });
    const sessionId = booking.session!.id;
    const debit = await db.walletTransaction.create({
      data: {
        walletId,
        userId,
        type: 'CONSULTATION_DEBIT',
        referenceType: 'CONSULTATION_SESSION',
        referenceId: sessionId,
        amountPaise: -amount,
        balanceAfterPaise: 0,
        description: 'Test',
      },
    });
    return { sessionId, debit, booking };
  }
  beforeEach(async () => {
    if (!process.env.DATABASE_URL || process.env.SKIP_DB_CONNECT === 'true')
      throw new Error('Requires isolated database');
    serviceId = (
      await db.service.findFirstOrThrow({ where: { category: 'CONSULTATION', isActive: true } })
    ).id;
    for (const [id, code] of [
      [userId, 'CUSTOMER'],
      [astrologerId, 'ASTROLOGER'],
      [admin, 'ADMIN'],
    ] as const) {
      await db.user.create({ data: { id, fullName: 'Test Seeker', role: { connect: { code } } } });
    }
    walletId = (await db.wallet.create({ data: { userId, balancePaise: 1000000 } })).id;
    await db.astrologer.create({
      data: {
        id: astrologerId,
        userId: astrologerId,
        slug: astrologerId,
        displayName: 'Test',
        title: 'Test',
        bio: 'Test account',
        lineage: 'Test',
        experienceYears: 2,
        specializations: [],
        chatRatePaisePerMin: 100,
        audioRatePaisePerMin: 5100,
        videoRatePaisePerMin: 200,
      },
    });
  });
  afterEach(async () => {
    const rows = await db.astrologerPayout.findMany({ where: { astrologerId } });
    for (const row of rows)
      await db.notification.deleteMany({ where: { body: { contains: row.payoutCode } } });
    await db.adminAuditLog.deleteMany({ where: { actorId: admin } });
    await db.notification.deleteMany({ where: { userId: { in: ids } } });
    await db.astrologerPayout.deleteMany({ where: { astrologerId } });
    await db.consultationAdjustment.deleteMany({ where: { operatorId: admin } });
    await db.walletTransaction.deleteMany({ where: { userId } });
    await db.wallet.deleteMany({ where: { userId } });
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

  it('serializes concurrent settings, rolls back failed audits and ignores stale Redis fills', async () => {
    const otherDb = new PrismaService();
    const otherRedis = new RedisService();
    const localRedis = new RedisService();
    const a = new PlatformService(db, localRedis);
    const b = new PlatformService(otherDb, otherRedis);
    const before = await a.getSettings();
    const expectedUpdatedAt = before.updatedAt.toISOString();
    try {
      await redis.del(CONFIG_KEY);
      await b.publicConfig();
      const stale = await otherRedis.getString(CONFIG_KEY);
      expect(stale).toBeTruthy();
      const ttl = await otherRedis.getClient()!.ttl(CONFIG_KEY);
      expect(ttl).toBeGreaterThan(0);
      expect(ttl).toBeLessThanOrEqual(60);
      const writes = await Promise.allSettled(
        [a, b].map((api, i) =>
          api.update(admin, { expectedUpdatedAt, minRechargeInr: 701 + i, maintenanceMode: true }),
        ),
      );
      expect(writes.filter((w) => w.status === 'fulfilled')).toHaveLength(1);
      expect(writes.find((w) => w.status === 'rejected')).toMatchObject({
        reason: { status: 409, response: { code: 'SETTINGS_CONFLICT' } },
      });
      expect(await redis.getString(CONFIG_KEY)).toBeNull();
      const saved = await a.getSettings();
      expect(saved.gstPercent).toBe(before.gstPercent);
      expect(saved.updatedBy).toBe(admin);
      const retry = await b.update(admin, {
        expectedUpdatedAt,
        minRechargeInr: saved.minRechargeInr,
        maintenanceMode: true,
      });
      expect(retry.updatedAt).toEqual(saved.updatedAt);
      expect(await db.adminAuditLog.findMany({ where: { actorId: admin } })).toMatchObject([
        {
          action: 'PLATFORM_SETTINGS_UPDATED',
          beforeJson: { minRechargeInr: before.minRechargeInr },
          afterJson: { minRechargeInr: saved.minRechargeInr, maintenanceMode: true },
        },
      ]);
      await otherRedis.setString(CONFIG_KEY, stale!, 60);
      expect(await b.publicConfig()).toMatchObject({
        maintenanceMode: true,
        minRechargeInr: saved.minRechargeInr,
      });
      const recovery = { expectedUpdatedAt: saved.updatedAt.toISOString(), maintenanceMode: false };
      // A nonexistent actor forces a real FK failure on the audit insert.
      await expect(a.update(randomUUID(), recovery)).rejects.toMatchObject({ code: 'P2003' });
      expect(await b.getSettings()).toEqual(saved);
      await localRedis.onModuleDestroy();
      expect((await a.publicConfig()).maintenanceMode).toBe(true);
      await a.update(admin, recovery);
      expect((await b.publicConfig()).maintenanceMode).toBe(false);
    } finally {
      await db.platformSetting.update({ where: { id: 'global' }, data: before });
      await otherRedis.del(CONFIG_KEY);
      await localRedis.onModuleDestroy();
      await otherRedis.onModuleDestroy();
      await otherDb.$disconnect();
    }
  });

  it('preserves grants, settles during maintenance and snapshots the new commission once', async () => {
    const cache = new RedisService();
    const platform = new PlatformService(db, cache);
    const before = await platform.getSettings();
    const chat = (expectsFreeTrial = true) =>
      bookings.createBooking(userId, {
        serviceId,
        astrologerId,
        format: ConsultationFormat.CHAT,
        topic: 'Trial',
        isInstant: true,
        expectsFreeTrial,
      });
    try {
      const disabled = await platform.update(admin, {
        expectedUpdatedAt: before.updatedAt.toISOString(),
        freeTrialEnabled: false,
      });
      await expect(chat()).rejects.toMatchObject({ response: { code: 'FREE_TRIAL_UNAVAILABLE' } });
      expect((await chat(false)).holdPaise).toBe(500);
      expect((await db.user.findUniqueOrThrow({ where: { id: userId } })).isFirstChatFreeUsed).toBe(
        false,
      );
      const enabled = await platform.update(admin, {
        expectedUpdatedAt: disabled.updatedAt.toISOString(),
        freeTrialEnabled: true,
      });
      const claims = await Promise.allSettled([chat(), chat()]);
      expect(claims.filter((c) => c.status === 'fulfilled')).toHaveLength(1);
      const trial = await db.booking.findFirstOrThrow({ where: { userId, isFreeTrial: true } });
      const paid = await book();
      const suspended = await platform.update(admin, {
        expectedUpdatedAt: enabled.updatedAt.toISOString(),
        maintenanceMode: true,
        freeTrialEnabled: false,
        platformCommissionPercent: 31,
      });
      const count = await db.booking.count({ where: { userId } });
      await expect(book()).rejects.toMatchObject({
        status: 503,
        response: { code: 'MAINTENANCE_MODE' },
      });
      expect(await db.booking.count({ where: { userId } })).toBe(count);
      await panel.transition(owner, trial.id, start);
      await panel.transition(owner, trial.id, complete);
      expect(await db.booking.findUnique({ where: { id: trial.id } })).toMatchObject({
        isFreeTrial: true,
        holdPaise: 0,
      });
      await panel.transition(owner, paid.id, start);
      await db.consultationSession.update({
        where: { bookingId: paid.id },
        data: { startedAt: new Date(Date.now() - 30000) },
      });
      await panel.transition(owner, paid.id, complete);
      await platform.update(admin, {
        expectedUpdatedAt: suspended.updatedAt.toISOString(),
        maintenanceMode: false,
        platformCommissionPercent: 10,
      });
      expect(
        await db.consultationSession.findUnique({ where: { bookingId: paid.id } }),
      ).toMatchObject({
        status: 'COMPLETED',
        commissionPercent: 31,
        totalChargedPaise: 5100,
      });
      expect((await summary()).platformCommissionPaise).toBe(1581);
    } finally {
      await db.platformSetting.update({ where: { id: 'global' }, data: before });
      await cache.del(CONFIG_KEY);
      await cache.onModuleDestroy();
    }
  });

  it('scopes queue beyond 30 with stable ties, name, reference, status and format filters', async () => {
    const date = new Date();
    await db.booking.createMany({
      data: Array.from({ length: 32 }, () => ({
        bookingCode: randomUUID(),
        astrologerId,
        userId,
        serviceId,
        scheduledStartAt: date,
        scheduledEndAt: date,
        estimatedPaise: 0,
        format: ConsultationFormat.VIDEO,
        topic: 'Private',
      })),
    });
    const query = {
      page: 1,
      limit: 30,
      search: 'test seeker',
      format: ConsultationFormat.VIDEO,
      statusGroup: 'UPCOMING_LIVE',
    } as const;
    const first = await panel.bookings(owner, query),
      second = await panel.bookings(owner, { ...query, page: 2 });
    expect(second.meta).toMatchObject({ total: 32, totalPages: 2 });
    expect(new Set([...first.items, ...second.items].map((b) => b.id)).size).toBe(32);
    expect(first.items[0]!.user).not.toHaveProperty('phone');
    expect(
      (await panel.bookings(owner, { ...query, search: first.items[0]!.bookingCode })).meta.total,
    ).toBe(1);
    expect(
      (await panel.bookings(owner, { ...query, format: ConsultationFormat.CHAT })).items,
    ).toEqual([]);
    expect((await panel.bookings(owner, { ...query, statusGroup: 'COMPLETED' })).items).toEqual([]);
    expect((await panel.overview(unlinked)).canManage).toBe(false);
    expect((await panel.bookings(unlinked, query)).items).toEqual([]);
    const primary = await db.astrologer.findUniqueOrThrow({
      where: { slug: 'acharya-dev-sharma' },
    });
    await expect(
      panel.transition(
        { sub: primary.userId, role: UserRole.ASTROLOGER },
        first.items[0]!.id,
        start,
      ),
    ).rejects.toMatchObject({ status: 404 });
    await expect(panel.history(unlinked, query)).rejects.toMatchObject({ status: 404 });
    await expect(panel.profile(unlinked, { displayName: 'Test' })).rejects.toMatchObject({
      status: 404,
    });
  });

  it('reads primary rates over cached catalog metadata and invalidates after profile writes', async () => {
    const primary = await db.astrologer.findUniqueOrThrow({
      where: { slug: 'acharya-dev-sharma' },
    });
    const catalog = new ServicesController(db, redis, availability);
    const chat = await db.service.findUniqueOrThrow({ where: { slug: 'chat-consultation' } });
    await redis.setJson('services:list:CONSULTATION', [{ ...chat, ratePerMinPaise: 1 }], 60);
    expect((await catalog.listServices('CONSULTATION'))[0]?.ratePerMinPaise).toBe(
      primary.chatRatePaisePerMin,
    );
    await panel.profile(
      { sub: primary.userId, role: UserRole.ASTROLOGER },
      { chatRatePaisePerMin: primary.chatRatePaisePerMin },
    );
    expect(await redis.getJson('services:list:CONSULTATION')).toBeNull();
  });

  it('contracts the current rate and bills a paused session once on competing completions', async () => {
    const first = await book();
    await panel.profile(owner, { audioRatePaisePerMin: 8701 });
    expect((await book()).holdPaise).toBe(43505);
    await expect(panel.transition(owner, first.id, complete)).rejects.toMatchObject({
      status: 400,
    });
    await db.booking.update({ where: { id: first.id }, data: { status: 'RESCHEDULED' } });
    const active = await panel.transition(owner, first.id, start);
    expect(active.session!.ratePaisePerMin).toBe(5100);
    await db.consultationSession.update({
      where: { bookingId: first.id },
      data: { startedAt: new Date(Date.now() - 30000) },
    });
    await sessions.pauseSession(active.session!.id, userId, UserRole.CUSTOMER);
    await Promise.all([
      panel.transition(owner, first.id, complete),
      panel.transition(owner, first.id, complete),
    ]);
    await panel.transition(owner, first.id, complete);
    expect(
      await db.walletTransaction.count({ where: { userId, type: 'CONSULTATION_DEBIT' } }),
    ).toBe(1);
    expect(await summary()).toMatchObject({
      totalEarnedPaise: 5100,
      platformCommissionPaise: 1020,
    });
    await expect(panel.transition(owner, first.id, missed)).rejects.toMatchObject({ status: 400 });
  });

  it('enforces expiry, releases the actual hold and slot, and emits exactly once', async () => {
    const { id } = await book();
    const emit = vi.fn();
    sessions.registerRoomEmitter(emit);
    await expect(panel.transition(owner, id, missed)).rejects.toMatchObject({ status: 400 });
    await expire(id);
    await Promise.all([panel.transition(owner, id, missed), panel.transition(owner, id, missed)]);
    expect(emit).toHaveBeenCalledTimes(1);
    expect(await db.wallet.findUnique({ where: { userId } })).toMatchObject({ lockedPaise: 0 });
    expect(await db.bookingSlot.findFirst({ where: { astrologerId } })).toMatchObject({
      isReserved: false,
      bookingId: null,
    });
    expect(
      await db.bookingStatusHistory.count({ where: { bookingId: id, toStatus: 'NO_SHOW' } }),
    ).toBe(1);
    expect(await db.consultationSession.findUnique({ where: { bookingId: id } })).toMatchObject({
      status: 'CANCELLED',
    });
    expect(await db.notification.count({ where: { userId, title: 'Consultation missed' } })).toBe(
      1,
    );
  });

  it('rolls back on missing hold and serializes no-show against start', async () => {
    const { id } = await book();
    await expire(id);
    const hold = await db.walletTransaction.update({
      where: { idempotencyKey: 'booking_hold_' + id },
      data: { idempotencyKey: null },
    });
    await expect(panel.transition(owner, id, missed)).rejects.toMatchObject({ status: 409 });
    expect(await db.bookingSlot.findUnique({ where: { bookingId: id } })).toMatchObject({
      isReserved: true,
    });
    expect(await db.consultationSession.findUnique({ where: { bookingId: id } })).toMatchObject({
      status: 'SCHEDULED',
    });
    await db.walletTransaction.update({
      where: { id: hold.id },
      data: { idempotencyKey: 'booking_hold_' + id },
    });
    const results = await Promise.allSettled([
      panel.transition(owner, id, missed),
      panel.transition(owner, id, start),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
  });

  it('excludes inconsistent or cancelled charges, ignores unrelated credits and rounds per session', async () => {
    expect((await summary()).availableForPayoutPaise).toBe(0);
    const bad = await charge();
    await db.walletTransaction.update({ where: { id: bad.debit.id }, data: { amountPaise: -1 } });
    const cancelled = await charge();
    await db.booking.update({ where: { id: cancelled.booking.id }, data: { status: 'CANCELLED' } });
    const unpaid = await charge();
    await db.walletTransaction.update({
      where: { id: unpaid.debit.id },
      data: { type: 'REFUND_CREDIT', amountPaise: 200003 },
    });
    await charge(102);
    await charge(102);
    expect(await summary()).toMatchObject({
      totalEarnedPaise: 204,
      platformCommissionPaise: 52,
      netEarningsPaise: 152,
    });
  });

  it('reserves once for identical retries and prevents concurrent overdraw', async () => {
    await charge();
    const key = randomUUID();
    const [a, b] = await Promise.all([request(key), request(key)]);
    expect(a.id).toBe(b.id);
    await expect(request(key, 50001)).rejects.toMatchObject({ status: 409 });
    const attempts = await Promise.allSettled([
      request(randomUUID(), 90000),
      request(randomUUID(), 90000),
    ]);
    expect(attempts.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(await summary()).toMatchObject({
      processingPaise: 140000,
      availableForPayoutPaise: 10002,
    });
    expect(
      await db.notification.count({ where: { userId: admin, title: 'Payout requested' } }),
    ).toBe(2);
    await expect(request()).rejects.toMatchObject({ status: 400 });
  });

  it('blocks settlement and withdrawal until a pending adjustment can be applied', async () => {
    const { sessionId } = await charge();
    const row = await request(randomUUID(), 120000);
    const adjustment = {
      sessionId,
      operatorId: admin,
      evidenceReference: randomUUID(),
      amountPaise: 50001,
    };
    expect(await reconcile(db, adjustment)).toEqual({ dryRun: true, status: 'PENDING' });
    expect((await summary()).reconciliationPending).toBe(false);
    await reconcile(db, adjustment, false);
    await expect(payouts.decide(admin, row.id, transfer())).rejects.toMatchObject({ status: 409 });
    await expect(request()).rejects.toMatchObject({ status: 409 });
    await payouts.decide(admin, row.id, reject);
    await payouts.decide(admin, row.id, reject);
    expect((await reconcile(db, adjustment, false)).status).toBe('APPLIED');
    await reconcile(db, adjustment, false);
    expect(await summary()).toMatchObject({
      totalEarnedPaise: 150002,
      platformCommissionPaise: 37501,
      rejectedPaise: 120000,
      availableForPayoutPaise: 112501,
    });
    await expect(reconcile(db, { ...adjustment, amountPaise: 1 }, false)).rejects.toMatchObject({
      status: 409,
    });
  });

  it('guards decisions, unique normalized references, audit and notification atomicity', async () => {
    await charge();
    const row = await request(),
      other = await request(),
      payment = transfer();
    await expect(payouts.decide(astrologerId, row.id, payment)).rejects.toMatchObject({
      status: 403,
    });
    await expect(payouts.decide(randomUUID(), row.id, payment)).rejects.toMatchObject({
      code: 'P2003',
    });
    await payouts.decide(admin, row.id, payment);
    await payouts.decide(admin, row.id, payment);
    await expect(payouts.decide(admin, row.id, reject)).rejects.toMatchObject({ status: 409 });
    await expect(
      payouts.decide(
        admin,
        other.id,
        updatePayoutStatusSchema.parse({
          ...payment,
          gatewayReference: ' ' + payment.gatewayReference.toLowerCase() + ' ',
        }),
      ),
    ).rejects.toMatchObject({ status: 409 });
    const results = await Promise.allSettled([
      payouts.decide(admin, other.id, reject),
      payouts.decide(admin, other.id, transfer()),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const logs = await db.adminAuditLog.findMany({ where: { actorId: admin } });
    expect(logs).toHaveLength(2);
    expect(JSON.stringify(logs)).not.toContain(payment.gatewayReference);
    expect(await db.notification.count({ where: { userId: astrologerId } })).toBe(2);
    expect(
      (await payouts.list({ page: 1, limit: 1, status: PayoutStatus.SETTLED }, astrologerId)).meta
        .total,
    ).toBeGreaterThan(0);
  });
});
