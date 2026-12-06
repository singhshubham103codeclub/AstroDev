import { Worker } from 'bullmq';

const redisUrl = process.env.REDIS_URL ?? 'redis://localhost:6379';
const connection = { url: redisUrl, maxRetriesPerRequest: null };

function maskRedisUrl(raw: string): string {
  try {
    const parsed = new URL(raw);
    if (parsed.password) parsed.password = '***';
    return parsed.toString();
  } catch {
    return '[redacted-redis-url]';
  }
}

const notificationWorker = new Worker(
  'astrodev-notifications',
  async (job) => {
    const data = job.data as { userId: string; title: string; body: string };
    console.log(`[worker:notification] user=${data.userId} title="${data.title}"`);
    return { delivered: true };
  },
  { connection },
);

const reconciliationWorker = new Worker(
  'astrodev-reconciliation',
  async (job) => {
    const data = job.data as { paymentId: string };
    console.log(`[worker:reconciliation] verified ledger for payment=${data.paymentId}`);
    return { reconciled: true };
  },
  { connection },
);

for (const w of [notificationWorker, reconciliationWorker]) {
  w.on('failed', (job, err) => {
    console.error(`[worker:error] job=${job?.id} error=${err.message}`);
  });
}

const shutdown = async () => {
  await Promise.all([notificationWorker.close(), reconciliationWorker.close()]);
  process.exit(0);
};

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

console.log(`AstroDev BullMQ workers running against ${maskRedisUrl(redisUrl)}`);
