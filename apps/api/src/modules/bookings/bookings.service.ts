import { requireOpenPlatform } from '../platform/policy';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import * as crypto from 'crypto';
import {
  AstrologerVerificationStatus,
  BookingStatus,
  ConsultationFormat,
  ConsultationStatus,
  ServiceCategory,
} from '@astrodev/types';
import { normalizePagination } from '@astrodev/utils';
import type { CreateBookingInput } from '@astrodev/validations';
import { PrismaService } from '../../database/prisma.service';
import { JobsService } from '../../jobs/jobs.module';
import { eligibleBookings } from '../reviews/eligibility';
import { AvailabilityService } from '../services/availability.service';
import { WalletService } from '../wallet/wallet.service';
import { stripBookingSessionModerationFields } from '../consultations/session-privacy';

export function isPrismaUniqueConstraintError(err: unknown, depth = 0): boolean {
  if (depth > 5 || typeof err !== 'object' || err === null) return false;
  const record = err as { code?: unknown; cause?: unknown };
  if (record.code === 'P2002') return true;
  return record.cause ? isPrismaUniqueConstraintError(record.cause, depth + 1) : false;
}

export function isPostgresExclusionConstraintError(err: unknown, depth = 0): boolean {
  if (depth > 5 || typeof err !== 'object' || err === null) return false;
  const record = err as {
    code?: unknown;
    message?: unknown;
    cause?: unknown;
    meta?: {
      code?: unknown;
      message?: unknown;
      driverAdapterError?: { cause?: { originalCode?: unknown; originalMessage?: unknown } };
    };
  };

  if (
    record.code === '23P01' ||
    record.meta?.code === '23P01' ||
    record.meta?.driverAdapterError?.cause?.originalCode === '23P01'
  ) {
    return true;
  }

  const text = [
    typeof record.message === 'string' ? record.message : '',
    typeof record.meta?.message === 'string' ? record.meta.message : '',
    typeof record.meta?.driverAdapterError?.cause?.originalMessage === 'string'
      ? record.meta.driverAdapterError.cause.originalMessage
      : '',
  ].join(' ');

  if (/23P01|booking_slots_no_overlap_excl|exclusion constraint/i.test(text)) {
    return true;
  }

  return record.cause ? isPostgresExclusionConstraintError(record.cause, depth + 1) : false;
}

export function isSlotConflictError(err: unknown): boolean {
  return isPostgresExclusionConstraintError(err) || isPrismaUniqueConstraintError(err);
}

@Injectable()
export class BookingsService {
  private readonly availability: AvailabilityService;

  constructor(
    private readonly prisma: PrismaService,
    private readonly jobs: JobsService,
    private readonly walletService: WalletService,
    @Optional() availabilityService?: AvailabilityService,
  ) {
    this.availability = availabilityService ?? new AvailabilityService(prisma);
  }

  private async reserveSlotAtomically(
    tx: Prisma.TransactionClient,
    astrologerId: string,
    slotStart: Date,
    slotEnd: Date,
    bookingId: string,
    replaceExisting = false,
  ) {
    // Serialize overlapping GiST inserts before releasing an old reservation. Without
    // this, concurrent inserts can wait on each other instead of returning 23P01.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended('booking_slots:' || ${astrologerId}::text, 0))`;
    if (replaceExisting) {
      await tx.bookingSlot.updateMany({
        where: { bookingId },
        data: { isReserved: false, bookingId: null },
      });
    }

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

    try {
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
      if (isSlotConflictError(err)) {
        throw new ConflictException({
          code: 'SLOT_ALREADY_BOOKED',
          message: 'This consultation slot has already been reserved. Please pick another time.',
        });
      }
      throw err;
    }
  }

