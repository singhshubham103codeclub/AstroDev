import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConsultationStatus, UserRole } from '@astrodev/types';
import { randomUUID } from 'crypto';
import { PrismaService } from '../../database/prisma.service';
import { RedisService } from '../../database/redis.service';
import {
  ConsultationsService,
  FREE_TRIAL_MAX_SECONDS,
} from './consultations.service';

export const CONSULTATION_TICK_INTERVAL_MS = 5_000;
const TICK_LOCK_TTL_MS = 8_000;

@Injectable()
export class ConsultationBillingTickerService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ConsultationBillingTickerService.name);
  private readonly instanceToken = randomUUID();
  private timer: NodeJS.Timeout | null = null;
  private sweeping = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly consultationsService: ConsultationsService,
  ) {}

  onModuleInit(): void {
    if (process.env.NODE_ENV === 'test' || process.env.DISABLE_BILLING_TICKER === 'true') {
      return;
    }
    this.timer = setInterval(() => {
      void this.processActiveSessionsTick().catch((err) => {
        this.logger.warn(`Billing ticker sweep notice: ${(err as Error).message}`);
      });
    }, CONSULTATION_TICK_INTERVAL_MS);
  }

  onModuleDestroy(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  async processActiveSessionsTick(now: Date = new Date()): Promise<{
    processedSessions: number;
    autoEndedSessions: string[];
  }> {
    if (this.sweeping) {
      return { processedSessions: 0, autoEndedSessions: [] };
    }
    this.sweeping = true;
    const autoEndedSessions: string[] = [];
    let processedSessions = 0;

    try {
      const sessions = await this.prisma.consultationSession.findMany({
        where: {
          status: { in: [ConsultationStatus.ACTIVE, ConsultationStatus.PAUSED] },
          startedAt: { not: null },
        },
        include: {
          booking: true,
        },
      });

      for (const session of sessions) {
        const lockKey = `consult:tick:lock:${session.id}`;
        const lockStatus = await this.redis.tryAcquireLock(
          lockKey,
          this.instanceToken,
          TICK_LOCK_TTL_MS,
        );
        if (lockStatus === 'busy') {
          continue;
        }

        try {
          const wallet = await this.prisma.wallet.findUnique({
            where: { userId: session.booking.userId },
          });
          const snapshot = this.consultationsService.computeBillingSnapshot(session, wallet, now);

          if (session.status === ConsultationStatus.ACTIVE) {
            if (
              session.booking.isFreeTrial &&
              snapshot.billableSeconds >= FREE_TRIAL_MAX_SECONDS &&
              !snapshot.paidContinuationAuthorized
            ) {
              await this.consultationsService.endSession(
                session.id,
                session.booking.userId,
                UserRole.ADMIN,
                undefined,
                'FREE_TRIAL_LIMIT_REACHED',
              );
              autoEndedSessions.push(session.id);
              processedSessions++;
              continue;
            }

            const paidActive = !session.booking.isFreeTrial || snapshot.paidContinuationAuthorized;
            const projectedNextMinuteCharge =
              (snapshot.billedMinutes + 1) * session.ratePaisePerMin;
            if (
              paidActive &&
              session.ratePaisePerMin > 0 &&
              (snapshot.remainingBalancePaise < session.ratePaisePerMin ||
                projectedNextMinuteCharge > snapshot.availableBalancePaise) &&
              snapshot.runningChargePaise > 0
            ) {
              await this.consultationsService.endSession(
                session.id,
                session.booking.userId,
                UserRole.ADMIN,
                undefined,
                'INSUFFICIENT_BALANCE_AUTO_END',
              );
              autoEndedSessions.push(session.id);
              processedSessions++;
              continue;
            }
          }

          await this.consultationsService.emitToRoom(
            session.id,
            'session:tick',
            this.consultationsService.toTickEvent(
              session.id,
              session.status as ConsultationStatus,
              snapshot,
            ),
          );
          processedSessions++;
        } finally {
          if (lockStatus === 'acquired') {
            await this.redis.releaseLock(lockKey, this.instanceToken);
          }
        }
      }

      return { processedSessions, autoEndedSessions };
    } finally {
      this.sweeping = false;
    }
  }
}
