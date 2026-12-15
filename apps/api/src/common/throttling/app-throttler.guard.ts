import { ExecutionContext, HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { ThrottlerGuard, type ThrottlerLimitDetail, type ThrottlerRequest } from '@nestjs/throttler';
import * as crypto from 'crypto';

function sha256Short(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex').slice(0, 24);
}

@Injectable()
export class AppThrottlerGuard extends ThrottlerGuard {
  protected async getTracker(req: Record<string, any>): Promise<string> {
    // Rely strictly on Express req.ip (governed by TRUST_PROXY), never arbitrary X-Forwarded-For headers.
    const ip =
      (typeof req.ip === 'string' && req.ip.trim()) ||
      (typeof req.socket?.remoteAddress === 'string' && req.socket.remoteAddress.trim()) ||
      'unknown';
    return `ip:${ip}`;
  }

  private extractNormalizedIdentifiers(req: Record<string, any>): string[] {
    const trackers: string[] = [];
    const body = req.body as Record<string, unknown> | undefined;

    if (body && typeof body === 'object') {
      const rawIdentifier =
        typeof body.identifier === 'string'
          ? body.identifier
          : typeof body.email === 'string'
            ? body.email
            : typeof body.phone === 'string'
              ? body.phone
              : undefined;

      if (rawIdentifier && rawIdentifier.trim()) {
        const trimmed = rawIdentifier.trim();
        const normalized = trimmed.includes('@')
          ? trimmed.toLowerCase()
          : trimmed.replace(/[\s()-]+/g, '');
        trackers.push(`id:${sha256Short(normalized)}`);
      }

      if (typeof body.refreshToken === 'string' && body.refreshToken.trim()) {
        trackers.push(`rt:${sha256Short(body.refreshToken.trim())}`);
      }
    }

    const cookieRefresh = req.cookies?.astrodev_refresh_token;
    if (typeof cookieRefresh === 'string' && cookieRefresh.trim()) {
      trackers.push(`rt:${sha256Short(cookieRefresh.trim())}`);
    }

    if (req.user?.sessionId) {
      trackers.push(`sess:${req.user.sessionId}`);
    } else if (req.user?.sub) {
      trackers.push(`usr:${req.user.sub}`);
    }

    return [...new Set(trackers)];
  }

  protected async handleRequest(requestProps: ThrottlerRequest): Promise<boolean> {
    const { context, limit, ttl, throttler, blockDuration, getTracker, generateKey } = requestProps;
    const { req, res } = this.getRequestResponse(context);

    const ignoreUserAgents = throttler.ignoreUserAgents ?? this.commonOptions.ignoreUserAgents;
    if (Array.isArray(ignoreUserAgents)) {
      for (const pattern of ignoreUserAgents) {
        pattern.lastIndex = 0;
        if (pattern.test(req.headers?.['user-agent'])) {
          return true;
        }
      }
    }

    const primaryTracker = await getTracker(req, context);
    const secondaryTrackers = this.extractNormalizedIdentifiers(req);
    const allTrackers = [primaryTracker, ...secondaryTrackers];

    let worstRecord = {
      totalHits: 0,
      timeToExpire: 0,
      isBlocked: false,
      timeToBlockExpire: 0,
    };

    for (const tracker of allTrackers) {
      const key = generateKey(context, tracker, throttler.name ?? 'default');
      const record = await this.storageService.increment(
        key,
        ttl,
        limit,
        blockDuration,
        throttler.name ?? 'default',
      );
      if (record.totalHits >= worstRecord.totalHits) {
        worstRecord = record;
      }
      if (record.isBlocked) {
        const suffix = (throttler.name ?? 'default') === 'default' ? '' : `-${throttler.name}`;
        this.setResponseHeader(res, `Retry-After${suffix}`, record.timeToBlockExpire);
        await this.throwThrottlingException(context, {
          limit,
          ttl,
          key,
          tracker,
          ...record,
        });
      }
    }

    const setHeaders = throttler.setHeaders ?? this.commonOptions.setHeaders ?? true;
    if (setHeaders) {
      const suffix = (throttler.name ?? 'default') === 'default' ? '' : `-${throttler.name}`;
      this.setResponseHeader(res, `${this.headerPrefix}-Limit${suffix}`, limit);
      this.setResponseHeader(
        res,
        `${this.headerPrefix}-Remaining${suffix}`,
        Math.max(0, limit - worstRecord.totalHits),
      );
      this.setResponseHeader(res, `${this.headerPrefix}-Reset${suffix}`, worstRecord.timeToExpire);
    }

    return true;
  }

  protected async throwThrottlingException(
    _context: ExecutionContext,
    throttlerLimitDetail: ThrottlerLimitDetail,
  ): Promise<void> {
    throw new HttpException(
      {
        code: 'TOO_MANY_REQUESTS',
        message: 'Too many requests. Please slow down and try again later.',
        details: {
          retryAfterSeconds: throttlerLimitDetail.timeToBlockExpire,
        },
      },
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }
}
