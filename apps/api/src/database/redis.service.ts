import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import Redis from 'ioredis';

@Injectable()
export class RedisService implements OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name);
  private client: Redis | null = null;
  private connectPromise: Promise<Redis | null> | null = null;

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

  isAvailable(): boolean {
    return this.client !== null;
  }

  private async ensureConnected(): Promise<Redis | null> {
    if (!this.client) return null;
    if (this.client.status === 'ready') return this.client;
    if (this.client.status === 'end' || this.client.status === 'close') return null;

    if (!this.connectPromise) {
      const client = this.client;
      this.connectPromise = client
        .connect()
        .then(() => (client.status === 'ready' ? client : null))
        .catch(() => null)
        .finally(() => {
          this.connectPromise = null;
        });
    }
    return this.connectPromise;
  }

  async getString(key: string): Promise<string | null> {
    try {
      const client = await this.ensureConnected();
      if (!client) return null;
      return await client.get(key);
    } catch {
      return null;
    }
  }

  async setString(key: string, value: string, ttlSeconds: number): Promise<boolean> {
    try {
      const client = await this.ensureConnected();
      if (!client) return false;
      const ttl = Math.max(1, Math.floor(ttlSeconds));
      await client.set(key, value, 'EX', ttl);
      return true;
    } catch {
      return false;
    }
  }

  async del(...keys: string[]): Promise<void> {
    if (keys.length === 0) return;
    try {
      const client = await this.ensureConnected();
      if (!client) return;
      await client.del(...keys);
    } catch {
      // Cache delete failure is logged by ioredis listener; callers fall back to PostgreSQL
    }
  }

  async tryAcquireLock(
    key: string,
    token: string,
    ttlMs: number,
  ): Promise<'acquired' | 'busy' | 'unavailable'> {
    try {
      const client = await this.ensureConnected();
      if (!client) return 'unavailable';
      const result = await client.set(key, token, 'PX', Math.max(100, ttlMs), 'NX');
      return result === 'OK' ? 'acquired' : 'busy';
    } catch {
      return 'unavailable';
    }
  }

  async releaseLock(key: string, token: string): Promise<void> {
    const script =
      'if redis.call("GET", KEYS[1]) == ARGV[1] then return redis.call("DEL", KEYS[1]) else return 0 end';
    await this.evalScript(script, [key], [token]).catch(() => undefined);
  }

  async evalScript<T = unknown>(
    script: string,
    keys: string[],
    args: (string | number)[],
  ): Promise<{ ok: true; result: T } | { ok: false; error: string }> {
    try {
      const client = await this.ensureConnected();
      if (!client) {
        return { ok: false, error: 'Redis client unavailable' };
      }
      const result = (await client.eval(script, keys.length, ...keys, ...args)) as T;
      return { ok: true, result };
    } catch (error) {
      return { ok: false, error: (error as Error).message };
    }
  }

  async getJson<T>(key: string): Promise<T | null> {
    const raw = await this.getString(key);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  }

  async setJson(key: string, value: unknown, ttlSeconds = 300): Promise<void> {
    await this.setString(key, JSON.stringify(value), ttlSeconds);
  }

  async checkHealth(): Promise<{ status: 'up' | 'down'; latencyMs?: number; error?: string }> {
    if (!this.client) {
      return { status: 'down', error: 'Redis disabled via SKIP_REDIS_CONNECT' };
    }
    const start = Date.now();
    try {
      const client = await this.ensureConnected();
      if (!client) {
        return { status: 'down', error: 'Redis connection unavailable' };
      }
      const pong = await client.ping();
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
