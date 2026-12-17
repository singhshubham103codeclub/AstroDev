import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, type ConsultationFormat } from '@prisma/client';
import type { PublicReviewSummary, PublicReviewItem } from '@astrodev/types';
import { normalizePagination } from '@astrodev/utils';
import type {
  AdminReviewsQueryInput,
  CreateReviewInput,
  ModerateReviewInput,
  PublicReviewsQueryInput,
} from '@astrodev/validations';
import { PrismaService } from '../../database/prisma.service';
import { JobsService } from '../../jobs/jobs.module';
import { completedConsultation, pageMeta, verifiedReview } from './eligibility';

const adminFields = {
  id: true,
  rating: true,
  topic: true,
  comment: true,
  format: true,
  createdAt: true,

  userId: true,
  bookingId: true,
  moderationStatus: true,
  isPublished: true,
  moderatedBy: true,
  moderatedAt: true,
  user: { select: { fullName: true } },
  booking: { select: { bookingCode: true, status: true, format: true } },
} satisfies Prisma.ReviewSelect;

const evidence = Prisma.sql`
  FROM reviews r
  LEFT JOIN bookings b ON b.id = r.booking_id
  LEFT JOIN consultation_sessions s ON s.booking_id = b.id`;
const published = Prisma.sql`r.is_published AND r.moderation_status = 'VISIBLE'`;
const snapshot = { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead };

// Never return the legacy is_verified default without checking the linked records.
async function attachVerification<T extends { id: string }>(
  tx: Prisma.TransactionClient,
  rows: T[],
) {
  if (!rows.length) return [];
  const verified = await tx.$queryRaw<{ id: string }[]>`
    SELECT r.id ${evidence}
    WHERE r.id IN (${Prisma.join(rows.map((row) => row.id))}) AND ${verifiedReview}`;
  const ids = new Set(verified.map((row) => row.id));
  return rows.map((row) => ({ ...row, isVerified: ids.has(row.id) }));
}

export function summarizeRatings(
  groups: { rating: number; count: number; verified: number }[],
): PublicReviewSummary {
  const totalCount = groups.reduce((sum, row) => sum + row.count, 0);
  const sum = groups.reduce((total, row) => total + row.rating * row.count, 0);
  return {
    totalCount,
    verifiedCount: groups.reduce((total, row) => total + row.verified, 0),
    averageRating: totalCount ? sum / totalCount : null,
    ratingHistogram: [5, 4, 3, 2, 1].map((stars) => {
      const count = groups.find((row) => row.rating === stars)?.count ?? 0;
      return {
        stars,
        count,
        percentage: totalCount ? Math.round((count * 10000) / totalCount) / 100 : 0,
      };
    }),
  };
}

