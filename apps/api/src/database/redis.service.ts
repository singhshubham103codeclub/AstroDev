import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import Redis from 'ioredis';

@Injectable()
export class RedisService implements OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name);
  private client: Redis | null = null;

  constructor() {
    if (process.env.SKIP_REDIS_CONNECT === 'true') {
      return;
    }
    const url = process.env.REDIS_URL ?? 'redis://localhost:6379';
    this.client = new Redis(url, {
      lazyConnect: true,
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
      retryStrategy: () => null,
    });
    this.client.on('error', (err) => {
      this.logger.warn(`Redis client notice: ${err.message}`);
    });
  }

  getClient(): Redis | null {
    return this.client;
  }

  async getJson<T>(key: string): Promise<T | null> {
    if (!this.client) return null;
    try {
      if (this.client.status !== 'ready') await this.client.connect();
      const raw = await this.client.get(key);
      return raw ? (JSON.parse(raw) as T) : null;
    } catch {
      return null;
    }
  }

  async setJson(key: string, value: unknown, ttlSeconds = 300): Promise<void> {
    if (!this.client) return;
    try {
      if (this.client.status !== 'ready') await this.client.connect();
      await this.client.set(key, JSON.stringify(value), 'EX', ttlSeconds);
    } catch {
      // Cache failure must never crash business request
    }
  }

  async checkHealth(): Promise<{ status: 'up' | 'down'; latencyMs?: number; error?: string }> {
    if (!this.client) {
      return { status: 'down', error: 'Redis disabled via SKIP_REDIS_CONNECT' };
    }
    const start = Date.now();
    try {
      if (this.client.status !== 'ready') await this.client.connect();
      const pong = await this.client.ping();
      return { status: pong === 'PONG' ? 'up' : 'down', latencyMs: Date.now() - start };
    } catch (error) {
      return { status: 'down', error: (error as Error).message };
    }
  }

  async onModuleDestroy() {
    if (this.client) {
      await this.client.quit().catch(() => undefined);
    }
  }
}
