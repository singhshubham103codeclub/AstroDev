import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { UserRole } from '@astrodev/types';
import { getJwtAccessSecret } from '../../config/env';
import { PrismaService } from '../../database/prisma.service';
import { RedisService } from '../../database/redis.service';
import type { JwtUserPayload } from '../../common/decorators/auth.decorators';

const REVOKED_SESSION_KEY_PREFIX = 'auth:revoked:session:';
const MAX_REVOKED_SESSION_TTL_SECONDS = 30 * 24 * 60 * 60;
const MIN_REVOKED_SESSION_TTL_SECONDS = 60;

@Injectable()
export class AuthSessionValidatorService {
  constructor(
    private readonly jwtService: JwtService,
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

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
    await this.redis.setString(this.revokedSessionKey(sessionId), '1', ttlSeconds);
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

    // Fast-path cross-instance revocation check. Note: Redis unavailability never fails open
    // because PostgreSQL verification runs authoritatively below whenever Redis misses or is down.
    const cachedRevoked = await this.redis.getString(this.revokedSessionKey(payload.sessionId));
    if (cachedRevoked === '1') {
      throw new UnauthorizedException({
        code: 'SESSION_REVOKED',
        message: 'Session has been revoked',
      });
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

    if (!session.user || session.user.deletedAt !== null || !session.user.isActive) {
      throw new UnauthorizedException({
        code: 'ACCOUNT_DISABLED',
        message: 'Account is inactive or has been disabled',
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