  private getRateForFormat(
    astrologer: {
      chatRatePaisePerMin: number;
      audioRatePaisePerMin: number;
      videoRatePaisePerMin: number;
    },
    format: ConsultationFormat,
  ): number {
    if (!Object.values(ConsultationFormat).includes(format)) {
      throw new BadRequestException({
        code: 'INVALID_FORMAT',
        message: 'Unsupported consultation format.',
      });
    }

    const rate =
      format === ConsultationFormat.VIDEO
        ? astrologer.videoRatePaisePerMin
        : format === ConsultationFormat.AUDIO
          ? astrologer.audioRatePaisePerMin
          : astrologer.chatRatePaisePerMin;

    if (!Number.isInteger(rate) || rate <= 0) {
      throw new BadRequestException({
        code: 'INVALID_CONSULTATION_RATE',
        message: 'Astrologer consultation rate is invalid.',
      });
    }
    return rate;
  }

  private assertAstrologerBookable(
    astrologer: {
      id: string;
      isOnline: boolean;
      verifiedStatus?: string | null;
      user?: { isActive: boolean; deletedAt: Date | null } | null;
    } | null,
    isInstant: boolean,
  ): asserts astrologer is NonNullable<typeof astrologer> {
    if (!astrologer) {
      throw new NotFoundException({
        code: 'ASTROLOGER_NOT_FOUND',
        message: 'Astrologer not found',
      });
    }

    if (
      astrologer.verifiedStatus !== undefined &&
      astrologer.verifiedStatus !== null &&
      astrologer.verifiedStatus !== AstrologerVerificationStatus.VERIFIED
    ) {
      throw new BadRequestException({
        code: 'ASTROLOGER_UNAVAILABLE',
        message: 'Selected astrologer is not currently verified for bookings.',
      });
    }

    if (astrologer.user && (!astrologer.user.isActive || astrologer.user.deletedAt !== null)) {
      throw new BadRequestException({
        code: 'ASTROLOGER_UNAVAILABLE',
        message: 'Selected astrologer account is currently inactive.',
      });
    }

    if (isInstant && !astrologer.isOnline) {
      throw new BadRequestException({
        code: 'ASTROLOGER_OFFLINE',
        message: 'Astrologer is currently offline. Please select a scheduled slot or try later.',
      });
    }
  }

