import { ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { BookingStatus, ConsultationStatus, UserRole, WalletTransactionType } from '@astrodev/types';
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

  async startSession(bookingId: string, actorUserId: string, actorRole: UserRole) {
    const booking = await this.prisma.booking.findUnique({
      where: { id: bookingId },
      include: { session: true, astrologer: true },
    });
    if (!booking) {
      throw new NotFoundException({ code: 'BOOKING_NOT_FOUND', message: 'Booking not found' });
    }
    if (
      actorRole === UserRole.CUSTOMER &&
      booking.userId !== actorUserId
    ) {
      throw new ForbiddenException({ code: 'FORBIDDEN', message: 'Not your consultation booking' });
    }

    const session = booking.session;
    if (!session) {
      throw new NotFoundException({ code: 'SESSION_NOT_FOUND', message: 'Session not initialized' });
    }

    if (session.status === ConsultationStatus.ACTIVE) {
      return session;
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.consultationSession.update({
        where: { id: session.id },
        data: {
          status: ConsultationStatus.ACTIVE,
          startedAt: session.startedAt ?? new Date(),
          lastHeartbeatAt: new Date(),
        },
        include: { messages: { orderBy: { createdAt: 'asc' } }, booking: true, astrologer: true },
      });

      await tx.booking.update({
        where: { id: booking.id },
        data: { status: BookingStatus.IN_PROGRESS },
      });

      return updated;
    });
  }

  async getSession(sessionId: string, actorUserId: string, actorRole: UserRole) {
    const session = await this.prisma.consultationSession.findFirst({
      where: { OR: [{ id: sessionId }, { bookingId: sessionId }] },
      include: {
        booking: { include: { service: true, birthProfile: true, user: { select: { id: true, fullName: true } } } },
        astrologer: true,
        messages: { orderBy: { createdAt: 'asc' } },
      },
    });
    if (!session) {
      throw new NotFoundException({ code: 'SESSION_NOT_FOUND', message: 'Consultation session not found' });
    }
    if (actorRole === UserRole.CUSTOMER && session.booking.userId !== actorUserId) {
      throw new ForbiddenException({ code: 'FORBIDDEN', message: 'Unauthorized session access' });
    }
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
      include: { booking: true },
    });
    if (!session) {
      throw new NotFoundException({ code: 'SESSION_NOT_FOUND', message: 'Session not found' });
    }
    if (senderRole === UserRole.CUSTOMER && session.booking.userId !== senderId) {
      throw new ForbiddenException({ code: 'FORBIDDEN', message: 'Cannot post to another user session' });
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
    const session = await this.prisma.consultationSession.findFirst({
      where: { OR: [{ id: sessionId }, { bookingId: sessionId }] },
      include: { booking: true },
    });
    if (!session) {
      throw new NotFoundException({ code: 'SESSION_NOT_FOUND', message: 'Session not found' });
    }
    if (actorRole === UserRole.CUSTOMER && session.booking.userId !== actorUserId) {
      throw new ForbiddenException({ code: 'FORBIDDEN', message: 'Unauthorized' });
    }
    if (session.status === ConsultationStatus.COMPLETED) {
      return session;
    }

    const endedAt = new Date();
    const startedAt = session.startedAt ?? endedAt;
    const elapsedSeconds = Math.max(0, Math.floor((endedAt.getTime() - startedAt.getTime()) / 1000));
    const billedMinutes = elapsedSeconds === 0 ? 0 : Math.ceil(elapsedSeconds / 60);
    const totalChargedPaise = session.booking.isFreeTrial
      ? 0
      : billedMinutes * session.ratePaisePerMin;

    if (totalChargedPaise > 0) {
      await this.walletService.debitWalletAtomic(
        session.booking.userId,
        totalChargedPaise,
        WalletTransactionType.CONSULTATION_DEBIT,
        'CONSULTATION_SESSION',
        session.id,
        `Consultation billing (${billedMinutes} min @ ₹${Math.round(session.ratePaisePerMin / 100)}/min)`,
        `consult_bill_${session.id}`,
      );
    }

    return this.prisma.$transaction(async (tx) => {
      const completed = await tx.consultationSession.update({
        where: { id: session.id },
        data: {
          status: ConsultationStatus.COMPLETED,
          endedAt,
          billedSeconds: elapsedSeconds,
          totalChargedPaise,
          ...(summaryNote ? { summaryNote } : {}),
        },
      });

      await tx.booking.update({
        where: { id: session.bookingId },
        data: { status: BookingStatus.COMPLETED },
      });

      await tx.bookingStatusHistory.create({
        data: {
          bookingId: session.bookingId,
          fromStatus: session.booking.status,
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
