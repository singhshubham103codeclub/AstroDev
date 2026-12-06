import { Global, Injectable, Logger, Module, OnModuleDestroy } from '@nestjs/common';
import { Queue } from 'bullmq';

export const NOTIFICATION_QUEUE = 'astrodev-notifications';
export const RECONCILIATION_QUEUE = 'astrodev-reconciliation';

@Injectable()
export class JobsService implements OnModuleDestroy {
  private readonly logger = new Logger(JobsService.name);
  private notificationQueue: Queue | null = null;
  private reconciliationQueue: Queue | null = null;

  constructor() {
    if (process.env.SKIP_REDIS_CONNECT === 'true') return;
    try {
      const connection = { url: process.env.REDIS_URL ?? 'redis://localhost:6379', maxRetriesPerRequest: 1 };
      this.notificationQueue = new Queue(NOTIFICATION_QUEUE, { connection });
      this.reconciliationQueue = new Queue(RECONCILIATION_QUEUE, { connection });
    } catch (error) {
      this.logger.warn(`BullMQ queue init deferred: ${(error as Error).message}`);
    }
  }

  async enqueueNotification(payload: { userId: string; title: string; body: string }) {
    if (!this.notificationQueue) return;
    await this.notificationQueue.add('send-notification', payload, {
      removeOnComplete: 100,
      attempts: 3,
    }).catch((err) => this.logger.warn(`Queue enqueue skipped: ${err.message}`));
  }

  async enqueuePaymentReconciliation(paymentId: string) {
    if (!this.reconciliationQueue) return;
    await this.reconciliationQueue.add('reconcile-payment', { paymentId }, {
      removeOnComplete: 100,
      attempts: 5,
    }).catch((err) => this.logger.warn(`Queue enqueue skipped: ${err.message}`));
  }

  async onModuleDestroy() {
    await this.notificationQueue?.close().catch(() => undefined);
    await this.reconciliationQueue?.close().catch(() => undefined);
  }
}

@Global()
@Module({
  providers: [JobsService],
  exports: [JobsService],
})
export class JobsModule {}