@Injectable()
export class ReviewsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jobs: JobsService,
  ) {}

  async create(userId: string, input: CreateReviewInput) {
    const { review, alerts } = await this.prisma.$transaction(async (tx) => {
      const [booking] = await tx.$queryRaw<
        {
          userId: string;
          format: ConsultationFormat;
          eligible: boolean | null;
        }[]
      >`
        SELECT b.user_id AS "userId", b.format, (${completedConsultation}) AS eligible
        FROM bookings b LEFT JOIN consultation_sessions s ON s.booking_id = b.id
        WHERE b.id = ${input.bookingId} AND b.deleted_at IS NULL FOR SHARE OF b`;
      if (!booking)
        throw new NotFoundException({ code: 'BOOKING_NOT_FOUND', message: 'Booking not found.' });
      if (booking.userId !== userId) {
        throw new ForbiddenException({
          code: 'BOOKING_FORBIDDEN',
          message: 'This booking belongs to another customer.',
        });
      }
      if (!booking.eligible) {
        throw new BadRequestException({
          code: 'REVIEW_INELIGIBLE',
          message: 'A completed consultation is required.',
        });
      }
      const review = await tx.review
        .create({
          data: {
            userId,
            bookingId: input.bookingId,
            format: booking.format,
            rating: input.rating,
            comment: input.comment,
            topic: input.topic,
            isVerified: booking.eligible,
            moderationStatus: 'FLAGGED',
            isPublished: false,
          },
          select: { id: true, isPublished: true, moderationStatus: true },
        })
        .catch((error: unknown) => {
          if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
            throw new ConflictException({
              code: 'REVIEW_ALREADY_EXISTS',
              message: 'You have already reviewed this consultation.',
            });
          }
          throw error;
        });

      const admins =
        input.rating <= 2
          ? await tx.user.findMany({
              where: { role: { code: 'ADMIN' }, deletedAt: null, isActive: true },
              select: { id: true },
            })
          : [];
      const alerts = admins.map((admin) => ({
        userId: admin.id,
        title: 'Low rating needs review',
        body: `Review ${review.id} received ${input.rating}/5. Open the moderation queue.`,
      }));
      if (alerts.length) await tx.notification.createMany({ data: alerts });
      return { review, alerts };
    });
    // Only the winning insert dispatches jobs. The database notification survives a queue outage.
    await Promise.allSettled(alerts.map((alert) => this.jobs.enqueueNotification(alert)));
    return review;
  }

  listPublic(query: PublicReviewsQueryInput) {
    const pg = normalizePagination(query.page, query.limit);
    const scope = query.astrologerId
      ? Prisma.sql`${published} AND b.astrologer_id = ${query.astrologerId} AND ${verifiedReview}`
      : published;
    const filters = [scope];
    if (query.rating) filters.push(Prisma.sql`r.rating = ${query.rating}`);
    if (query.format) filters.push(Prisma.sql`r.format::text = ${query.format}`);
    if (query.topic) filters.push(Prisma.sql`strpos(lower(r.topic), lower(${query.topic})) > 0`);
    const filtered = Prisma.sql`${evidence} WHERE ${Prisma.join(filters, ' AND ')}`;
    const order = query.sort === 'highest' ? Prisma.sql`r.rating DESC,` : Prisma.empty;
    return this.prisma.$transaction(async (tx) => {
      const items = await tx.$queryRaw<PublicReviewItem[]>`
        SELECT r.id, r.rating, r.topic, r.comment, r.format, r.created_at AS "createdAt",
               COALESCE((${verifiedReview}), false) AS "isVerified"
        ${filtered} ORDER BY ${order} r.created_at DESC, r.id DESC LIMIT ${pg.limit} OFFSET ${pg.skip}`;
      const [count] = await tx.$queryRaw<
        { total: number }[]
      >`SELECT COUNT(*)::int AS total ${filtered}`;
      const groups = await tx.$queryRaw<{ rating: number; count: number; verified: number }[]>`
        SELECT r.rating, COUNT(*)::int AS count,
          (COUNT(*) FILTER (WHERE ${verifiedReview}))::int AS verified
        ${evidence} WHERE ${scope} GROUP BY r.rating`;
      return {
        items,
        meta: {
          ...pageMeta(pg.page, pg.limit, count?.total ?? 0),
          summary: summarizeRatings(groups),
        },
      };
    }, snapshot);
  }

  listAdmin(query: AdminReviewsQueryInput) {
    const pg = normalizePagination(query.page, query.limit);
    const where: Prisma.ReviewWhereInput = {
      ...(query.rating && { rating: query.rating }),
      ...(query.moderationStatus && { moderationStatus: query.moderationStatus }),
    };
    return this.prisma.$transaction(async (tx) => {
      const rows = await tx.review.findMany({
        where,
        select: adminFields,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: pg.skip,
        take: pg.limit,
      });
      const total = await tx.review.count({ where });
      const stats = await tx.review.aggregate({ _avg: { rating: true }, _count: true });
      const visibleCount = await tx.review.count({
        where: { moderationStatus: 'VISIBLE', isPublished: true },
      });
      const flaggedOrHiddenCount = await tx.review.count({
        where: { moderationStatus: { in: ['FLAGGED', 'HIDDEN'] } },
      });
      return {
        items: await attachVerification(tx, rows),
        meta: {
          ...pageMeta(pg.page, pg.limit, total),
          summary: {
            totalCount: stats._count,
            averageRating: stats._avg.rating,
            visibleCount,
            flaggedOrHiddenCount,
          },
        },
      };
    }, snapshot);
  }

  moderate(actorId: string, id: string, input: ModerateReviewInput) {
    return this.prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM reviews WHERE id = ${id} FOR UPDATE`;
        const before = await tx.review.findUnique({
          where: { id },
          select: {
            ...adminFields,
            booking: { select: { ...adminFields.booking.select, astrologerId: true } },
          },
        });
        if (!before)
          throw new NotFoundException({ code: 'REVIEW_NOT_FOUND', message: 'Review not found.' });
        const { moderationStatus, expectedModeratedAt } = input;
        const isPublished = moderationStatus === 'VISIBLE';
        if (
          before.moderationStatus === moderationStatus &&
          before.isPublished === isPublished &&
          before.moderatedAt
        ) {
          const current = await tx.review.findUniqueOrThrow({ where: { id }, select: adminFields });
          return (await attachVerification(tx, [current]))[0];
        }
        if (
          expectedModeratedAt !== undefined &&
          expectedModeratedAt !== (before.moderatedAt?.toISOString() ?? null)
        ) {
          throw new ConflictException({
            code: 'REVIEW_UPDATE_CONFLICT',
            message: 'Another administrator changed this review. Refresh and try again.',
          });
        }
        const moderatedAt = new Date(
          Math.max(Date.now(), (before.moderatedAt?.getTime() ?? 0) + 1),
        );
        const updated = await tx.review.update({
          where: { id },
          data: { moderationStatus, isPublished, moderatedBy: actorId, moderatedAt },
          select: adminFields,
        });
        if (before.booking) {
          const { astrologerId } = before.booking;
          // Serialize different review updates for one profile. Read the aggregate in the
          // next READ COMMITTED statement so a lock wait cannot leave a stale average.
          await tx.$queryRaw`SELECT id FROM astrologers WHERE id = ${astrologerId} FOR UPDATE`;
          const [rating] = await tx.$queryRaw<{ average: number }[]>`
          SELECT COALESCE(AVG(r.rating), 0)::float8 AS average ${evidence}
          WHERE b.astrologer_id = ${astrologerId} AND ${published} AND ${verifiedReview}`;
          await tx.astrologer.update({
            where: { id: astrologerId },
            data: { ratingAvg: rating!.average },
          });
        }
        await tx.adminAuditLog.create({
          data: {
            actorId,
            action: 'REVIEW_MODERATED',
            entityType: 'REVIEW',
            entityId: id,
            beforeJson: {
              moderationStatus: before.moderationStatus,
              isPublished: before.isPublished,
              moderatedBy: before.moderatedBy,
              moderatedAt: before.moderatedAt?.toISOString() ?? null,
            },
            afterJson: {
              moderationStatus,
              isPublished,
              moderatedBy: actorId,
              moderatedAt: moderatedAt.toISOString(),
              reason: input.reason ?? null,
            },
          },
        });
        return (await attachVerification(tx, [updated]))[0];
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
    );
  }
}
