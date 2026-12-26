import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import {
  ConsultationStatus,
  UserRole,
  type AdminConsultationStats,
} from '@astrodev/types';
import { normalizePagination } from '@astrodev/utils';
import type {
  AdminConsultationsQueryInput,
  ForceEndConsultationInput,
  ModerateConsultationInput,
} from '@astrodev/validations';
import { PrismaService } from '../../database/prisma.service';
import { ConsultationsService } from '../consultations/consultations.service';

const CLOSED_SESSION_STATUSES = new Set<string>([
  ConsultationStatus.COMPLETED,
  ConsultationStatus.CANCELLED,
]);

export const adminConsultationSelect = {
  id: true,
  bookingId: true,
  astrologerId: true,
  format: true,
  status: true,
  ratePaisePerMin: true,
  startedAt: true,
  endedAt: true,
  pausedAt: true,
  totalPausedSeconds: true,
  freeTrialSeconds: true,
  billedSeconds: true,
  totalChargedPaise: true,
  endReason: true,
  isFlagged: true,
  moderatorNote: true,
  remediesJson: true,
  summaryNote: true,
  createdAt: true,
  updatedAt: true,
  booking: {
    select: {
      id: true,
      bookingCode: true,
      topic: true,
      status: true,
      scheduledStartAt: true,
      scheduledEndAt: true,
      estimatedPaise: true,
      holdPaise: true,
      isFreeTrial: true,
      user: { select: { id: true, fullName: true, phone: true } },
    },
  },
  astrologer: {
    select: { id: true, displayName: true },
  },
} satisfies Prisma.ConsultationSessionSelect;

