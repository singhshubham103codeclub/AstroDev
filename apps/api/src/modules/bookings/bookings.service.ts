import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { BookingStatus, ConsultationFormat, ConsultationStatus } from '@astrodev/types';
import { normalizePagination } from '@astrodev/utils';
import type { CreateBookingInput } from '@astrodev/validations';
import { PrismaService } from '../../database/prisma.service';
import { JobsService } from '../../jobs/jobs.module';
import { WalletService } from '../wallet/wallet.service';

function isPrismaUniqueConstraintError(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    (err as { code?: unknown }).code === 'P2002'
  );
}

@Injectable()
export class BookingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jobs: JobsService,
    private readonly walletService: WalletService,
  ) {}

  private async reserveSlotAtomically(
    tx: Prisma.TransactionClient,
    astrologerId: string,
    slotStart: Date,
    slotEnd: Date,
    bookingId: string,
  ) {
    const overlapping = await tx.bookingSlot.findFirst({
      where: {
        astrologerId,
        isReserved: true,
        bookingId: { not: bookingId },
        slotStartUtc: { lt: slotEnd },
        slotEndUtc: { gt: slotStart },
      },
    });
    if (overlapping) {
      throw new ConflictException({
        code: 'SLOT_ALREADY_BOOKED',
        message: 'This consultation slot overlaps an existing reserved slot. Please pick another time.',
      });
    }

    const claimed = await tx.bookingSlot.updateMany({
      where: {
        astrologerId,
        slotStartUtc: slotStart,
        isReserved: false,
      },
      data: {
        isReserved: true,
        bookingId,
        slotEndUtc: slotEnd,
      },
    });

    if (claimed.count > 0) {
      return;
    }

    try {
      await tx.bookingSlot.create({
        data: {
          astrologerId,
          slotStartUtc: slotStart,
          slotEndUtc: slotEnd,
          isReserved: true,
          bookingId,
        },
      });
    } catch (err) {
      if (isPrismaUniqueConstraintError(err)) {
        throw new ConflictException({
          code: 'SLOT_ALREADY_BOOKED',
          message: 'This consultation slot has already been reserved. Please pick another time.',
        });
      }
      throw err;
    }
  }

  async createBooking(userId: string, input: CreateBookingInput) {
    if (input.idempotencyKey) {
      const existing = await this.prisma.booking.findUnique({
        where: { idempotencyKey: input.idempotencyKey },
        include: { service: true, astrologer: true, session: true },
      });
      if (existing) {
        if (existing.userId !== userId) {
          throw new ConflictException({
            code: 'IDEMPOTENCY_KEY_CONFLICT',
            message: 'Idempotency key already belongs to another booking.',
          });
        }
        return existing;
      }
    }

    if (!input.isInstant && !input.slotStartIso) {
      throw new BadRequestException({
        code: 'SLOT_REQUIRED',
        message: 'Scheduled bookings require a valid slotStartIso timestamp.',
      });
    }

    const service = await this.prisma.service.findFirst({
      where: {
        OR: [{ id: input.serviceId }, { slug: input.serviceId }],
        isActive: true,
        deletedAt: null,
      },
    });
    if (!service) {
      throw new NotFoundException({ code: 'SERVICE_NOT_FOUND', message: 'Selected service not found' });
    }

    const astrologer = await this.prisma.astrologer.findFirst({
      where: input.astrologerId
        ? { OR: [{ id: input.astrologerId }, { slug: input.astrologerId }] }
        : { slug: 'acharya-dev-sharma' },
    });
    if (!astrologer) {
      throw new NotFoundException({ code: 'ASTROLOGER_NOT_FOUND', message: 'Astrologer not found' });
    }

    const ratePerMin =
      input.format === ConsultationFormat.VIDEO
        ? astrologer.videoRatePaisePerMin
        : input.format === ConsultationFormat.AUDIO
          ? astrologer.audioRatePaisePerMin
          : astrologer.chatRatePaisePerMin;

    const slotStart = input.isInstant || !input.slotStartIso
      ? new Date()
      : new Date(input.slotStartIso);

    if (!input.isInstant && slotStart.getTime() < Date.now() - 60_000) {
      throw new BadRequestException({
        code: 'SLOT_IN_PAST',
        message: 'Scheduled consultation slot must be in the future.',
      });
    }

    const slotEnd = new Date(slotStart.getTime() + service.durationMinutes * 60000);

    try {
      const booking = await this.prisma.$transaction(async (tx) => {
        if (input.idempotencyKey) {
          const dup = await tx.booking.findUnique({
            where: { idempotencyKey: input.idempotencyKey },
            include: { service: true, astrologer: true, session: true },
          });
          if (dup) {
            if (dup.userId !== userId) {
              throw new ConflictException({
                code: 'IDEMPOTENCY_KEY_CONFLICT',
                message: 'Idempotency key already belongs to another booking.',
              });
            }
            return dup;
          }
        }

        let isFreeTrial = false;
        if (input.format === ConsultationFormat.CHAT && input.isInstant) {
          const claimedTrial = await tx.user.updateMany({
            where: { id: userId, isFirstChatFreeUsed: false },
            data: { isFirstChatFreeUsed: true },
          });
          isFreeTrial = claimedTrial.count === 1;
        }

        const minimumHoldPaise = isFreeTrial ? 0 : ratePerMin * 5;

        let birthProfileId = input.birthProfileId;
        if (!birthProfileId && input.birthDetails) {
          const bp = await tx.birthProfile.create({
            data: {
              userId,
              ...input.birthDetails,
            },
          });
          birthProfileId = bp.id;
        }

        const bookingCode = `AST-${Date.now().toString(36).toUpperCase()}`;
        const created = await tx.booking.create({
          data: {
            bookingCode,
            userId,
            astrologerId: astrologer.id,
            serviceId: service.id,
            birthProfileId,
            format: input.format,
            topic: input.topic,
            status: BookingStatus.CONFIRMED,
            scheduledStartAt: slotStart,
            scheduledEndAt: slotEnd,
            isInstant: input.isInstant,
            isFreeTrial,
            estimatedPaise: isFreeTrial ? 0 : ratePerMin * service.durationMinutes,
            idempotencyKey: input.idempotencyKey,
            notes: input.notes,
          },
        });

        if (minimumHoldPaise > 0) {
          await this.walletService.holdBalanceInTx(
            tx,
            userId,
            minimumHoldPaise,
            created.id,
            `Consultation hold for ${bookingCode}`,
          );
        }

        if (!input.isInstant && input.slotStartIso) {
          await this.reserveSlotAtomically(tx, astrologer.id, slotStart, slotEnd, created.id);
        }

        await tx.bookingStatusHistory.create({
          data: {
            bookingId: created.id,
            toStatus: BookingStatus.CONFIRMED,
            reason: input.isInstant ? 'Instant Sanctuary Request' : 'Scheduled Slot Confirmed',
            changedBy: userId,
          },
        });

        const session = await tx.consultationSession.create({
          data: {
            bookingId: created.id,
            astrologerId: astrologer.id,
            format: input.format,
            roomId: `room_${created.id}`,
            ratePaisePerMin: isFreeTrial ? 0 : ratePerMin,
          },
        });

        await tx.notification.create({
          data: {
            userId,
            title: 'Consultation Booking Confirmed',
            body: `Your ${input.format.toLowerCase()} consultation (${bookingCode}) on "${input.topic}" with Acharya Dev Sharma is confirmed.`,
          },
        });

        return { ...created, service, astrologer, session };
      });

      await this.jobs.enqueueNotification({
        userId,
        title: 'Booking Confirmed',
        body: `Booking ${booking.bookingCode} is confirmed.`,
      });

      return booking;
    } catch (err) {
      if (isPrismaUniqueConstraintError(err) && input.idempotencyKey) {
        const existing = await this.prisma.booking.findUnique({
          where: { idempotencyKey: input.idempotencyKey },
          include: { service: true, astrologer: true, session: true },
        });
        if (existing && existing.userId === userId) {
          return existing;
        }
      }
      throw err;
    }
  }

  async listUserBookings(userId: string, page?: number, limit?: number) {
    const pg = normalizePagination(page, limit);
    const [items, total] = await Promise.all([
      this.prisma.booking.findMany({
        where: { userId, deletedAt: null },
        include: { service: true, astrologer: true, session: true },
        orderBy: { createdAt: 'desc' },
        skip: pg.skip,
        take: pg.limit,
      }),
      this.prisma.booking.count({ where: { userId, deletedAt: null } }),
    ]);

    return {
      items,
      meta: {
        page: pg.page,
        limit: pg.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / pg.limit)),
      },
    };
  }

  async getBooking(userId: string, bookingId: string) {
    const booking = await this.prisma.booking.findFirst({
      where: { id: bookingId, userId, deletedAt: null },
      include: {
        service: true,
        astrologer: true,
        session: true,
        birthProfile: true,
        statusHistory: { orderBy: { createdAt: 'asc' } },
      },
    });
    if (!booking) {
      throw new NotFoundException({ code: 'BOOKING_NOT_FOUND', message: 'Booking not found' });
    }
    return booking;
  }

  async rescheduleBooking(userId: string, bookingId: string, newSlotStartIso: string, reason?: string) {
    const newStart = new Date(newSlotStartIso);
    if (newStart.getTime() < Date.now() - 60_000) {
      throw new BadRequestException({
        code: 'SLOT_IN_PAST',
        message: 'Rescheduled slot must be in the future.',
      });
    }

    return this.prisma.$transaction(async (tx) => {
      const booking = await tx.booking.findFirst({
        where: { id: bookingId, userId, deletedAt: null },
        include: { service: true },
      });
      if (!booking) {
        throw new NotFoundException({ code: 'BOOKING_NOT_FOUND', message: 'Booking not found' });
      }
      if (
        booking.status !== BookingStatus.CONFIRMED &&
        booking.status !== BookingStatus.RESCHEDULED
      ) {
        throw new BadRequestException({
          code: 'BOOKING_IMMUTABLE',
          message: `Bookings in status ${booking.status} cannot be rescheduled.`,
        });
      }

      const newEnd = new Date(newStart.getTime() + booking.service.durationMinutes * 60000);

      await tx.bookingSlot.updateMany({
        where: { bookingId: booking.id },
        data: { isReserved: false, bookingId: null },
      });

      await this.reserveSlotAtomically(tx, booking.astrologerId, newStart, newEnd, booking.id);

      const transitioned = await tx.booking.updateMany({
        where: {
          id: booking.id,
          status: { in: [BookingStatus.CONFIRMED, BookingStatus.RESCHEDULED] },
        },
        data: {
          status: BookingStatus.RESCHEDULED,
          scheduledStartAt: newStart,
          scheduledEndAt: newEnd,
        },
      });
      if (transitioned.count === 0) {
        throw new BadRequestException({
          code: 'BOOKING_IMMUTABLE',
          message: 'Booking state changed concurrently and could not be rescheduled.',
        });
      }

      const updated = await tx.booking.findUniqueOrThrow({ where: { id: booking.id } });

      await tx.bookingStatusHistory.create({
        data: {
          bookingId: booking.id,
          fromStatus: booking.status,
          toStatus: BookingStatus.RESCHEDULED,
          reason: reason ?? 'Customer rescheduled slot',
          changedBy: userId,
        },
      });

      return updated;
    });
  }

  async cancelBooking(userId: string, bookingId: string, reason: string) {
    return this.prisma.$transaction(async (tx) => {
      const booking = await tx.booking.findFirst({
        where: { id: bookingId, userId, deletedAt: null },
        include: { session: true },
      });
      if (!booking) {
        throw new NotFoundException({ code: 'BOOKING_NOT_FOUND', message: 'Booking not found' });
      }
      if (
        booking.status !== BookingStatus.PENDING_PAYMENT &&
        booking.status !== BookingStatus.CONFIRMED &&
        booking.status !== BookingStatus.RESCHEDULED
      ) {
        throw new BadRequestException({
          code: 'BOOKING_CANNOT_CANCEL',
          message: `Bookings in status ${booking.status} cannot be cancelled.`,
        });
      }

      const transitioned = await tx.booking.updateMany({
        where: {
          id: booking.id,
          status: {
            in: [
              BookingStatus.PENDING_PAYMENT,
              BookingStatus.CONFIRMED,
              BookingStatus.RESCHEDULED,
            ],
          },
        },
        data: {
          status: BookingStatus.CANCELLED,
          cancellationNote: reason,
        },
      });
      if (transitioned.count === 0) {
        throw new BadRequestException({
          code: 'BOOKING_CANNOT_CANCEL',
          message: 'This booking can no longer be cancelled.',
        });
      }

      await tx.bookingSlot.updateMany({
        where: { bookingId: booking.id },
        data: { isReserved: false, bookingId: null },
      });

      const holdPaise =
        booking.isFreeTrial || !booking.session ? 0 : booking.session.ratePaisePerMin * 5;
      if (holdPaise > 0) {
        await this.walletService.releaseHoldInTx(
          tx,
          userId,
          holdPaise,
          booking.id,
          `Cancelled booking ${booking.bookingCode}`,
        );
      }

      await tx.consultationSession.updateMany({
        where: { bookingId: booking.id },
        data: { status: ConsultationStatus.CANCELLED },
      });

      await tx.bookingStatusHistory.create({
        data: {
          bookingId: booking.id,
          fromStatus: booking.status,
          toStatus: BookingStatus.CANCELLED,
          reason,
          changedBy: userId,
        },
      });

      return tx.booking.findUniqueOrThrow({ where: { id: booking.id } });
    });
  }
}
