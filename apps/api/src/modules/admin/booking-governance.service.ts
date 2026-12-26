import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import {
  BookingStatus,
  ConsultationStatus,
  UserRole,
  WalletTransactionType,
} from '@astrodev/types';
import { normalizePagination } from '@astrodev/utils';
import type {
  AdminBookingStatusInput,
  AdminBookingsQueryInput,
} from '@astrodev/validations';
import { PrismaService } from '../../database/prisma.service';
import { ConsultationsService } from '../consultations/consultations.service';
import { stripSessionModerationFields } from '../consultations/session-privacy';
import { WalletService } from '../wallet/wallet.service';

const TERMINAL_BOOKING_STATUSES = new Set<string>([
  BookingStatus.COMPLETED,
  BookingStatus.CANCELLED,
  BookingStatus.NO_SHOW,
]);

const CLOSED_SESSION_STATUSES = new Set<string>([
  ConsultationStatus.COMPLETED,
  ConsultationStatus.CANCELLED,
]);

export const adminBookingSelect = {
  id: true,
  bookingCode: true,
  userId: true,
  astrologerId: true,
  serviceId: true,
  format: true,
  topic: true,
  notes: true,
  status: true,
  isInstant: true,
  isFreeTrial: true,
  scheduledStartAt: true,
  scheduledEndAt: true,
  estimatedPaise: true,
  holdPaise: true,
  cancellationNote: true,
  createdAt: true,
  updatedAt: true,
  user: { select: { id: true, fullName: true, phone: true } },
  service: { select: { id: true, name: true, slug: true } },
  astrologer: { select: { id: true, displayName: true } },
  session: {
    select: {
      id: true,
      status: true,
      startedAt: true,
      endedAt: true,
      billedSeconds: true,
      totalChargedPaise: true,
      endReason: true,
      remediesJson: true,
      summaryNote: true,
    },
  },
} satisfies Prisma.BookingSelect;

function istStartOfDay(isoDate: string): Date {
  return new Date(`${isoDate}T00:00:00.000+05:30`);
}

function istEndOfDay(isoDate: string): Date {
  return new Date(`${isoDate}T23:59:59.999+05:30`);
}

function invalidTransition(message: string): BadRequestException {
  return new BadRequestException({
    code: 'INVALID_STATUS_TRANSITION',
    message,
  });
}