@Injectable()
export class ConsultationGovernanceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly consultationsService: ConsultationsService,
  ) {}

  async listConsultations(query: AdminConsultationsQueryInput) {
    const pg = normalizePagination(query.page, query.limit);
    const where: Prisma.ConsultationSessionWhereInput = {
      booking: { deletedAt: null },
    };

    if (query.status) {
      where.status = query.status;
    }
    if (query.flaggedOnly === true) {
      where.isFlagged = true;
    }
    if (query.search) {
      where.OR = [
        { booking: { bookingCode: { contains: query.search, mode: 'insensitive' } } },
        { booking: { topic: { contains: query.search, mode: 'insensitive' } } },
        { booking: { user: { fullName: { contains: query.search, mode: 'insensitive' } } } },
        { astrologer: { displayName: { contains: query.search, mode: 'insensitive' } } },
      ];
    }

    const baseWhere: Prisma.ConsultationSessionWhereInput = {
      booking: { deletedAt: null },
    };

    const [items, total, activeCount, waitingCount, completedCount, flaggedCount] =
      await Promise.all([
        this.prisma.consultationSession.findMany({
          where,
          select: adminConsultationSelect,
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          skip: pg.skip,
          take: pg.limit,
        }),
        this.prisma.consultationSession.count({ where }),
        this.prisma.consultationSession.count({
          where: { ...baseWhere, status: ConsultationStatus.ACTIVE },
        }),
        this.prisma.consultationSession.count({
          where: { ...baseWhere, status: ConsultationStatus.WAITING },
        }),
        this.prisma.consultationSession.count({
          where: { ...baseWhere, status: ConsultationStatus.COMPLETED },
        }),
        this.prisma.consultationSession.count({
          where: { ...baseWhere, isFlagged: true },
        }),
      ]);

    const stats: AdminConsultationStats = {
      activeCount,
      waitingCount,
      completedCount,
      flaggedCount,
    };

    return {
      items,
      meta: {
        page: pg.page,
        limit: pg.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / pg.limit)),
        stats,
      },
    };
  }

  async moderateConsultation(
    actorId: string,
    sessionId: string,
    input: ModerateConsultationInput,
    ipAddress: string | null = null,
  ) {
    const normalizedNote = input.moderatorNote.trim() || null;

    return this.prisma.$transaction(async (tx) => {
      const target = await tx.consultationSession.findFirst({
        where: {
          OR: [{ id: sessionId }, { bookingId: sessionId }],
          booking: { deletedAt: null },
        },
        select: { id: true },
      });
      if (!target) {
        throw new NotFoundException({
          code: 'SESSION_NOT_FOUND',
          message: 'Consultation session not found.',
        });
      }

      await tx.$executeRaw`SELECT id FROM consultation_sessions WHERE id = ${target.id} FOR UPDATE`;

      const current = await tx.consultationSession.findUniqueOrThrow({
        where: { id: target.id },
        select: adminConsultationSelect,
      });

      const changedFields: string[] = [];
      const beforeDiff: Record<string, unknown> = {};
      const afterDiff: Record<string, unknown> = {};

      if (current.isFlagged !== input.isFlagged) {
        changedFields.push('isFlagged');
        beforeDiff.isFlagged = current.isFlagged;
        afterDiff.isFlagged = input.isFlagged;
      }
      if ((current.moderatorNote ?? null) !== normalizedNote) {
        changedFields.push('moderatorNote');
        beforeDiff.moderatorNote = current.moderatorNote ?? null;
        afterDiff.moderatorNote = normalizedNote;
      }

      // Idempotent no-op: do not write duplicate audit logs for unchanged moderation state.
      if (changedFields.length === 0) {
        return current;
      }

      const updated = await tx.consultationSession.update({
        where: { id: target.id },
        data: {
          isFlagged: input.isFlagged,
          moderatorNote: normalizedNote,
        },
        select: adminConsultationSelect,
      });

      await tx.adminAuditLog.create({
        data: {
          actorId,
          action: 'SESSION_MODERATOR_NOTE',
          entityType: 'CONSULTATION_SESSION',
          entityId: target.id,
          beforeJson: beforeDiff as Prisma.InputJsonValue,
          afterJson: {
            ...afterDiff,
            changedFields,
          } as Prisma.InputJsonValue,
          ipAddress: ipAddress ?? null,
        },
      });

      return updated;
    });
  }

  async forceEndConsultation(
    actorId: string,
    sessionId: string,
    input: ForceEndConsultationInput,
    ipAddress: string | null = null,
  ) {
    const result = await this.prisma.$transaction(async (tx) => {
      const target = await tx.consultationSession.findFirst({
        where: {
          OR: [{ id: sessionId }, { bookingId: sessionId }],
          booking: { deletedAt: null },
        },
        select: { id: true, bookingId: true },
      });
      if (!target) {
        throw new NotFoundException({
          code: 'SESSION_NOT_FOUND',
          message: 'Consultation session not found.',
        });
      }

      // Acquire booking row lock first to preserve global lock ordering with ConsultationsService & BookingGovernanceService.
      await tx.$executeRaw`SELECT id FROM bookings WHERE id = ${target.bookingId} FOR UPDATE`;

      const session = await tx.consultationSession.findUniqueOrThrow({
        where: { id: target.id },
        include: {
          booking: {
            select: {
              id: true,
              userId: true,
              bookingCode: true,
              status: true,
              holdPaise: true,
            },
          },
        },
      });

      if (CLOSED_SESSION_STATUSES.has(session.status)) {
        throw new BadRequestException({
          code: 'SESSION_CLOSED',
          message: 'Consultation session is already closed.',
        });
      }

      if (
        !session.startedAt ||
        (session.status !== ConsultationStatus.ACTIVE &&
          session.status !== ConsultationStatus.PAUSED)
      ) {
        throw new BadRequestException({
          code: 'INVALID_STATUS_TRANSITION',
          message:
            'Unstarted consultation sessions cannot be force-ended through financial settlement. Cancel or mark the booking no-show where eligible.',
        });
      }

      // Keep private administrative reason strictly inside AdminAuditLog.afterJson.reason.
      // Never pass it to summaryNote, historyReason, Notification, or WebSocket events.
      const ended = await this.consultationsService.endSessionInTx(
        tx,
        session.id,
        actorId,
        UserRole.ADMIN,
        {
          reason: 'FORCE_ENDED_BY_ADMIN',
          historyReason: 'Consultation ended by administrator',
          bookingId: session.bookingId,
        },
      );

      if (!ended.wasWinner) {
        throw new BadRequestException({
          code: 'SESSION_CLOSED',
          message: 'Consultation session is already closed.',
        });
      }

      await tx.notification.create({
        data: {
          userId: session.booking.userId,
          title: 'Consultation Ended',
          body: `Your consultation ${session.booking.bookingCode} was ended by Sansthan admin.`,
        },
      });

      await tx.adminAuditLog.create({
        data: {
          actorId,
          action: 'SESSION_FORCE_ENDED',
          entityType: 'CONSULTATION_SESSION',
          entityId: session.id,
          beforeJson: {
            status: session.status,
            bookingStatus: session.booking.status,
            holdPaise: session.booking.holdPaise,
          } as Prisma.InputJsonValue,
          afterJson: {
            status: ConsultationStatus.COMPLETED,
            bookingStatus: 'COMPLETED',
            endReason: 'FORCE_ENDED_BY_ADMIN',
            billedSeconds: ended.completed.billedSeconds,
            totalChargedPaise: ended.completed.totalChargedPaise,
            reason: input.reason,
          } as Prisma.InputJsonValue,
          ipAddress: ipAddress ?? null,
        },
      });

      const consultation = await tx.consultationSession.findUniqueOrThrow({
        where: { id: session.id },
        select: adminConsultationSelect,
      });

      return {
        consultation,
        endEvent: {
          sessionId: ended.completed.id,
          payload: this.consultationsService.toEndEvent(ended.completed, UserRole.ADMIN),
        },
      };
    });

    // Emit session:end strictly after successful database commit.
    await this.consultationsService
      .emitToRoom(result.endEvent.sessionId, 'session:end', result.endEvent.payload)
      .catch(() => undefined);

    return result.consultation;
  }
}
