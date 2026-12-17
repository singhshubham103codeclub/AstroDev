import { Prisma } from '@prisma/client';
import type { ReviewEligibleBooking } from '@astrodev/types';

// Shared by the booking picker, submission, verification badges and profile ratings.
// A scheduled session can be ended without starting it (equal timestamps).
export const completedConsultation = Prisma.sql`
  b.deleted_at IS NULL AND b.status = 'COMPLETED'
  AND s.status = 'COMPLETED' AND s.astrologer_id = b.astrologer_id
  AND s.ended_at > s.started_at`;

export const verifiedReview = Prisma.sql`
  r.is_verified AND r.user_id = b.user_id AND ${completedConsultation}`;

export function pageMeta(page: number, limit: number, total: number) {
  return { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) };
}

export async function eligibleBookings(
  tx: Prisma.TransactionClient,
  userId: string,
  pg: { page: number; limit: number; skip: number },
) {
  const eligible = Prisma.sql`
    FROM bookings b JOIN consultation_sessions s ON s.booking_id = b.id
    WHERE b.user_id = ${userId} AND ${completedConsultation}
      AND NOT EXISTS (SELECT 1 FROM reviews r WHERE r.booking_id = b.id AND r.user_id = b.user_id)`;
  const items = await tx.$queryRaw<ReviewEligibleBooking[]>`
    SELECT b.id, b.booking_code AS "bookingCode", b.format, s.ended_at AS "endedAt"
    ${eligible} ORDER BY s.ended_at DESC, b.id DESC LIMIT ${pg.limit} OFFSET ${pg.skip}`;
  const [count] = await tx.$queryRaw<
    { total: number }[]
  >`SELECT COUNT(*)::int AS total ${eligible}`;
  return { items, meta: pageMeta(pg.page, pg.limit, count?.total ?? 0) };
}
