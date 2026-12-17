import 'reflect-metadata';
import { randomUUID } from 'crypto';
import { ReviewModerationStatus as Status, ConsultationFormat } from '@astrodev/types';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { PrismaService } from './database/prisma.service';
import type { JobsService } from './jobs/jobs.module';
import { ReviewsService } from './modules/reviews/reviews.service';
import { eligibleBookings } from './modules/reviews/eligibility';

describe('PostgreSQL review lifecycle', () => {
  const db = new PrismaService();
  const enqueueNotification = vi.fn().mockResolvedValue(undefined);
  const reviews = new ReviewsService(db, { enqueueNotification } as unknown as JobsService);
  const key = randomUUID();
  const userId = 'customer-' + key;
  const adminId = 'admin-' + key;
  const astrologerId = 'astro-' + key;
  const userIds = [userId, adminId, astrologerId];
  const query = { page: 1, limit: 10 };
  const picker = () => eligibleBookings(db, userId, { ...query, skip: 0 });
  const profile = () => db.astrologer.findUniqueOrThrow({ where: { id: astrologerId } });
  const input = (bookingId: string, rating = 5) => ({
    bookingId,
    topic: 'Career ' + key,
    comment: 'Private fixture for testing only',
    rating,
  });
  const createBooking = async (
    mode: 'complete' | 'zero' | 'missing' | 'active' | 'incomplete' = 'complete',
    free = false,
  ) => {
    const now = new Date();
    const start = new Date(now.getTime() - 60000);
    const service = await db.service.findFirstOrThrow({ where: { category: 'CONSULTATION' } });
    const booking = await db.booking.create({
      data: {
        userId,
        astrologerId,
        bookingCode: randomUUID(),
        serviceId: service.id,
        format: 'CHAT',
        topic: 'Private booking topic',
        isFreeTrial: free,
        estimatedPaise: 0,
        status: mode === 'incomplete' ? 'CONFIRMED' : 'COMPLETED',
        scheduledStartAt: start,
        scheduledEndAt: now,
        ...(mode !== 'missing' && {
          session: {
            create: {
              astrologerId,
              format: 'CHAT',
              roomId: randomUUID(),
              ratePaisePerMin: 100,
              status: mode === 'active' ? 'ACTIVE' : 'COMPLETED',
              startedAt: mode === 'zero' ? now : start,
              endedAt: now,
            },
          },
        }),
      },
    });
    return booking.id;
  };
  beforeAll(async () => {
    if (!process.env.DATABASE_URL || process.env.SKIP_DB_CONNECT === 'true')
      throw new Error('Live test database required');
    for (const [id, code] of [
      [userId, 'CUSTOMER'],
      [adminId, 'ADMIN'],
      [astrologerId, 'ASTROLOGER'],
    ] as const) {
      await db.user.create({ data: { id, fullName: 'Test account', role: { connect: { code } } } });
    }
    await db.astrologer.create({
      data: {
        id: astrologerId,
        userId: astrologerId,
        slug: key,
        displayName: 'Test',
        title: 'Test',
        bio: '',
        lineage: '',
        experienceYears: 1,
        specializations: [],
        chatRatePaisePerMin: 100,
        audioRatePaisePerMin: 100,
        videoRatePaisePerMin: 100,
      },
    });
  });
  afterAll(async () => {
    const rows = await db.review.findMany({ where: { userId }, select: { id: true } });
    for (const row of rows)
      await db.notification.deleteMany({ where: { body: { contains: row.id } } });
    await db.adminAuditLog.deleteMany({ where: { actorId: adminId } });
    await db.review.deleteMany({ where: { userId } });
    await db.consultationSession.deleteMany({ where: { astrologerId } });
    await db.booking.deleteMany({ where: { userId } });
    await db.astrologer.deleteMany({ where: { id: astrologerId } });
    await db.user.deleteMany({ where: { id: { in: userIds } } });
    await db.$disconnect();
  });

  it('excludes incomplete, zero-duration, missing and active sessions and rejects foreign bookings', async () => {
    for (const mode of ['zero', 'missing', 'active', 'incomplete'] as const) {
      const id = await createBooking(mode);
      await expect(reviews.create(userId, input(id))).rejects.toMatchObject({ status: 400 });
      await expect(reviews.create(adminId, input(id))).rejects.toMatchObject({ status: 403 });
    }
    await expect(reviews.create(userId, input('absent'))).rejects.toMatchObject({ status: 404 });
    expect((await picker()).items).toEqual([]);
    expect((await profile()).ratingAvg).toBe(0);
    const result = await reviews.listPublic({ ...query, astrologerId });
    expect(result.meta.summary).toMatchObject({
      totalCount: 0,
      verifiedCount: 0,
      averageRating: null,
    });
    expect(result.meta.summary.ratingHistogram.map((row) => row.percentage)).toEqual([
      0, 0, 0, 0, 0,
    ]);
  });

  it('accepts a free session once under concurrent submissions and sends one safe low-rating alert per admin', async () => {
    const id = await createBooking('complete', true);
    expect((await picker()).items).toMatchObject([{ id }]);
    const results = await Promise.allSettled([
      reviews.create(userId, input(id, 1)),
      reviews.create(userId, input(id, 1)),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(results.find((r) => r.status === 'rejected')).toMatchObject({ reason: { status: 409 } });
    const row = await db.review.findFirstOrThrow({ where: { bookingId: id } });
    expect(row).toMatchObject({
      isVerified: true,
      isPublished: false,
      moderationStatus: 'FLAGGED',
      format: 'CHAT',
    });
    const alerts = await db.notification.findMany({ where: { body: { contains: row.id } } });
    expect(alerts.filter((a) => a.userId === adminId)).toHaveLength(1);
    expect(enqueueNotification).toHaveBeenCalledTimes(alerts.length);
    expect(JSON.stringify(alerts)).not.toContain('Private');
    expect((await picker()).items).toEqual([]);
    expect((await reviews.listPublic({ ...query, astrologerId })).items).toEqual([]);
  });

  it('serializes profile updates across reviews and computes full summaries across filters and pages', async () => {
    const first = await reviews.create(userId, input(await createBooking(), 2));
    const second = await reviews.create(userId, input(await createBooking(), 5));
    expect(
      await db.notification.count({ where: { userId: adminId, body: { contains: first.id } } }),
    ).toBe(1);
    expect(
      await db.notification.count({ where: { userId: adminId, body: { contains: second.id } } }),
    ).toBe(0);
    await Promise.all(
      [first, second].map((row) =>
        reviews.moderate(adminId, row.id, {
          moderationStatus: Status.VISIBLE,
          expectedModeratedAt: null,
        }),
      ),
    );
    expect((await profile()).ratingAvg).toBe(3.5);
    const scoped = { ...query, astrologerId, limit: 1 };
    const page = await reviews.listPublic({ ...scoped, sort: 'highest' });
    expect(page.items).toMatchObject([{ id: second.id, isVerified: true }]);
    expect(Object.keys(page.items[0]!).sort()).toEqual([
      'comment',
      'createdAt',
      'format',
      'id',
      'isVerified',
      'rating',
      'topic',
    ]);
    expect(page.meta).toMatchObject({
      total: 2,
      totalPages: 2,
      summary: { averageRating: 3.5, verifiedCount: 2 },
    });
    expect(page.meta.summary.ratingHistogram.map((row) => row.count)).toEqual([1, 0, 0, 1, 0]);
    expect(page.meta.summary.ratingHistogram[0]?.percentage).toBe(50);
    const next = await reviews.listPublic({ ...scoped, page: 2, sort: 'highest' });
    expect(next.items[0]?.id).toBe(first.id);
    const filtered = await reviews.listPublic({
      ...scoped,
      rating: 2,
      format: ConsultationFormat.CHAT,
      topic: 'career',
    });
    expect(filtered.meta).toMatchObject({ total: 1, summary: page.meta.summary });
    expect(
      (await reviews.listPublic({ ...scoped, format: ConsultationFormat.VIDEO })).items,
    ).toHaveLength(0);
    expect((await reviews.listPublic({ ...scoped, topic: '%' })).items).toHaveLength(0);
    const before = await reviews.listPublic(query);
    const legacy = await db.review.create({
      data: { userId, topic: key, rating: 3, comment: 'Legacy feedback', isVerified: true },
    });
    const after = await reviews.listPublic({ ...query, topic: key });
    expect(after.items.find((r) => r.id === legacy.id)?.isVerified).toBe(false);
    expect(after.meta.summary.totalCount).toBe(before.meta.summary.totalCount + 1);
    expect(after.meta.summary.verifiedCount).toBe(before.meta.summary.verifiedCount);
    expect((await reviews.listPublic(scoped)).meta.summary).toEqual(page.meta.summary);
  });

  it('audits each transition once, rejects stale decisions and rolls back on audit failure', async () => {
    const row = await reviews.create(userId, input(await createBooking(), 4));
    const visible = {
      moderationStatus: Status.VISIBLE,
      expectedModeratedAt: null,
      reason: 'Reviewed feedback',
    };
    const previous = (await profile()).ratingAvg;
    await expect(reviews.moderate('invalid-actor', row.id, visible)).rejects.toMatchObject({
      code: 'P2003',
    });
    expect((await profile()).ratingAvg).toBe(previous);
    expect(await db.review.findUnique({ where: { id: row.id } })).toMatchObject({
      isPublished: false,
      moderatedAt: null,
    });
    const approved = await reviews.moderate(adminId, row.id, visible);
    expect(approved?.moderatedBy).toBe(adminId);
    expect(await reviews.moderate(adminId, row.id, visible)).toEqual(approved);
    const logs = () => db.adminAuditLog.findMany({ where: { entityId: row.id } });
    expect(await logs()).toMatchObject([
      { action: 'REVIEW_MODERATED', afterJson: { reason: visible.reason } },
    ]);
    const target = approved!.moderatedAt!.toISOString();
    const competing = await Promise.allSettled(
      [Status.HIDDEN, Status.FLAGGED].map((moderationStatus) =>
        reviews.moderate(adminId, row.id, { moderationStatus, expectedModeratedAt: target }),
      ),
    );
    expect(competing.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(competing.find((r) => r.status === 'rejected')).toMatchObject({
      reason: { status: 409 },
    });
    expect(await logs()).toHaveLength(2);
    expect((await profile()).ratingAvg).toBe(previous);
    const scoped = () => reviews.listPublic({ ...query, astrologerId, rating: 4 });
    for (const moderationStatus of [Status.FLAGGED, Status.HIDDEN, Status.VISIBLE]) {
      const updated = await reviews.moderate(adminId, row.id, { moderationStatus });
      expect(updated?.isPublished).toBe(moderationStatus === Status.VISIBLE);
      const admin = await reviews.listAdmin({ ...query, moderationStatus, rating: 4 });
      expect(admin.items.find((r) => r.id === row.id)?.booking?.status).toBe('COMPLETED');
      expect(admin.meta.summary.totalCount).toBeGreaterThanOrEqual(admin.meta.total);
      expect((await scoped()).meta.total).toBe(moderationStatus === Status.VISIBLE ? 1 : 0);
    }
    expect((await scoped()).meta.summary.averageRating).toBeCloseTo(
      (await profile()).ratingAvg,
      12,
    );
    await expect(reviews.moderate(adminId, 'missing', visible)).rejects.toMatchObject({
      status: 404,
    });
  });
});
