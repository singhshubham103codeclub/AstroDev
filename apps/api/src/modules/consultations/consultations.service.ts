import { BadRequestException, ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { BookingStatus, ConsultationStatus, UserRole } from '@astrodev/types';
import { PrismaService } from '../../database/prisma.service';
import {
  RTC_MEDIA_PROVIDER,
  RtcMediaProvider,
} from '../../integrations/interfaces/providers.interface';
import { WalletService } from '../wallet/wallet.service';

@Injectable()
export class ConsultationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly walletService: WalletService,
    @Inject(RTC_MEDIA_PROVIDER) private readonly rtcProvider: RtcMediaProvider,
  ) {}

  private assertSessionAccess(
    actorUserId: string,
    actorRole: UserRole,
    bookingUserId: string,
    astrologerUserId: string,
  ) {
    if (actorRole === UserRole.ADMIN) return;
    if (actorRole === UserRole.CUSTOMER && bookingUserId !== actorUserId) {
      throw new ForbiddenException({ code: 'FORBIDDEN', message: 'Not your consultation session' });
    }
    if (actorRole === UserRole.ASTROLOGER && astrologerUserId !== actorUserId) {
      throw new ForbiddenException({ code: 'FORBIDDEN', message: 'Not assigned to this consultation' });
    }
  }

  async startSession(bookingId: string, actorUserId: string, actorRole: UserRole) {
    const booking = await this.prisma.booking.findUnique({
      where: { id: bookingId },
      include: { session: true, astrologer: true },
    });
    if (!booking) {
      throw new NotFoundException({ code: 'BOOKING_NOT_FOUND', message: 'Booking not found' });
    }
    this.assertSessionAccess(actorUserId, actorRole, booking.userId, booking.astrologer.userId);

    if (
      booking.status !== BookingStatus.CONFIRMED &&
      booking.status !== BookingStatus.RESCHEDULED &&
      booking.status !== BookingStatus.IN_PROGRESS
    ) {
      throw new BadRequestException({
        code: 'INVALID_BOOKING_STATUS',
        message: `Cannot start session for booking in status ${booking.status}.`,
      });
    }

    const session = booking.session;
    if (!session) {
      throw new NotFoundException({ code: 'SESSION_NOT_FOUND', message: 'Session not initialized' });
    }

    if (session.status === ConsultationStatus.ACTIVE) {
      return session;
    }
    if (
      session.status === ConsultationStatus.COMPLETED ||
      session.status === ConsultationStatus.CANCELLED
    ) {
      throw new BadRequestException({
        code: 'SESSION_CLOSED',
        message: `Session in status ${session.status} cannot be restarted.`,
      });
    }

    return this.prisma.$transaction(async (tx) => {
      const transitioned = await tx.consultationSession.updateMany({
        where: {
          id: session.id,
          status: {
            in: [
              ConsultationStatus.SCHEDULED,
              ConsultationStatus.WAITING,
              ConsultationStatus.PAUSED,
            ],
          },
        },
        data: {
          status: ConsultationStatus.ACTIVE,
          startedAt: session.startedAt ?? new Date(),
          lastHeartbeatAt: new Date(),
        },
      });

      if (transitioned.count > 0 && booking.status !== BookingStatus.IN_PROGRESS) {
        await tx.booking.update({
          where: { id: booking.id },
          data: { status: BookingStatus.IN_PROGRESS },
        });
        await tx.bookingStatusHistory.create({
          data: {
            bookingId: booking.id,
            fromStatus: booking.status,
            toStatus: BookingStatus.IN_PROGRESS,
            reason: 'Consultation session started',
            changedBy: actorUserId,
          },
        });
      }

      return tx.consultationSession.findUniqueOrThrow({
        where: { id: session.id },
        include: { messages: { orderBy: { createdAt: 'asc' } }, booking: true, astrologer: true },
      });
    });
  }

  async getSession(sessionId: string, actorUserId: string, actorRole: UserRole) {
    const session = await this.prisma.consultationSession.findFirst({
      where: { OR: [{ id: sessionId }, { bookingId: sessionId }] },
      include: {
        booking: {
          include: {
            service: true,
            birthProfile: true,
            user: { select: { id: true, fullName: true } },
          },
        },
        astrologer: true,
        messages: { orderBy: { createdAt: 'asc' } },
      },
    });
    if (!session) {
      throw new NotFoundException({ code: 'SESSION_NOT_FOUND', message: 'Consultation session not found' });
    }
    this.assertSessionAccess(
      actorUserId,
      actorRole,
      session.booking.userId,
      session.astrologer.userId,
    );
    return session;
  }

  async saveMessage(
    sessionId: string,
    senderId: string,
    senderRole: UserRole,
    content: string,
    messageType = 'TEXT',
  ) {
    const session = await this.prisma.consultationSession.findUnique({
      where: { id: sessionId },
      include: { booking: true, astrologer: true },
    });
    if (!session) {
      throw new NotFoundException({ code: 'SESSION_NOT_FOUND', message: 'Session not found' });
    }
    this.assertSessionAccess(senderId, senderRole, session.booking.userId, session.astrologer.userId);

    if (
      session.status === ConsultationStatus.COMPLETED ||
      session.status === ConsultationStatus.CANCELLED
    ) {
      throw new BadRequestException({
        code: 'SESSION_CLOSED',
        message: 'Cannot post messages to a closed consultation session.',
      });
    }

    return this.prisma.consultationMessage.create({
      data: {
        sessionId: session.id,
        senderId,
        senderRole,
        messageType,
        content,
      },
    });
  }

  async heartbeat(sessionId: string) {
    return this.prisma.consultationSession.update({
      where: { id: sessionId },
      data: { lastHeartbeatAt: new Date() },
    });
  }

  async endSession(sessionId: string, actorUserId: string, actorRole: UserRole, summaryNote?: string) {
    const initialSession = await this.prisma.consultationSession.findFirst({
      where: { OR: [{ id: sessionId }, { bookingId: sessionId }] },
      include: { booking: true, astrologer: true },
    });
    if (!initialSession) {
      throw new NotFoundException({ code: 'SESSION_NOT_FOUND', message: 'Session not found' });
    }
    this.assertSessionAccess(
      actorUserId,
      actorRole,
      initialSession.booking.userId,
      initialSession.astrologer.userId,
    );

    if (initialSession.status === ConsultationStatus.COMPLETED) {
      return initialSession;
    }
    if (initialSession.status === ConsultationStatus.CANCELLED) {
      throw new BadRequestException({
        code: 'SESSION_CANCELLED',
        message: 'Cancelled consultation sessions cannot be completed.',
      });
    }

    return this.prisma.$transaction(async (tx) => {
      const transitioned = await tx.consultationSession.updateMany({
        where: {
          id: initialSession.id,
          status: {
            notIn: [ConsultationStatus.COMPLETED, ConsultationStatus.CANCELLED],
          },
        },
        data: {
          status: ConsultationStatus.COMPLETED,
        },
      });

      if (transitioned.count === 0) {
        const latest = await tx.consultationSession.findUniqueOrThrow({
          where: { id: initialSession.id },
        });
        if (latest.status === ConsultationStatus.COMPLETED) {
          return latest;
        }
        throw new BadRequestException({
          code: 'SESSION_CANCELLED',
          message: 'Cancelled consultation sessions cannot be completed.',
        });
      }

      const endedAt = new Date();
      const startedAt = initialSession.startedAt ?? endedAt;
      const elapsedSeconds = Math.max(0, Math.floor((endedAt.getTime() - startedAt.getTime()) / 1000));
      const billedMinutes = elapsedSeconds === 0 ? 0 : Math.ceil(elapsedSeconds / 60);
      const requestedChargePaise = initialSession.booking.isFreeTrial
        ? 0
        : billedMinutes * initialSession.ratePaisePerMin;
      const holdPaise = initialSession.booking.isFreeTrial
        ? 0
        : initialSession.ratePaisePerMin * 5;

      const settlement = await this.walletService.settleConsultationInTx(
        tx,
        initialSession.booking.userId,
        holdPaise,
        requestedChargePaise,
        initialSession.id,
        initialSession.bookingId,
        `Consultation billing (${billedMinutes} min @ ₹${Math.round(initialSession.ratePaisePerMin / 100)}/min)`,
      );

      const completed = await tx.consultationSession.update({
        where: { id: initialSession.id },
        data: {
          status: ConsultationStatus.COMPLETED,
          endedAt,
          billedSeconds: elapsedSeconds,
          totalChargedPaise: settlement.actualChargedPaise,
          ...(summaryNote ? { summaryNote } : {}),
        },
      });

      await tx.booking.update({
        where: { id: initialSession.bookingId },
        data: { status: BookingStatus.COMPLETED },
      });

      await tx.bookingStatusHistory.create({
        data: {
          bookingId: initialSession.bookingId,
          fromStatus: initialSession.booking.status,
          toStatus: BookingStatus.COMPLETED,
          reason: 'Consultation session completed',
          changedBy: actorUserId,
        },
      });

      return completed;
    });
  }

  async issueMediaToken(sessionId: string, actorUserId: string, actorRole: UserRole) {
    const session = await this.getSession(sessionId, actorUserId, actorRole);
    return this.rtcProvider.issueParticipantToken({
      roomId: session.roomId,
      userId: actorUserId,
      displayName: actorRole === UserRole.ASTROLOGER ? session.astrologer.displayName : session.booking.user.fullName,
      role: actorRole === UserRole.ASTROLOGER ? 'HOST' : 'GUEST',
      format: session.format === 'AUDIO' ? 'AUDIO' : 'VIDEO',
    });
  }
}
