import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import {
  BookingStatus,
  ConsultationStatus,
  UserRole,
  type ConsultationSessionEndEvent,
  type ConsultationSessionTickEvent,
} from '@astrodev/types';
import { PrismaService } from '../../database/prisma.service';
import {
  RTC_MEDIA_PROVIDER,
  RtcMediaProvider,
} from '../../integrations/interfaces/providers.interface';
import { WalletService } from '../wallet/wallet.service';
import { stripSessionModerationFields } from './session-privacy';

export const FREE_TRIAL_MAX_SECONDS = 300;
const CLOSED_SESSION_STATUSES = new Set<string>([
  ConsultationStatus.COMPLETED,
  ConsultationStatus.CANCELLED,
]);

export type RoomEventEmitter = (sessionId: string, event: string, payload: unknown) => void | Promise<void>;

export interface BillingSnapshot {
  serverTime: string;
  elapsedSeconds: number;
  pausedSeconds: number;
  billableSeconds: number;
  chargeableSeconds: number;
  billedSeconds: number;
  billedMinutes: number;
  trialSecondsUsed: number;
  trialSecondsRemaining: number;
  runningChargePaise: number;
  totalChargedPaise: number;
  availableBalancePaise: number;
  remainingBalancePaise: number;
  lowBalanceWarning: boolean;
  paidContinuationAuthorized: boolean;
  paidContinuationRequired: boolean;
}