  private async resolveOwnedBirthProfileId(
    tx: Prisma.TransactionClient,
    userId: string,
    input: CreateBookingInput,
  ): Promise<string | undefined> {
    if (input.birthProfileId) {
      const birthProfileDelegate = (tx as unknown as PrismaService).birthProfile;
      const existingProfile =
        typeof birthProfileDelegate.findFirst === 'function'
          ? await birthProfileDelegate.findFirst({
              where: { id: input.birthProfileId, deletedAt: null },
            })
          : await birthProfileDelegate.findUnique({
              where: { id: input.birthProfileId },
            });

      if (!existingProfile || existingProfile.deletedAt) {
        throw new NotFoundException({
          code: 'BIRTH_PROFILE_NOT_FOUND',
          message: 'Birth profile not found.',
        });
      }

      if (existingProfile.userId !== userId) {
        throw new ForbiddenException({
          code: 'BIRTH_PROFILE_FORBIDDEN',
          message: 'You do not have permission to use the selected birth profile.',
        });
      }

      return existingProfile.id;
    }

    if (input.birthDetails) {
      const createdProfile = await tx.birthProfile.create({
        data: {
          userId,
          ...input.birthDetails,
        },
      });
      return createdProfile.id;
    }

    return undefined;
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
        return stripBookingSessionModerationFields(existing);
      }
    }

    await requireOpenPlatform(this.prisma);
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
      throw new NotFoundException({
        code: 'SERVICE_NOT_FOUND',
        message: 'Selected service not found',
      });
    }
    if (service.category !== ServiceCategory.CONSULTATION) {
      throw new BadRequestException({
        code: 'INVALID_CONSULTATION_SERVICE',
        message: 'Selected service is not a consultation service.',
      });
    }
    if (!Number.isInteger(service.durationMinutes) || service.durationMinutes < 15) {
      throw new BadRequestException({
        code: 'INVALID_DURATION',
        message: 'Service consultation duration must be at least 15 minutes.',
      });
    }

    const astrologer = await this.prisma.astrologer.findFirst({
      where: input.astrologerId
        ? { OR: [{ id: input.astrologerId }, { slug: input.astrologerId }] }
        : { slug: 'acharya-dev-sharma' },
      include: {
        user: {
          select: { isActive: true, deletedAt: true },
        },
      },
    });
    this.assertAstrologerBookable(astrologer, input.isInstant);

    const slotStart =
      input.isInstant || !input.slotStartIso ? new Date() : new Date(input.slotStartIso);

    if (!input.isInstant) {
      await this.availability.assertSlotWithinAvailability(
        this.prisma,
        astrologer.id,
        slotStart,
        service.durationMinutes,
      );
    }

    const slotEnd = new Date(slotStart.getTime() + service.durationMinutes * 60_000);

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

        const policy = await requireOpenPlatform(tx, true);
        // Re-check service eligibility and duration under a shared lock so concurrent disable/edits cannot slip through.
        await tx.$executeRaw`SELECT id FROM services WHERE id = ${service.id} FOR SHARE`;
        const currentService = await tx.service.findFirst({
          where: { OR: [{ id: service.id }], isActive: true, deletedAt: null },
        });
        if (!currentService) {
          throw new NotFoundException({
            code: 'SERVICE_NOT_FOUND',
            message: 'Selected service is no longer available.',
          });
        }
        if (currentService.category !== ServiceCategory.CONSULTATION) {
          throw new BadRequestException({
            code: 'INVALID_CONSULTATION_SERVICE',
            message: 'Selected service is not a consultation service.',
          });
        }
        if (!Number.isInteger(currentService.durationMinutes) || currentService.durationMinutes < 15) {
          throw new BadRequestException({
            code: 'INVALID_DURATION',
            message: 'Service consultation duration must be at least 15 minutes.',
          });
        }
        const effectiveSlotEnd =
          currentService.durationMinutes === service.durationMinutes
            ? slotEnd
            : new Date(slotStart.getTime() + currentService.durationMinutes * 60_000);
        // A concurrent profile change must either precede this contract or wait for it.
        await tx.$executeRaw`SELECT id FROM astrologers WHERE id = ${astrologer.id} FOR SHARE`;
        const current = await tx.astrologer.findFirst({
          where: { OR: [{ id: astrologer.id }] },
          include: { user: { select: { isActive: true, deletedAt: true } } },
        });
        this.assertAstrologerBookable(current, input.isInstant);
        const ratePerMin = this.getRateForFormat(current, input.format);
        const birthProfileId = await this.resolveOwnedBirthProfileId(tx, userId, input);

        if (!input.isInstant) {
          await this.availability.assertSlotWithinAvailability(
            tx,
            astrologer.id,
            slotStart,
            currentService.durationMinutes,
          );
        }

        let isFreeTrial = false;
        if (input.format === ConsultationFormat.CHAT && input.isInstant && policy.freeTrialEnabled) {
          const claimedTrial = await tx.user.updateMany({
            where: { id: userId, isFirstChatFreeUsed: false },
            data: { isFirstChatFreeUsed: true },
          });
          isFreeTrial = claimedTrial.count === 1;
        }

        if (input.expectsFreeTrial && !isFreeTrial) {
          throw new ConflictException({
            code: 'FREE_TRIAL_UNAVAILABLE',
            message: 'The free trial is no longer available. Review the paid rate before booking.',
          });
        }

        const minimumHoldPaise = isFreeTrial ? 0 : ratePerMin * 5;
        const bookingCode = `AST-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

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
            scheduledEndAt: effectiveSlotEnd,
            isInstant: input.isInstant,
            isFreeTrial,
            estimatedPaise: isFreeTrial ? 0 : ratePerMin * currentService.durationMinutes,
            holdPaise: minimumHoldPaise,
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
          await this.reserveSlotAtomically(tx, astrologer.id, slotStart, effectiveSlotEnd, created.id);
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
            ratePaisePerMin: ratePerMin,
          },
        });

        await tx.notification.create({
          data: {
            userId,
            title: 'Consultation Booking Confirmed',
            body: `Your ${input.format.toLowerCase()} consultation (${bookingCode}) on "${input.topic}" with ${current.displayName} is confirmed.`,
          },
        });

        return { ...created, service: currentService, astrologer: current, session };
      });

      await this.jobs.enqueueNotification({
        userId,
        title: 'Booking Confirmed',
        body: `Booking ${booking.bookingCode} is confirmed.`,
      });

      return stripBookingSessionModerationFields(booking);
    } catch (err) {
      if (isSlotConflictError(err)) {
        if (input.idempotencyKey && isPrismaUniqueConstraintError(err)) {
          const existing = await this.prisma.booking.findUnique({
            where: { idempotencyKey: input.idempotencyKey },
            include: { service: true, astrologer: true, session: true },
          });
          if (existing && existing.userId === userId) {
            return stripBookingSessionModerationFields(existing);
          }
        }
        throw new ConflictException({
          code: 'SLOT_ALREADY_BOOKED',
          message: 'This consultation slot has already been reserved. Please pick another time.',
        });
      }
      throw err;
    }
  }

  async listUserBookings(userId: string, page?: number, limit?: number, reviewEligible = false) {
    const pg = normalizePagination(page, limit);
    if (reviewEligible) {
      return this.prisma.$transaction((tx) => eligibleBookings(tx, userId, pg), {
        isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
      });
    }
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
      items: items.map((item) => stripBookingSessionModerationFields(item)),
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
    return stripBookingSessionModerationFields(booking);
  }

  async rescheduleBooking(
    userId: string,
    bookingId: string,
    newSlotStartIso: string,
    reason?: string,
  ) {
    const newStart = new Date(newSlotStartIso);
    if (Number.isNaN(newStart.getTime())) {
      throw new BadRequestException({
        code: 'INVALID_SLOT',
        message: 'Rescheduled timestamp is invalid.',
      });
    }
    if (newStart.getTime() <= Date.now()) {
      throw new BadRequestException({
        code: 'SLOT_IN_PAST',
        message: 'Rescheduled slot must be in the future.',
      });
    }

    try {
      return await this.prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT id FROM bookings WHERE id = ${bookingId} FOR UPDATE`;
        const booking = await tx.booking.findFirst({
          where: { id: bookingId, userId, deletedAt: null },
          include: {
            service: true,
            astrologer: {
              include: { user: { select: { isActive: true, deletedAt: true } } },
            },
          },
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

        if (booking.astrologer) {
          this.assertAstrologerBookable(booking.astrologer, false);
        }

        await this.availability.assertSlotWithinAvailability(
          tx,
          booking.astrologerId,
          newStart,
          booking.service.durationMinutes,
        );

        const newEnd = new Date(newStart.getTime() + booking.service.durationMinutes * 60_000);

        await this.reserveSlotAtomically(tx, booking.astrologerId, newStart, newEnd, booking.id, true);

        const transitioned = await tx.booking.updateMany({
          where: {
            id: booking.id,
            userId,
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
    } catch (err) {
      if (isSlotConflictError(err)) {
        throw new ConflictException({
          code: 'SLOT_ALREADY_BOOKED',
          message: 'This consultation slot has already been reserved. Please pick another time.',
        });
      }
      throw err;
    }
  }

  async cancelBooking(userId: string, bookingId: string, reason: string) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT id FROM bookings WHERE id = ${bookingId} FOR UPDATE`;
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
          userId,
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

      const holdToReleasePaise = booking.isFreeTrial ? 0 : booking.holdPaise;
      if (holdToReleasePaise > 0) {
        await this.walletService.releaseHoldInTx(
          tx,
          userId,
          holdToReleasePaise,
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
