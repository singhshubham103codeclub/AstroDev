import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ThrottlerStorage, ThrottlerStorageService } from '@nestjs/throttler';
import type { ThrottlerStorageRecord } from '@nestjs/throttler/dist/throttler-storage-record.interface';
import { isRateLimitFailClosed } from '../../config/env';
import { RedisService } from '../../database/redis.service';

const REDIS_THROTTLE_SCRIPT = `
local hitsKey = KEYS[1]
local blockKey = KEYS[2]
local ttlMs = tonumber(ARGV[1])
local limit = tonumber(ARGV[2])
local blockDurationMs = tonumber(ARGV[3])

local blockPttl = redis.call('PTTL', blockKey)
if blockPttl > 0 then
  local curHits = tonumber(redis.call('GET', hitsKey) or '0')
  local hitsPttl = redis.call('PTTL', hitsKey)
  local timeToExpire = hitsPttl > 0 and math.ceil(hitsPttl / 1000) or math.ceil(ttlMs / 1000)
  return { curHits + 1, timeToExpire, 1, math.ceil(blockPttl / 1000) }
end

local hits = redis.call('INCR', hitsKey)
if hits == 1 then
  redis.call('PEXPIRE', hitsKey, ttlMs)
end

local pttl = redis.call('PTTL', hitsKey)
if pttl < 0 then
  redis.call('PEXPIRE', hitsKey, ttlMs)
  pttl = ttlMs
end

local timeToExpire = math.ceil(pttl / 1000)
if hits > limit then
  if blockDurationMs > 0 then
    redis.call('SET', blockKey, '1', 'PX', blockDurationMs)
    return { hits, timeToExpire, 1, math.ceil(blockDurationMs / 1000) }
  end
  return { hits, timeToExpire, 1, timeToExpire }
end

return { hits, timeToExpire, 0, 0 }
`;

@Injectable()
export class RedisThrottlerStorage implements ThrottlerStorage {
  private readonly logger = new Logger(RedisThrottlerStorage.name);
  private readonly fallback = new ThrottlerStorageService();
  private lastFallbackWarnAt = 0;

  constructor(private readonly redis: RedisService) {}

  async increment(
    key: string,
    ttl: number,
    limit: number,
    blockDuration: number,
    throttlerName: string,
  ): Promise<ThrottlerStorageRecord> {
    const safeTtlMs = Math.max(1000, Math.floor(ttl));
    const safeLimit = Math.max(1, Math.floor(limit));
    const safeBlockMs = Math.max(0, Math.floor(blockDuration));

    const hitsKey = `rl:${throttlerName}:${key}:hits`;
    const blockKey = `rl:${throttlerName}:${key}:block`;

    const evalRes =
      typeof this.redis.evalScript === 'function'
        ? await this.redis.evalScript<[number, number, number, number]>(
            REDIS_THROTTLE_SCRIPT,
            [hitsKey, blockKey],
            [safeTtlMs, safeLimit, safeBlockMs],
          )
        : { ok: false as const, error: 'RedisService.evalScript unavailable' };

    if (evalRes.ok && Array.isArray(evalRes.result) && evalRes.result.length === 4) {
      const [totalHits, timeToExpire, blockedFlag, timeToBlockExpire] = evalRes.result;
      return {
        totalHits: Number(totalHits),
        timeToExpire: Number(timeToExpire),
        isBlocked: Number(blockedFlag) === 1,
        timeToBlockExpire: Number(timeToBlockExpire),
      };
    }

    if (isRateLimitFailClosed() && process.env.SKIP_REDIS_CONNECT !== 'true') {
      throw new ServiceUnavailableException({
        code: 'RATE_LIMIT_BACKEND_UNAVAILABLE',
        message: 'Rate limiting backend is temporarily unavailable.',
      });
    }

    const now = Date.now();
    if (now - this.lastFallbackWarnAt > 60_000 && process.env.SKIP_REDIS_CONNECT !== 'true') {
      this.lastFallbackWarnAt = now;
      this.logger.warn(
        `Redis throttler unavailable (${evalRes.ok ? 'invalid response' : evalRes.error}); falling back to bounded per-instance memory throttling`,
      );
    }

    return this.fallback.increment(key, safeTtlMs, safeLimit, safeBlockMs, throttlerName);
  }
}
