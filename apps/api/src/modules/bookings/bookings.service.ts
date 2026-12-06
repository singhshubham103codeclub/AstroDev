import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { BookingStatus, ConsultationFormat } from '@astrodev/types';
import { normalizePagination } from '@astrodev/utils';
import type { CreateBookingInput } from '@astrodev/validations';
import { PrismaService } from '../../database/prisma.service';
import { JobsService } from '../../jobs/jobs.module';

@Injectable()
export class BookingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jobs: JobsService,
  ) {}

  async createBooking(userId: string, input: CreateBookingInput) {
    if (input.idempotencyKey) {
      const existing = await this.prisma.booking.findUnique({
        where: { idempotencyKey: input.idempotencyKey },
        include: { service: true, astrologer: true, session: true },
      });
      if (existing) return existing;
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
    const slotEnd = new Date(slotStart.getTime() + service.durationMinutes * 60000);

    const booking = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.findUniqueOrThrow({
        where: { id: userId },
        include: { wallet: true },
      });

      const isFreeTrial =
        input.format === ConsultationFormat.CHAT && !user.isFirstChatFreeUsed && input.isInstant;

      const minimumHoldPaise = isFreeTrial ? 0 : ratePerMin * 5;
      const availablePaise = (user.wallet?.balancePaise ?? 0) - (user.wallet?.lockedPaise ?? 0);

      if (availablePaise < minimumHoldPaise) {
        throw new BadRequestException({
          code: 'INSUFFICIENT_WALLET_BALANCE',
          message: `Minimum ₹${Math.ceil(minimumHoldPaise / 100)} wallet balance required to book this ${input.format.toLowerCase()} consultation.`,
        });
      }

      // Prevent double booking via unique constraint on scheduled slots
      if (!input.isInstant && input.slotStartIso) {
        const collision = await tx.bookingSlot.findUnique({
          where: {
            astrologerId_slotStartUtc: {
              astrologerId: astrologer.id,
              slotStartUtc: slotStart,
            },
          },
        });
        if (collision && collision.isReserved) {
          throw new ConflictException({
            code: 'SLOT_ALREADY_BOOKED',
            message: 'This consultation slot has already been reserved. Please pick another time.',
          });
        }
      }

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

      if (!input.isInstant && input.slotStartIso) {
        await tx.bookingSlot.upsert({
          where: {
            astrologerId_slotStartUtc: {
              astrologerId: astrologer.id,
              slotStartUtc: slotStart,
            },
          },
          update: { isReserved: true, bookingId: created.id, slotEndUtc: slotEnd },
          create: {
            astrologerId: astrologer.id,
            slotStartUtc: slotStart,
            slotEndUtc: slotEnd,
            isReserved: true,
            bookingId: created.id,
          },
        });
      }

      await tx.bookingStatusHistory.create({
        data: {
          bookingId: created.id,
          toStatus: BookingStatus.CONFIRMED,
          reason: input.isInstant ? 'Instant Sanctuary Request' : 'Scheduled Slot Confirmed',
          changedBy: userId,
        },
      });

      if (isFreeTrial) {
        await tx.user.update({
          where: { id: userId },
          data: { isFirstChatFreeUsed: true },
        });
      }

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
    return this.prisma.$transaction(async (tx) => {
      const booking = await tx.booking.findFirst({
        where: { id: bookingId, userId, deletedAt: null },
        include: { service: true },
      });
      if (!booking) {
        throw new NotFoundException({ code: 'BOOKING_NOT_FOUND', message: 'Booking not found' });
      }
      if (booking.status === BookingStatus.COMPLETED || booking.status === BookingStatus.CANCELLED) {
        throw new BadRequestException({
          code: 'BOOKING_IMMUTABLE',
          message: 'Completed or cancelled bookings cannot be rescheduled.',
        });
      }

      const collision = await tx.bookingSlot.findUnique({
        where: {
          astrologerId_slotStartUtc: {
            astrologerId: booking.astrologerId,
            slotStartUtc: newStart,
          },
        },
      });
      if (collision && collision.isReserved && collision.bookingId !== booking.id) {
        throw new ConflictException({
          code: 'SLOT_ALREADY_BOOKED',
          message: 'Requested new slot is already reserved.',
        });
      }

      await tx.bookingSlot.updateMany({
        where: { bookingId: booking.id },
        data: { isReserved: false, bookingId: null },
      });

      const newEnd = new Date(newStart.getTime() + booking.service.durationMinutes * 60000);
      await tx.bookingSlot.upsert({
        where: {
          astrologerId_slotStartUtc: {
            astrologerId: booking.astrologerId,
            slotStartUtc: newStart,
          },
        },
        update: { isReserved: true, bookingId: booking.id, slotEndUtc: newEnd },
        create: {
          astrologerId: booking.astrologerId,
          slotStartUtc: newStart,
          slotEndUtc: newEnd,
          isReserved: true,
          bookingId: booking.id,
        },
      });

      const updated = await tx.booking.update({
        where: { id: booking.id },
        data: {
          status: BookingStatus.RESCHEDULED,
          scheduledStartAt: newStart,
          scheduledEndAt: newEnd,
        },
      });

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
      });
      if (!booking) {
        throw new NotFoundException({ code: 'BOOKING_NOT_FOUND', message: 'Booking not found' });
      }
      if (booking.status === BookingStatus.COMPLETED || booking.status === BookingStatus.CANCELLED) {
        throw new BadRequestException({
          code: 'BOOKING_CANNOT_CANCEL',
          message: 'This booking cannot be cancelled.',
        });
      }

      await tx.bookingSlot.updateMany({
        where: { bookingId: booking.id },
        data: { isReserved: false, bookingId: null },
      });

      const updated = await tx.booking.update({
        where: { id: booking.id },
        data: {
          status: BookingStatus.CANCELLED,
          cancellationNote: reason,
        },
      });

      await tx.consultationSession.updateMany({
        where: { bookingId: booking.id },
        data: { status: 'CANCELLED' },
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

      return updated;
    });
  }
}
