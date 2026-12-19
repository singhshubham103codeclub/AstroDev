import type Redis from 'ioredis';
import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { UserRole } from '@astrodev/types';
import { getJwtAccessSecret } from '../../config/env';
import { PrismaService } from '../../database/prisma.service';
import { RedisService } from '../../database/redis.service';
import type { JwtUserPayload } from '../../common/decorators/auth.decorators';

const SUSPENDED_CHANNEL = 'auth:customer:suspended';
const REVOKED_USER_TTL_SECONDS = 15 * 60;
const REVOKED_SESSION_KEY_PREFIX = 'auth:revoked:session:';
const MAX_REVOKED_SESSION_TTL_SECONDS = 30 * 24 * 60 * 60;
const MIN_REVOKED_SESSION_TTL_SECONDS = 60;

@Injectable()
export class AuthSessionValidatorService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(AuthSessionValidatorService.name);
  private subscriber?: Redis;
  private onSuspended?: (userId: string) => Promise<void>;

  constructor(
    private readonly jwtService: JwtService,
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  async onModuleInit() {
    const client = this.redis.getClient?.();
    if (!client) return;
    const subscriber = client.duplicate({
      lazyConnect: true,
      retryStrategy: (n) => Math.min(1000 * n, 10000),
    });
    this.subscriber = subscriber;
    subscriber.on('error', () => this.logger.warn('Suspension subscription unavailable'));
    subscriber.on('message', (channel, id) => {
      if (channel === SUSPENDED_CHANNEL)
        void this.onSuspended?.(id).catch(() => {
          this.logger.warn('Unable to recheck suspended sockets');
        });
    });
    // Re-subscribe after an outage, including an initial connection failure.
    subscriber.on('ready', () => {
      void subscriber
        .subscribe(SUSPENDED_CHANNEL)
        .catch(() => this.logger.warn('Suspension subscription failed'));
    });
    await subscriber.connect().catch(() => undefined);
  }

  onModuleDestroy() {
    this.subscriber?.disconnect();
  }

  registerSuspensionHandler(handler: (userId: string) => Promise<void>) {
    this.onSuspended = handler;
  }

  async accountStatusChanged(
    userId: string,
    isActive: boolean,
    revoked: Array<{ id: string; expiresAt: Date }>,
  ) {
    // PostgreSQL has committed. No cache or transport error can undo the decision.
    const key = `auth:revoked:user:${userId}`;
    if (isActive) {
      await Promise.all([
        this.redis.del(key).catch(() => this.logger.warn('Unable to clear user revocation marker')),
        this.markSessionsRevoked(revoked),
      ]);
      return;
    }
    const results = await Promise.allSettled([
      this.onSuspended?.(userId),
      this.redis.setString(key, '1', REVOKED_USER_TTL_SECONDS),
      this.markSessionsRevoked(revoked),
      this.redis.getClient?.()?.publish(SUSPENDED_CHANNEL, userId),
    ]);
    if (results.some((r) => r.status === 'rejected' || r.value === false)) {
      this.logger.warn('Suspension propagation incomplete; persisted revocations remain enforced');
    }
  }

  revokedSessionKey(sessionId: string): string {
    return `${REVOKED_SESSION_KEY_PREFIX}${sessionId}`;
  }

  async markSessionRevoked(sessionId: string, expiresAt?: Date): Promise<void> {
    if (!sessionId) return;
    const remainingSeconds = expiresAt
      ? Math.ceil((expiresAt.getTime() - Date.now()) / 1000)
      : MAX_REVOKED_SESSION_TTL_SECONDS;
    const ttlSeconds = Math.min(
      MAX_REVOKED_SESSION_TTL_SECONDS,
      Math.max(MIN_REVOKED_SESSION_TTL_SECONDS, remainingSeconds),
    );
    await this.redis
      .setString(this.revokedSessionKey(sessionId), '1', ttlSeconds)
      .catch(() => false);
  }

  async markSessionsRevoked(sessions: Array<{ id: string; expiresAt?: Date }>): Promise<void> {
    await Promise.all(
      sessions.map((session) => this.markSessionRevoked(session.id, session.expiresAt)),
    );
  }

  async verifyAccessPayloadAllowExpired(token: string): Promise<JwtUserPayload | null> {
    try {
      const payload = await this.jwtService.verifyAsync<JwtUserPayload>(token, {
        secret: getJwtAccessSecret(),
        ignoreExpiration: true,
      });
      return payload?.sub ? payload : null;
    } catch {
      return null;
    }
  }

  async validateAccessToken(token: string): Promise<JwtUserPayload> {
    let payload: JwtUserPayload;
    try {
      payload = await this.jwtService.verifyAsync<JwtUserPayload>(token, {
        secret: getJwtAccessSecret(),
      });
    } catch (error) {
      if (error instanceof Error && error.name === 'TokenExpiredError') {
        throw new UnauthorizedException({
          code: 'SESSION_EXPIRED',
          message: 'Access token has expired',
        });
      }
      throw new UnauthorizedException({
        code: 'INVALID_TOKEN',
        message: 'Session expired or invalid token',
      });
    }

    if (!payload?.sub || typeof payload.sessionId !== 'string' || !payload.sessionId.trim()) {
      throw new UnauthorizedException({
        code: 'INVALID_TOKEN',
        message: 'Access token is missing a valid session identifier',
      });
    }

    // A stale user marker must never lock out a fresh login after reactivation.
    // Check live account state before returning a cached session denial.
    const [cachedRevoked, disabled] = await Promise.all([
      this.redis.getString(this.revokedSessionKey(payload.sessionId)).catch(() => null),
      this.redis.getString(`auth:revoked:user:${payload.sub}`).catch(() => null),
    ]);
    if (cachedRevoked === '1' || disabled === '1') {
      const user = await this.prisma.user.findUnique({
        where: { id: payload.sub },
        select: { isActive: true, deletedAt: true },
      });
      if (user && (!user.isActive || user.deletedAt)) {
        throw new UnauthorizedException({
          code: 'ACCOUNT_DISABLED',
          message: 'Account is inactive or has been disabled',
        });
      }
      if (cachedRevoked === '1') {
        throw new UnauthorizedException({
          code: 'SESSION_REVOKED',
          message: 'Session has been revoked',
        });
      }
    }

    const session = await this.prisma.userSession.findUnique({
      where: { id: payload.sessionId },
      select: {
        id: true,
        userId: true,
        expiresAt: true,
        revokedAt: true,
        user: {
          select: {
            id: true,
            email: true,
            phone: true,
            isActive: true,
            deletedAt: true,
            role: { select: { code: true } },
          },
        },
      },
    });

    if (!session) {
      await this.markSessionRevoked(payload.sessionId);
      throw new UnauthorizedException({
        code: 'SESSION_REVOKED',
        message: 'Session no longer exists or has been revoked',
      });
    }

    if (session.userId !== payload.sub) {
      throw new UnauthorizedException({
        code: 'INVALID_TOKEN',
        message: 'Token subject does not match session owner',
      });
    }

    if (!session.user || session.user.deletedAt !== null || !session.user.isActive) {
      throw new UnauthorizedException({
        code: 'ACCOUNT_DISABLED',
        message: 'Account is inactive or has been disabled',
      });
    }

    if (session.revokedAt !== null) {
      await this.markSessionRevoked(session.id, session.expiresAt);
      throw new UnauthorizedException({
        code: 'SESSION_REVOKED',
        message: 'Session has been revoked',
      });
    }

    if (session.expiresAt <= new Date()) {
      throw new UnauthorizedException({
        code: 'SESSION_EXPIRED',
        message: 'Session has expired',
      });
    }

    return {
      sub: session.user.id,
      role: session.user.role.code as UserRole,
      email: session.user.email,
      phone: session.user.phone,
      sessionId: session.id,
    };
  }
}