@Injectable()
export class ConsultationsService {
  private roomEmitter: RoomEventEmitter | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly walletService: WalletService,
    @Inject(RTC_MEDIA_PROVIDER) private readonly rtcProvider: RtcMediaProvider,
  ) {}

  registerRoomEmitter(emitter: RoomEventEmitter): void {
    this.roomEmitter = emitter;
  }

  async emitToRoom(sessionId: string, event: string, payload: unknown): Promise<void> {
    await this.roomEmitter?.(sessionId, event, payload);
  }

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
      throw new ForbiddenException({
        code: 'FORBIDDEN',
        message: 'Not assigned to this consultation',
      });
    }
  }

  computeBillingSnapshot(
    session: {
      id: string;
      status: string;
      ratePaisePerMin: number;
      startedAt: Date | null;
      endedAt?: Date | null;
      pausedAt?: Date | null;
      totalPausedSeconds?: number;
      freeTrialSeconds?: number;
      paidContinuationAuthorizedAt?: Date | null;
      billedSeconds?: number;
      totalChargedPaise?: number;
      booking: {
        isFreeTrial: boolean;
        holdPaise?: number;
      };
    },
    wallet: { balancePaise: number; lockedPaise: number } | null | undefined,
    now: Date = new Date(),
  ): BillingSnapshot {
    const basePaused = session.totalPausedSeconds ?? 0;
    const paidContinuationAuthorized = Boolean(session.paidContinuationAuthorizedAt);
    const walletBalance = wallet?.balancePaise ?? 0;
    const walletLocked = wallet?.lockedPaise ?? 0;
    const bookingHold = session.booking.isFreeTrial ? 0 : (session.booking.holdPaise ?? 0);
    const activeBookingHold =
      session.status === ConsultationStatus.COMPLETED ||
      session.status === ConsultationStatus.CANCELLED
        ? 0
        : Math.min(walletLocked, bookingHold);
    const spendableBalancePaise = Math.max(0, walletBalance - walletLocked) + activeBookingHold;

    if (session.status === ConsultationStatus.COMPLETED) {
      const settledEndedAt = session.endedAt ?? now;
      const startedAt = session.startedAt ?? settledEndedAt;
      const rawElapsedSeconds = session.startedAt
        ? Math.max(0, Math.floor((settledEndedAt.getTime() - startedAt.getTime()) / 1000))
        : 0;
      const billedSeconds = session.billedSeconds ?? 0;
      const trialUsed = session.freeTrialSeconds ?? 0;
      const chargeableSeconds = session.booking.isFreeTrial
        ? Math.max(0, billedSeconds - trialUsed)
        : billedSeconds;
      const billedMinutes = chargeableSeconds === 0 ? 0 : Math.ceil(chargeableSeconds / 60);
      const settledCharge = session.totalChargedPaise ?? 0;

      return {
        serverTime: now.toISOString(),
        elapsedSeconds: rawElapsedSeconds,
        pausedSeconds: basePaused,
        billableSeconds: billedSeconds,
        chargeableSeconds,
        billedSeconds,
        billedMinutes,
        trialSecondsUsed: trialUsed,
        trialSecondsRemaining: session.booking.isFreeTrial
          ? Math.max(0, FREE_TRIAL_MAX_SECONDS - trialUsed)
          : 0,
        runningChargePaise: settledCharge,
        totalChargedPaise: settledCharge,
        availableBalancePaise: Math.max(0, walletBalance - walletLocked),
        remainingBalancePaise: Math.max(0, walletBalance - walletLocked),
        lowBalanceWarning: false,
        paidContinuationAuthorized,
        paidContinuationRequired: false,
      };
    }

    const startedAt = session.startedAt;
    const activePauseSeconds =
      session.status === ConsultationStatus.PAUSED && session.pausedAt
        ? Math.max(0, Math.floor((now.getTime() - session.pausedAt.getTime()) / 1000))
        : 0;
    const pausedSeconds = basePaused + activePauseSeconds;
    const rawElapsedSeconds = startedAt
      ? Math.max(0, Math.floor((now.getTime() - startedAt.getTime()) / 1000))
      : 0;
    const billableSeconds = Math.max(0, rawElapsedSeconds - pausedSeconds);

    const trialSecondsUsed = session.booking.isFreeTrial
      ? Math.min(billableSeconds, FREE_TRIAL_MAX_SECONDS)
      : 0;
    const trialSecondsRemaining = session.booking.isFreeTrial
      ? Math.max(0, FREE_TRIAL_MAX_SECONDS - billableSeconds)
      : 0;

    const rawPaidSeconds = session.booking.isFreeTrial
      ? Math.max(0, billableSeconds - FREE_TRIAL_MAX_SECONDS)
      : billableSeconds;
    const paidContinuationRequired = Boolean(
      session.booking.isFreeTrial &&
      !paidContinuationAuthorized &&
      billableSeconds >= FREE_TRIAL_MAX_SECONDS,
    );
    const chargeableSeconds =
      session.booking.isFreeTrial && !paidContinuationAuthorized ? 0 : rawPaidSeconds;
    const billedMinutes = chargeableSeconds === 0 ? 0 : Math.ceil(chargeableSeconds / 60);
    const runningChargePaise = billedMinutes * session.ratePaisePerMin;
    const remainingBalancePaise = Math.max(0, spendableBalancePaise - runningChargePaise);
    const lowBalanceWarning =
      session.booking.isFreeTrial && !paidContinuationAuthorized
        ? billableSeconds >= FREE_TRIAL_MAX_SECONDS - 60 &&
          spendableBalancePaise < session.ratePaisePerMin
        : remainingBalancePaise < session.ratePaisePerMin * 2;

    return {
      serverTime: now.toISOString(),
      elapsedSeconds: rawElapsedSeconds,
      pausedSeconds,
      billableSeconds,
      chargeableSeconds,
      billedSeconds:
        session.booking.isFreeTrial && !paidContinuationAuthorized
          ? Math.min(billableSeconds, FREE_TRIAL_MAX_SECONDS)
          : billableSeconds,
      billedMinutes,
      trialSecondsUsed,
      trialSecondsRemaining,
      runningChargePaise,
      totalChargedPaise: 0,
      availableBalancePaise: spendableBalancePaise,
      remainingBalancePaise,
      lowBalanceWarning,
      paidContinuationAuthorized,
      paidContinuationRequired,
    };
  }

  toTickEvent(
    sessionId: string,
    status: ConsultationStatus,
    snapshot: BillingSnapshot,
  ): ConsultationSessionTickEvent {
    return {
      sessionId,
      serverTime: snapshot.serverTime,
      status,
      elapsedSeconds: snapshot.elapsedSeconds,
      pausedSeconds: snapshot.pausedSeconds,
      activeSeconds: snapshot.billableSeconds,
      billableSeconds: snapshot.billableSeconds,
      billedSeconds: snapshot.billedSeconds,
      billedMinutes: snapshot.billedMinutes,
      trialSecondsRemaining: snapshot.trialSecondsRemaining,
      runningChargePaise: snapshot.runningChargePaise,
      totalChargedPaise: snapshot.totalChargedPaise,
      availableBalancePaise: snapshot.availableBalancePaise,
      remainingBalancePaise: snapshot.remainingBalancePaise,
      lowBalanceWarning: snapshot.lowBalanceWarning,
      paidContinuationAuthorized: snapshot.paidContinuationAuthorized,
      paidContinuationRequired: snapshot.paidContinuationRequired,
    };
  }

  toEndEvent(
    completed: {
      id: string;
      bookingId: string;
      endedAt: Date | null;
      billedSeconds: number;
      totalChargedPaise: number;
      endReason?: string | null;
      summaryNote: string | null;
    },
    endedByRole: UserRole,
  ): ConsultationSessionEndEvent {
    return {
      sessionId: completed.id,
      bookingId: completed.bookingId,
      status: ConsultationStatus.COMPLETED,
      endedAt: (completed.endedAt ?? new Date()).toISOString(),
      billedSeconds: completed.billedSeconds,
      totalChargedPaise: completed.totalChargedPaise,
      reason: completed.endReason ?? 'COMPLETED',
      summaryAvailable: Boolean(completed.summaryNote),
      summaryNote: completed.summaryNote ?? null,
      endedByRole,
    };
  }

  async startSessionInTx(
    tx: Prisma.TransactionClient,
    bookingId: string,
    actorUserId: string,
    actorRole: UserRole,
    options: { panel?: boolean; historyReason?: string } = {},
  ) {
    const panel = options.panel ?? false;
    await tx.$executeRaw`SELECT id FROM bookings WHERE id = ${bookingId} FOR UPDATE`;
    const booking = await tx.booking.findUnique({
      where: { id: bookingId },
      include: { session: true, astrologer: true },
    });
    if (!booking || booking.deletedAt) {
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
      throw new NotFoundException({
        code: 'SESSION_NOT_FOUND',
        message: 'Session not initialized',
      });
    }

    if (
      panel &&
      (booking.astrologer.userId !== actorUserId || session.astrologerId !== booking.astrologerId)
    )
      throw new ForbiddenException();
    const alreadyStarted =
      session.status === ConsultationStatus.ACTIVE ||
      (panel && booking.status === BookingStatus.IN_PROGRESS);
    if (
      panel &&
      !alreadyStarted &&
      (session.startedAt || session.status === ConsultationStatus.PAUSED)
    )
      throw new BadRequestException('Session already started');
    if (CLOSED_SESSION_STATUSES.has(session.status)) {
      throw new BadRequestException({
        code: 'SESSION_CLOSED',
        message: `Session in status ${session.status} cannot be restarted.`,
      });
    }

    const now = new Date();
    let deltaPaused = 0;
    if (session.status === ConsultationStatus.PAUSED && session.pausedAt) {
      deltaPaused = Math.max(0, Math.floor((now.getTime() - session.pausedAt.getTime()) / 1000));
    }

    const transitioned = alreadyStarted
      ? { count: 0 }
      : await tx.consultationSession.updateMany({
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
            startedAt: session.startedAt ?? now,
            pausedAt: null,
            ...(deltaPaused > 0 ? { totalPausedSeconds: { increment: deltaPaused } } : {}),
            lastHeartbeatAt: now,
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
          reason: options.historyReason ?? 'Consultation session started',
          changedBy: actorUserId,
        },
      });
    }

    const updated = await tx.consultationSession.findUniqueOrThrow({
      where: { id: session.id },
      include: {
        messages: { orderBy: { createdAt: 'asc' } },
        booking: {
          include: {
            service: true,
            birthProfile: true,
            user: { select: { id: true, fullName: true } },
          },
        },
        astrologer: true,
      },
    });
    if (CLOSED_SESSION_STATUSES.has(updated.status))
      throw new BadRequestException('Session closed');
    return {
      updated,
      changed: transitioned.count > 0,
      fromBookingStatus: booking.status,
    };
  }

  async startSession(bookingId: string, actorUserId: string, actorRole: UserRole, panel = false) {
    const { updated, changed } = await this.prisma.$transaction((tx) =>
      this.startSessionInTx(tx, bookingId, actorUserId, actorRole, { panel }),
    );

    const wallet = await this.prisma.wallet.findUnique({
      where: { userId: updated.booking.userId },
    });
    const safeSession = stripSessionModerationFields(updated);
    const billing = this.computeBillingSnapshot(updated, wallet);
    if (changed) await this.emitToRoom(updated.id, 'session:state', { ...safeSession, billing });
    return { ...safeSession, billing };
  }

  async markNoShowInTx(
    tx: Prisma.TransactionClient,
    bookingId: string,
    astrologerId: string,
    actorId: string,
    reason = 'Customer did not attend',
    options: { requireOwnership?: boolean; skipNotification?: boolean } = {},
  ): Promise<{
    sessionId: string | null;
    fromStatus: string;
    userId: string;
    bookingCode: string;
    changed: boolean;
  }> {
    const requireOwnership = options.requireOwnership ?? true;
    await tx.$executeRaw`SELECT id FROM bookings WHERE id = ${bookingId} FOR UPDATE`;
    const booking = await tx.booking.findFirst({
      where: requireOwnership
        ? { id: bookingId, astrologerId, astrologer: { userId: actorId }, deletedAt: null }
        : { id: bookingId, deletedAt: null },
      include: { session: true },
    });
    if (!booking) {
      throw new NotFoundException({ code: 'BOOKING_NOT_FOUND', message: 'Booking not found' });
    }
    if (booking.status === 'NO_SHOW') {
      return {
        sessionId: null,
        fromStatus: booking.status,
        userId: booking.userId,
        bookingCode: booking.bookingCode,
        changed: false,
      };
    }
    if (
      (booking.status !== 'CONFIRMED' && booking.status !== 'RESCHEDULED') ||
      booking.scheduledEndAt > new Date() ||
      !booking.session
    )
      throw new BadRequestException({
        code: 'INVALID_STATUS_TRANSITION',
        message: 'Only expired, unstarted bookings can be marked no-show.',
      });
    const cancelled = await tx.consultationSession.updateMany({
      where: {
        bookingId,
        astrologerId: requireOwnership ? astrologerId : booking.astrologerId,
        status: { in: ['SCHEDULED', 'WAITING'] },
        startedAt: null,
        endedAt: null,
      },
      data: { status: 'CANCELLED', endReason: 'NO_SHOW' },
    });
    if (!cancelled.count) {
      throw new BadRequestException({
        code: 'INVALID_STATUS_TRANSITION',
        message: 'Session already started',
      });
    }
    await tx.booking.update({
      where: { id: bookingId, status: booking.status },
      data: { status: 'NO_SHOW', holdPaise: 0 },
    });
    await tx.bookingSlot.updateMany({
      where: { bookingId },
      data: { isReserved: false, bookingId: null },
    });
    if (
      booking.holdPaise > 0 &&
      !(await this.walletService.releaseHoldInTx(
        tx,
        booking.userId,
        booking.holdPaise,
        bookingId,
        'No-show ' + booking.bookingCode,
      ))
    ) {
      throw new ConflictException({
        code: 'MISSING_BOOKING_HOLD',
        message: 'Missing booking hold',
      });
    }
    await tx.bookingStatusHistory.create({
      data: {
        bookingId,
        fromStatus: booking.status,
        toStatus: 'NO_SHOW',
        reason,
        changedBy: actorId,
      },
    });
    if (!options.skipNotification) {
      await tx.notification.create({
        data: {
          userId: booking.userId,
          title: 'Consultation missed',
          body: `Booking ${booking.bookingCode} was marked no-show. Any wallet hold has been released.`,
        },
      });
    }
    return {
      sessionId: booking.session.id,
      fromStatus: booking.status,
      userId: booking.userId,
      bookingCode: booking.bookingCode,
      changed: true,
    };
  }

  async markNoShow(
    bookingId: string,
    astrologerId: string,
    actorId: string,
    reason = 'Customer did not attend',
  ) {
    const result = await this.prisma.$transaction((tx) =>
      this.markNoShowInTx(tx, bookingId, astrologerId, actorId, reason),
    );
    if (result.sessionId)
      await this.emitToRoom(result.sessionId, 'session:state', {
        id: result.sessionId,
        bookingId,
        status: 'CANCELLED',
        endReason: 'NO_SHOW',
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
      throw new NotFoundException({
        code: 'SESSION_NOT_FOUND',
        message: 'Consultation session not found',
      });
    }
    this.assertSessionAccess(
      actorUserId,
      actorRole,
      session.booking.userId,
      session.astrologer.userId,
    );
    const wallet = await this.prisma.wallet.findUnique({
      where: { userId: session.booking.userId },
    });
    const billing = this.computeBillingSnapshot(session, wallet);
    return { ...stripSessionModerationFields(session), billing };
  }

  async pauseSession(sessionId: string, actorUserId: string, actorRole: UserRole, reason?: string) {
    const initial = await this.prisma.consultationSession.findFirst({
      where: { OR: [{ id: sessionId }, { bookingId: sessionId }] },
      include: { booking: true, astrologer: true },
    });
    if (!initial) {
      throw new NotFoundException({ code: 'SESSION_NOT_FOUND', message: 'Session not found' });
    }
    this.assertSessionAccess(
      actorUserId,
      actorRole,
      initial.booking.userId,
      initial.astrologer.userId,
    );

    if (initial.status === ConsultationStatus.PAUSED) {
      throw new BadRequestException({
        code: 'SESSION_ALREADY_PAUSED',
        message: 'Consultation session is already paused.',
      });
    }
    if (initial.status !== ConsultationStatus.ACTIVE) {
      throw new BadRequestException({
        code: 'SESSION_NOT_ACTIVE',
        message: `Cannot pause session in status ${initial.status}.`,
      });
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const now = new Date();
      const transitioned = await tx.consultationSession.updateMany({
        where: { id: initial.id, status: ConsultationStatus.ACTIVE },
        data: {
          status: ConsultationStatus.PAUSED,
          pausedAt: now,
          lastHeartbeatAt: now,
        },
      });
      if (transitioned.count === 0) {
        const latest = await tx.consultationSession.findUniqueOrThrow({
          where: { id: initial.id },
        });
        throw new BadRequestException({
          code:
            latest.status === ConsultationStatus.PAUSED
              ? 'SESSION_ALREADY_PAUSED'
              : 'SESSION_NOT_ACTIVE',
          message: `Cannot pause session in status ${latest.status}.`,
        });
      }

      if (reason) {
        await tx.bookingStatusHistory.create({
          data: {
            bookingId: initial.bookingId,
            fromStatus: initial.booking.status,
            toStatus: initial.booking.status,
            reason: `Session paused: ${reason}`,
            changedBy: actorUserId,
          },
        });
      }

      return tx.consultationSession.findUniqueOrThrow({
        where: { id: initial.id },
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
    });

    const wallet = await this.prisma.wallet.findUnique({
      where: { userId: updated.booking.userId },
    });
    const billing = this.computeBillingSnapshot(updated, wallet);
    await this.emitToRoom(updated.id, 'session:state', {
      ...stripSessionModerationFields(updated),
      billing,
    });
    await this.emitToRoom(
      updated.id,
      'session:tick',
      this.toTickEvent(updated.id, ConsultationStatus.PAUSED, billing),
    );
    return {
      id: updated.id,
      bookingId: updated.bookingId,
      status: updated.status as ConsultationStatus,
      pausedAt: updated.pausedAt ? updated.pausedAt.toISOString() : null,
      totalPausedSeconds: updated.totalPausedSeconds,
      lastHeartbeatAt: updated.lastHeartbeatAt ? updated.lastHeartbeatAt.toISOString() : null,
      updatedAt: updated.updatedAt.toISOString(),
    };
  }

  async resumeSession(sessionId: string, actorUserId: string, actorRole: UserRole) {
    const initial = await this.prisma.consultationSession.findFirst({
      where: { OR: [{ id: sessionId }, { bookingId: sessionId }] },
      include: { booking: true, astrologer: true },
    });
    if (!initial) {
      throw new NotFoundException({ code: 'SESSION_NOT_FOUND', message: 'Session not found' });
    }
    this.assertSessionAccess(
      actorUserId,
      actorRole,
      initial.booking.userId,
      initial.astrologer.userId,
    );

    if (initial.status !== ConsultationStatus.PAUSED) {
      throw new BadRequestException({
        code: 'SESSION_NOT_PAUSED',
        message: `Cannot resume session in status ${initial.status}.`,
      });
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      // Acquire row lock first if already PAUSED so concurrent pause/resume/end serialize cleanly
      const now = new Date();
      const current = await tx.consultationSession.findUniqueOrThrow({ where: { id: initial.id } });
      if (current.status !== ConsultationStatus.PAUSED) {
        throw new BadRequestException({
          code: 'SESSION_NOT_PAUSED',
          message: `Cannot resume session in status ${current.status}.`,
        });
      }
      const deltaPaused = current.pausedAt
        ? Math.max(0, Math.floor((now.getTime() - current.pausedAt.getTime()) / 1000))
        : 0;

      const transitioned = await tx.consultationSession.updateMany({
        where: { id: initial.id, status: ConsultationStatus.PAUSED },
        data: {
          status: ConsultationStatus.ACTIVE,
          pausedAt: null,
          totalPausedSeconds: { increment: deltaPaused },
          lastHeartbeatAt: now,
        },
      });
      if (transitioned.count === 0) {
        const latest = await tx.consultationSession.findUniqueOrThrow({
          where: { id: initial.id },
        });
        throw new BadRequestException({
          code: 'SESSION_NOT_PAUSED',
          message: `Cannot resume session in status ${latest.status}.`,
        });
      }

      return tx.consultationSession.findUniqueOrThrow({
        where: { id: initial.id },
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
    });

    const wallet = await this.prisma.wallet.findUnique({
      where: { userId: updated.booking.userId },
    });
    const billing = this.computeBillingSnapshot(updated, wallet);
    await this.emitToRoom(updated.id, 'session:state', {
      ...stripSessionModerationFields(updated),
      billing,
    });
    await this.emitToRoom(
      updated.id,
      'session:tick',
      this.toTickEvent(updated.id, ConsultationStatus.ACTIVE, billing),
    );
    return {
      id: updated.id,
      bookingId: updated.bookingId,
      status: updated.status as ConsultationStatus,
      pausedAt: null,
      totalPausedSeconds: updated.totalPausedSeconds,
      lastHeartbeatAt: updated.lastHeartbeatAt ? updated.lastHeartbeatAt.toISOString() : null,
      updatedAt: updated.updatedAt.toISOString(),
    };
  }

  async authorizePaidContinuation(sessionId: string, actorUserId: string, actorRole: UserRole) {
    const session = await this.prisma.consultationSession.findFirst({
      where: { OR: [{ id: sessionId }, { bookingId: sessionId }] },
      include: { booking: true, astrologer: true },
    });
    if (!session) {
      throw new NotFoundException({ code: 'SESSION_NOT_FOUND', message: 'Session not found' });
    }
    if (actorRole !== UserRole.ADMIN && session.booking.userId !== actorUserId) {
      throw new ForbiddenException({
        code: 'ONLY_CUSTOMER_CAN_AUTHORIZE_PAID',
        message: 'Only the customer can authorize paid continuation after free trial.',
      });
    }
    if (CLOSED_SESSION_STATUSES.has(session.status)) {
      throw new BadRequestException({
        code: 'SESSION_CLOSED',
        message: 'Cannot authorize continuation on a closed consultation.',
      });
    }

    const wallet = await this.prisma.wallet.findUnique({
      where: { userId: session.booking.userId },
    });
    const available = wallet ? Math.max(0, wallet.balancePaise - wallet.lockedPaise) : 0;
    if (available < session.ratePaisePerMin) {
      throw new BadRequestException({
        code: 'INSUFFICIENT_WALLET_BALANCE',
        message: `At least ₹${Math.ceil(session.ratePaisePerMin / 100)} available wallet balance is required to continue past the free trial.`,
      });
    }

    const updated = await this.prisma.consultationSession.update({
      where: { id: session.id },
      data: {
        paidContinuationAuthorizedAt: session.paidContinuationAuthorizedAt ?? new Date(),
      },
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

    const safeSession = stripSessionModerationFields(updated);
    const billing = this.computeBillingSnapshot(updated, wallet);
    await this.emitToRoom(updated.id, 'session:state', { ...safeSession, billing });
    await this.emitToRoom(
      updated.id,
      'session:tick',
      this.toTickEvent(updated.id, updated.status as ConsultationStatus, billing),
    );
    return { ...safeSession, billing };
  }

  async saveMessage(
    sessionId: string,
    senderId: string,
    senderRole: UserRole,
    content: string,
    messageType = 'TEXT',
    clientMessageId?: string,
  ) {
    const normalizedType = messageType.trim().toUpperCase();
    if (
      (normalizedType === 'REMEDY' || normalizedType === 'SYSTEM') &&
      senderRole !== UserRole.ASTROLOGER &&
      senderRole !== UserRole.ADMIN
    ) {
      throw new ForbiddenException({
        code: 'FORBIDDEN_MESSAGE_TYPE',
        message: `Only astrologer or admin can send ${normalizedType} consultation messages.`,
      });
    }

    const session = await this.prisma.consultationSession.findFirst({
      where: { OR: [{ id: sessionId }, { bookingId: sessionId }] },
      include: { booking: true, astrologer: true },
    });
    if (!session) {
      throw new NotFoundException({ code: 'SESSION_NOT_FOUND', message: 'Session not found' });
    }
    this.assertSessionAccess(
      senderId,
      senderRole,
      session.booking.userId,
      session.astrologer.userId,
    );

    if (
      session.status !== ConsultationStatus.ACTIVE &&
      session.status !== ConsultationStatus.PAUSED
    ) {
      throw new BadRequestException({
        code: 'SESSION_CLOSED',
        message: `Cannot post messages while consultation is in status ${session.status}.`,
      });
    }

    if (clientMessageId) {
      const existing = await this.prisma.consultationMessage.findUnique({
        where: {
          sessionId_clientMessageId: {
            sessionId: session.id,
            clientMessageId,
          },
        },
      });
      if (existing) {
        return existing;
      }
    }

    let saved;
    try {
      saved = await this.prisma.consultationMessage.create({
        data: {
          sessionId: session.id,
          senderId,
          senderRole,
          messageType: normalizedType,
          content,
          clientMessageId: clientMessageId ?? null,
        },
      });
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? (err as { code?: unknown }).code
          : undefined;
      if (code === 'P2002' && clientMessageId) {
        const dup = await this.prisma.consultationMessage.findUnique({
          where: {
            sessionId_clientMessageId: {
              sessionId: session.id,
              clientMessageId,
            },
          },
        });
        if (dup) return dup;
        throw new ConflictException({
          code: 'DUPLICATE_CLIENT_MESSAGE',
          message: 'Duplicate client message retry conflict.',
        });
      }
      throw err;
    }

    // Unified room delivery: always broadcast persisted messages to canonical session room
    await this.emitToRoom(session.id, 'session:message', saved);
    return saved;
  }

  async heartbeat(sessionId: string) {
    return this.prisma.consultationSession.update({
      where: { id: sessionId },
      data: { lastHeartbeatAt: new Date() },
    });
  }

  async endSessionInTx(
    tx: Prisma.TransactionClient,
    sessionIdOrBookingId: string,
    actorUserId: string,
    actorRole: UserRole,
    options: {
      summaryNote?: string;
      reason?: string;
      historyReason?: string;
      bookingId?: string;
    } = {},
  ) {
    const reason = options.reason ?? 'COMPLETED_BY_PARTICIPANT';
    const summaryNote = options.summaryNote;
    if (options.bookingId) {
      await tx.$executeRaw`SELECT id FROM bookings WHERE id = ${options.bookingId} FOR UPDATE`;
    }
    const targetSession = await tx.consultationSession.findFirst({
      where: {
        OR: [
          { id: sessionIdOrBookingId },
          { bookingId: options.bookingId ?? sessionIdOrBookingId },
        ],
      },
      include: { booking: true, astrologer: true },
    });
    if (!targetSession) {
      throw new NotFoundException({ code: 'SESSION_NOT_FOUND', message: 'Session not found' });
    }
    this.assertSessionAccess(
      actorUserId,
      actorRole,
      targetSession.booking.userId,
      targetSession.astrologer.userId,
    );
    if (!options.bookingId) {
      await tx.$executeRaw`SELECT id FROM bookings WHERE id = ${targetSession.bookingId} FOR UPDATE`;
    }

    // Atomic CAS transition acquires PostgreSQL row lock before billing math and prevents duplicate settlement
    const transitioned = await tx.consultationSession.updateMany({
      where: {
        id: targetSession.id,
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
        where: { id: targetSession.id },
      });
      if (latest.status === ConsultationStatus.COMPLETED) {
        return {
          completed: latest,
          wasWinner: false,
          fromBookingStatus: targetSession.booking.status,
        };
      }
      throw new BadRequestException({
        code: 'SESSION_CANCELLED',
        message: 'Cancelled consultation sessions cannot be completed.',
      });
    }

    // Re-read committed pause / continuation fields after winning lock
    const committedSession = await tx.consultationSession.findUniqueOrThrow({
      where: { id: targetSession.id },
      include: { booking: true, astrologer: true },
    });
    const wasPausedBeforeEnd = !!committedSession.pausedAt;
    if (
      reason === 'COMPLETED_BY_ASTROLOGER' &&
      (committedSession.astrologer.userId !== actorUserId ||
        committedSession.booking.status !== 'IN_PROGRESS' ||
        committedSession.booking.astrologerId !== committedSession.astrologerId ||
        !committedSession.startedAt ||
        committedSession.booking.deletedAt)
    )
      throw new BadRequestException('Invalid consultation');
    const endedAt = new Date();
    // Match booking creation lock order before touching the customer wallet.
    await tx.$executeRaw`SELECT id FROM astrologers WHERE id = ${committedSession.astrologerId} FOR NO KEY UPDATE`;
    const setting = await tx.platformSetting.findUnique({ where: { id: 'global' } });
    const startedAt = committedSession.startedAt ?? endedAt;
    const activePauseSeconds =
      wasPausedBeforeEnd && committedSession.pausedAt
        ? Math.max(
            0,
            Math.floor((endedAt.getTime() - committedSession.pausedAt.getTime()) / 1000),
          )
        : 0;
    const finalPausedSeconds = committedSession.totalPausedSeconds + activePauseSeconds;

    const snapshot = this.computeBillingSnapshot(
      {
        ...committedSession,
        status: wasPausedBeforeEnd ? ConsultationStatus.PAUSED : ConsultationStatus.ACTIVE,
        totalPausedSeconds: committedSession.totalPausedSeconds,
      },
      null,
      endedAt,
    );

    const finalBillableSeconds =
      committedSession.booking.isFreeTrial && !committedSession.paidContinuationAuthorizedAt
        ? Math.min(snapshot.billableSeconds, FREE_TRIAL_MAX_SECONDS)
        : snapshot.billableSeconds;
    const requestedChargePaise = snapshot.runningChargePaise;
    const persistedHoldPaise = committedSession.booking.isFreeTrial
      ? 0
      : committedSession.booking.holdPaise;

    const settlement = await this.walletService.settleConsultationInTx(
      tx,
      committedSession.booking.userId,
      persistedHoldPaise,
      requestedChargePaise,
      committedSession.id,
      committedSession.bookingId,
      `Consultation billing (${snapshot.billedMinutes} min @ ₹${Math.round(committedSession.ratePaisePerMin / 100)}/min)`,
    );

    const completed = await tx.consultationSession.update({
      where: { id: committedSession.id },
      data: {
        status: ConsultationStatus.COMPLETED,
        startedAt,
        endedAt,
        pausedAt: null,
        totalPausedSeconds: finalPausedSeconds,
        freeTrialSeconds: snapshot.trialSecondsUsed,
        billedSeconds: finalBillableSeconds,
        totalChargedPaise: settlement.actualChargedPaise,
        commissionPercent: setting?.platformCommissionPercent ?? 20,
        endReason: reason,
        ...(summaryNote ? { summaryNote } : {}),
      },
    });

    await tx.booking.update({
      where: { id: committedSession.bookingId },
      data: { status: BookingStatus.COMPLETED },
    });

    await tx.bookingStatusHistory.create({
      data: {
        bookingId: committedSession.bookingId,
        fromStatus: committedSession.booking.status,
        toStatus: BookingStatus.COMPLETED,
        reason: options.historyReason ?? `Consultation session completed (${reason})`,
        changedBy: actorUserId,
      },
    });

    await tx.astrologer.update({
      where: { id: committedSession.astrologerId },
      data: { totalConsultations: { increment: 1 } },
    });

    return {
      completed,
      wasWinner: true,
      fromBookingStatus: committedSession.booking.status,
    };
  }

  async endSession(
    sessionId: string,
    actorUserId: string,
    actorRole: UserRole,
    summaryNote?: string,
    reason = 'COMPLETED_BY_PARTICIPANT',
  ) {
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
      return stripSessionModerationFields(initialSession);
    }
    if (initialSession.status === ConsultationStatus.CANCELLED) {
      throw new BadRequestException({
        code: 'SESSION_CANCELLED',
        message: 'Cancelled consultation sessions cannot be completed.',
      });
    }

    const result = await this.prisma.$transaction((tx) =>
      this.endSessionInTx(tx, initialSession.id, actorUserId, actorRole, {
        summaryNote,
        reason,
        bookingId: initialSession.bookingId,
      }),
    );

    if (result.wasWinner) {
      await this.emitToRoom(
        result.completed.id,
        'session:end',
        this.toEndEvent(result.completed, actorRole),
      );
    }

    return stripSessionModerationFields(result.completed);
  }

  async issueMediaToken(sessionId: string, actorUserId: string, actorRole: UserRole) {
    const session = await this.getSession(sessionId, actorUserId, actorRole);
    return this.rtcProvider.issueParticipantToken({
      roomId: session.roomId,
      userId: actorUserId,
      displayName:
        actorRole === UserRole.ASTROLOGER
          ? session.astrologer.displayName
          : session.booking.user.fullName,
      role: actorRole === UserRole.ASTROLOGER ? 'HOST' : 'GUEST',
      format: session.format === 'AUDIO' ? 'AUDIO' : 'VIDEO',
    });
  }
}