@Injectable()
export class BookingGovernanceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly consultationsService: ConsultationsService,
    private readonly walletService: WalletService,
  ) {}

  async listBookings(query: AdminBookingsQueryInput) {
    const pg = normalizePagination(query.page, query.limit);
    const where: Prisma.BookingWhereInput = { deletedAt: null };

    if (query.status) {
      where.status = query.status;
    }
    if (query.format) {
      where.format = query.format;
    }
    if (query.from || query.to) {
      where.scheduledStartAt = {
        ...(query.from ? { gte: istStartOfDay(query.from) } : {}),
        ...(query.to ? { lte: istEndOfDay(query.to) } : {}),
      };
    }
    if (query.search) {
      where.OR = [
        { bookingCode: { contains: query.search, mode: 'insensitive' } },
        { topic: { contains: query.search, mode: 'insensitive' } },
        { user: { fullName: { contains: query.search, mode: 'insensitive' } } },
        { user: { phone: { contains: query.search, mode: 'insensitive' } } },
      ];
    }

    const [items, total] = await Promise.all([
      this.prisma.booking.findMany({
        where,
        select: adminBookingSelect,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: pg.skip,
        take: pg.limit,
      }),
      this.prisma.booking.count({ where }),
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

  private async assertPendingPaymentConfirmableInTx(
    tx: Prisma.TransactionClient,
    booking: {
      id: string;
      userId: string;
      isFreeTrial: boolean;
      holdPaise: number;
      session: { id: string; status: string } | null;
    },
  ): Promise<void> {
    if (booking.session && CLOSED_SESSION_STATUSES.has(booking.session.status)) {
      throw invalidTransition(
        `Cannot confirm booking with closed consultation session (${booking.session.status}).`,
      );
    }

    if (booking.isFreeTrial) {
      return;
    }

    if (booking.holdPaise <= 0) {
      throw invalidTransition(
        'Cannot confirm paid booking without a positive wallet hold reservation.',
      );
    }

    const holdKey = `booking_hold_${booking.id}`;
    const releaseKey = `booking_release_${booking.id}`;

    // Lock wallet row (global order: bookings -> wallets) to prevent concurrent release/debit races.
    await tx.$executeRaw`SELECT id FROM wallets WHERE user_id = ${booking.userId} FOR UPDATE`;

    const [holdTx, releaseTx, wallet, billTx] = await Promise.all([
      tx.walletTransaction.findUnique({ where: { idempotencyKey: holdKey } }),
      tx.walletTransaction.findUnique({ where: { idempotencyKey: releaseKey } }),
      tx.wallet.findUnique({ where: { userId: booking.userId } }),
      booking.session?.id
        ? tx.walletTransaction.findUnique({
            where: { idempotencyKey: `consult_bill_${booking.session.id}` },
          })
        : Promise.resolve(null),
    ]);

    if (!holdTx) {
      throw invalidTransition(
        'Cannot confirm booking: no active wallet hold found for this booking.',
      );
    }
    if (
      holdTx.userId !== booking.userId ||
      holdTx.referenceType !== 'BOOKING' ||
      holdTx.referenceId !== booking.id ||
      holdTx.type !== WalletTransactionType.BOOKING_HOLD
    ) {
      throw invalidTransition(
        'Cannot confirm booking: wallet hold does not match this customer and booking.',
      );
    }

    const expectedHoldMarker = `(Hold ₹${(booking.holdPaise / 100).toFixed(2)})`;
    if (holdTx.description.includes('(Hold ₹') && !holdTx.description.includes(expectedHoldMarker)) {
      throw invalidTransition(
        'Cannot confirm booking: wallet hold amount does not match the required reservation amount.',
      );
    }

    if (releaseTx) {
      throw invalidTransition(
        'Cannot confirm booking: wallet hold for this booking has already been released.',
      );
    }
    if (billTx) {
      throw invalidTransition(
        'Cannot confirm booking: consultation for this booking has already been settled.',
      );
    }
    if (!wallet || wallet.lockedPaise < booking.holdPaise) {
      throw invalidTransition(
        'Cannot confirm booking: customer wallet does not have sufficient locked funds for the hold.',
      );
    }
  }

  async updateStatus(
    actorId: string,
    bookingId: string,
    input: AdminBookingStatusInput,
    ipAddress: string | null = null,
  ) {
    const targetStatus = input.status;
    const reason = input.reason;

    const result = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT id FROM bookings WHERE id = ${bookingId} FOR UPDATE`;

      const booking = await tx.booking.findFirst({
        where: { id: bookingId, deletedAt: null },
        include: {
          session: true,
          astrologer: { select: { id: true, userId: true, displayName: true } },
        },
      });

      if (!booking) {
        throw new NotFoundException({
          code: 'BOOKING_NOT_FOUND',
          message: 'Booking not found.',
        });
      }

      const fromStatus = booking.status;

      // Safe idempotent retry when booking is already in target status.
      if (fromStatus === targetStatus) {
        const current = await tx.booking.findUniqueOrThrow({
          where: { id: booking.id },
          select: adminBookingSelect,
        });
        return {
          booking: current,
          changed: false,
          postCommitEvents: [] as Array<{ sessionId: string; event: string; payload: unknown }>,
        };
      }

      if (TERMINAL_BOOKING_STATUSES.has(fromStatus)) {
        throw invalidTransition(
          `Terminal booking in status ${fromStatus} cannot be transitioned to ${targetStatus}.`,
        );
      }

      const postCommitEvents: Array<{ sessionId: string; event: string; payload: unknown }> = [];
      const changedFields = new Set<string>(['status']);
      let notificationTitle = 'Booking Status Updated';
      let notificationBody = `Your booking ${booking.bookingCode} status changed to ${targetStatus}. Reason: ${reason}`;
      let extraAfterJson: Record<string, unknown> = {};

      if (targetStatus === BookingStatus.CONFIRMED) {
        if (fromStatus !== BookingStatus.PENDING_PAYMENT) {
          throw invalidTransition(
            `Cannot transition booking from ${fromStatus} to ${BookingStatus.CONFIRMED}.`,
          );
        }
        await this.assertPendingPaymentConfirmableInTx(tx, booking);
        const transitioned = await tx.booking.updateMany({
          where: { id: booking.id, status: BookingStatus.PENDING_PAYMENT },
          data: { status: BookingStatus.CONFIRMED },
        });
        if (transitioned.count === 0) {
          throw invalidTransition('Booking state changed concurrently and could not be confirmed.');
        }
        await tx.bookingStatusHistory.create({
          data: {
            bookingId: booking.id,
            fromStatus,
            toStatus: BookingStatus.CONFIRMED,
            reason,
            changedBy: actorId,
          },
        });
        notificationTitle = 'Consultation Booking Confirmed';
        notificationBody = `Your booking ${booking.bookingCode} has been confirmed by Sansthan admin. Reason: ${reason}`;
      } else if (targetStatus === BookingStatus.IN_PROGRESS) {
        if (fromStatus !== BookingStatus.CONFIRMED && fromStatus !== BookingStatus.RESCHEDULED) {
          throw invalidTransition(
            `Cannot transition booking from ${fromStatus} to ${BookingStatus.IN_PROGRESS}.`,
          );
        }
        const started = await this.consultationsService.startSessionInTx(
          tx,
          booking.id,
          actorId,
          UserRole.ADMIN,
          { historyReason: reason },
        );
        if (started.changed) {
          changedFields.add('sessionStatus');
          extraAfterJson = { sessionStatus: started.updated.status };
          postCommitEvents.push({
            sessionId: started.updated.id,
            event: 'session:state',
            payload: stripSessionModerationFields(started.updated),
          });
        }
        notificationTitle = 'Consultation Started';
        notificationBody = `Your consultation ${booking.bookingCode} is now live. Reason: ${reason}`;
      } else if (targetStatus === BookingStatus.COMPLETED) {
        if (
          fromStatus !== BookingStatus.IN_PROGRESS &&
          fromStatus !== BookingStatus.CONFIRMED &&
          fromStatus !== BookingStatus.RESCHEDULED
        ) {
          throw invalidTransition(
            `Cannot transition booking from ${fromStatus} to ${BookingStatus.COMPLETED}.`,
          );
        }
        if (
          !booking.session ||
          !booking.session.startedAt ||
          CLOSED_SESSION_STATUSES.has(booking.session.status)
        ) {
          throw invalidTransition(
            'Cannot complete an unstarted consultation. Use CANCELLED or NO_SHOW where eligible.',
          );
        }
        const ended = await this.consultationsService.endSessionInTx(
          tx,
          booking.session.id,
          actorId,
          UserRole.ADMIN,
          {
            reason: 'COMPLETED_BY_ADMIN',
            historyReason: reason,
            bookingId: booking.id,
          },
        );
        changedFields.add('sessionStatus');
        extraAfterJson = {
          sessionStatus: ended.completed.status,
          billedSeconds: ended.completed.billedSeconds,
          totalChargedPaise: ended.completed.totalChargedPaise,
        };
        if (ended.wasWinner) {
          postCommitEvents.push({
            sessionId: ended.completed.id,
            event: 'session:end',
            payload: this.consultationsService.toEndEvent(ended.completed, UserRole.ADMIN),
          });
        }
        notificationTitle = 'Consultation Completed';
        notificationBody = `Your consultation ${booking.bookingCode} has been completed by Sansthan admin. Reason: ${reason}`;
      } else if (targetStatus === BookingStatus.CANCELLED) {
        if (fromStatus === BookingStatus.IN_PROGRESS) {
          throw invalidTransition(
            'In-progress consultations cannot be cancelled. Complete and settle the session to preserve incurred charges.',
          );
        }
        if (
          fromStatus !== BookingStatus.PENDING_PAYMENT &&
          fromStatus !== BookingStatus.CONFIRMED &&
          fromStatus !== BookingStatus.RESCHEDULED
        ) {
          throw invalidTransition(
            `Cannot transition booking from ${fromStatus} to ${BookingStatus.CANCELLED}.`,
          );
        }
        if (
          booking.session &&
          (booking.session.startedAt ||
            booking.session.status === ConsultationStatus.ACTIVE ||
            booking.session.status === ConsultationStatus.PAUSED ||
            booking.session.status === ConsultationStatus.COMPLETED)
        ) {
          throw invalidTransition(
            'Consultations that have already started cannot be cancelled. Complete and settle the session to preserve incurred charges.',
          );
        }

        const holdToReleasePaise = booking.isFreeTrial ? 0 : booking.holdPaise;
        const transitioned = await tx.booking.updateMany({
          where: {
            id: booking.id,
            status: fromStatus,
          },
          data: {
            status: BookingStatus.CANCELLED,
            cancellationNote: reason,
            holdPaise: 0,
          },
        });
        if (transitioned.count === 0) {
          throw invalidTransition('Booking state changed concurrently and could not be cancelled.');
        }

        await tx.bookingSlot.updateMany({
          where: { bookingId: booking.id },
          data: { isReserved: false, bookingId: null },
        });

        if (holdToReleasePaise > 0) {
          await this.walletService.releaseHoldInTx(
            tx,
            booking.userId,
            holdToReleasePaise,
            booking.id,
            `Admin cancelled booking ${booking.bookingCode}`,
          );
          changedFields.add('holdPaise');
        }

        if (booking.session && booking.session.status !== ConsultationStatus.CANCELLED) {
          await tx.consultationSession.updateMany({
            where: {
              id: booking.session.id,
              status: { in: [ConsultationStatus.SCHEDULED, ConsultationStatus.WAITING] },
              startedAt: null,
            },
            data: { status: ConsultationStatus.CANCELLED, endReason: 'ADMIN_CANCELLED' },
          });
          changedFields.add('sessionStatus');
          extraAfterJson = { sessionStatus: ConsultationStatus.CANCELLED };
          postCommitEvents.push({
            sessionId: booking.session.id,
            event: 'session:state',
            payload: {
              id: booking.session.id,
              bookingId: booking.id,
              status: ConsultationStatus.CANCELLED,
              endReason: 'ADMIN_CANCELLED',
            },
          });
        }

        changedFields.add('cancellationNote');
        await tx.bookingStatusHistory.create({
          data: {
            bookingId: booking.id,
            fromStatus,
            toStatus: BookingStatus.CANCELLED,
            reason,
            changedBy: actorId,
          },
        });
        notificationTitle = 'Booking Cancelled';
        notificationBody = `Booking ${booking.bookingCode} was cancelled by Sansthan admin. Any eligible wallet hold has been released. Reason: ${reason}`;
      } else if (targetStatus === BookingStatus.NO_SHOW) {
        if (fromStatus !== BookingStatus.CONFIRMED && fromStatus !== BookingStatus.RESCHEDULED) {
          throw invalidTransition(
            `Cannot transition booking from ${fromStatus} to ${BookingStatus.NO_SHOW}.`,
          );
        }
        const noShow = await this.consultationsService.markNoShowInTx(
          tx,
          booking.id,
          booking.astrologerId,
          actorId,
          reason,
          { requireOwnership: false, skipNotification: true },
        );
        if (!noShow.changed) {
          const current = await tx.booking.findUniqueOrThrow({
            where: { id: booking.id },
            select: adminBookingSelect,
          });
          return {
            booking: current,
            changed: false,
            postCommitEvents: [] as Array<{ sessionId: string; event: string; payload: unknown }>,
          };
        }
        if (booking.holdPaise > 0) changedFields.add('holdPaise');
        changedFields.add('sessionStatus');
        extraAfterJson = { sessionStatus: ConsultationStatus.CANCELLED, endReason: 'NO_SHOW' };
        if (noShow.sessionId) {
          postCommitEvents.push({
            sessionId: noShow.sessionId,
            event: 'session:state',
            payload: {
              id: noShow.sessionId,
              bookingId: booking.id,
              status: ConsultationStatus.CANCELLED,
              endReason: 'NO_SHOW',
            },
          });
        }
        notificationTitle = 'Consultation missed';
        notificationBody = `Booking ${booking.bookingCode} was marked no-show by Sansthan admin. Any wallet hold has been released. Reason: ${reason}`;
      } else {
        throw invalidTransition(`Unsupported target booking status: ${String(targetStatus)}.`);
      }

      const updated = await tx.booking.findUniqueOrThrow({
        where: { id: booking.id },
        select: adminBookingSelect,
      });

      await tx.notification.create({
        data: {
          userId: booking.userId,
          title: notificationTitle,
          body: notificationBody,
        },
      });

      await tx.adminAuditLog.create({
        data: {
          actorId,
          action: 'BOOKING_STATUS_UPDATED',
          entityType: 'BOOKING',
          entityId: booking.id,
          beforeJson: {
            status: fromStatus,
            holdPaise: booking.holdPaise,
          } as Prisma.InputJsonValue,
          afterJson: {
            status: updated.status,
            holdPaise: updated.holdPaise,
            reason,
            changedFields: [...changedFields],
            ...extraAfterJson,
          } as Prisma.InputJsonValue,
          ipAddress: ipAddress ?? null,
        },
      });

      return { booking: updated, changed: true, postCommitEvents };
    });

    for (const evt of result.postCommitEvents) {
      await this.consultationsService
        .emitToRoom(evt.sessionId, evt.event, evt.payload)
        .catch(() => undefined);
    }

    return result.booking;
  }
}
