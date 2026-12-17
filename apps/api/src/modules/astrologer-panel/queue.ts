import { Prisma } from '@prisma/client';
import type { AstrologerQueueQueryInput } from '@astrodev/validations';
import type { PrismaService } from '../../database/prisma.service';
import { pageMeta } from '../reviews/eligibility';

export const upcoming = ['CONFIRMED', 'RESCHEDULED', 'IN_PROGRESS'] as const;
export const bookingFields = {
  id: true,
  bookingCode: true,
  format: true,
  topic: true,
  status: true,
  scheduledStartAt: true,
  scheduledEndAt: true,
  isInstant: true,
  isFreeTrial: true,
  estimatedPaise: true,
  holdPaise: true,
  notes: true,
  cancellationNote: true,
  createdAt: true,
  user: { select: { id: true, fullName: true } },
  service: { select: { id: true, name: true, slug: true, durationMinutes: true } },
  birthProfile: {
    select: {
      id: true,
      label: true,
      fullName: true,
      gender: true,
      birthDate: true,
      birthTime: true,
      birthPlace: true,
      latitude: true,
      longitude: true,
      timezoneOffsetMinutes: true,
    },
  },
  session: {
    select: {
      id: true,
      status: true,
      ratePaisePerMin: true,
      startedAt: true,
      endedAt: true,
      billedSeconds: true,
      totalChargedPaise: true,
      remediesJson: true,
      summaryNote: true,
    },
  },
} satisfies Prisma.BookingSelect;

export function queue(
  db: PrismaService,
  astrologerId: string,
  { page, limit, format, statusGroup, search }: AstrologerQueueQueryInput,
) {
  const status: Prisma.BookingWhereInput['status'] =
    statusGroup === 'UPCOMING_LIVE'
      ? { in: [...upcoming] }
      : statusGroup === 'CANCELLED'
        ? { in: ['CANCELLED', 'NO_SHOW'] }
        : statusGroup === 'COMPLETED'
          ? 'COMPLETED'
          : undefined;
  const match = { contains: search?.replace(/[\\%_]/g, '\\$&'), mode: 'insensitive' as const };
  const where: Prisma.BookingWhereInput = {
    astrologerId,
    deletedAt: null,
    format,
    status,
    OR: search ? [{ bookingCode: match }, { user: { fullName: match } }] : undefined,
  };
  const direction = statusGroup === 'COMPLETED' || statusGroup === 'CANCELLED' ? 'desc' : 'asc';
  return db.$transaction(
    async (tx) => {
      const items = await tx.booking.findMany({
        where,
        select: bookingFields,
        orderBy: [{ scheduledStartAt: direction }, { id: direction }],
        skip: (page - 1) * limit,
        take: limit,
      });
      const total = await tx.booking.count({ where });
      return { items, meta: pageMeta(page, limit, total) };
    },
    { isolationLevel: 'RepeatableRead' },
  );
}
