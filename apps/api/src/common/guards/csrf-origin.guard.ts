import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import type { Request } from 'express';
import { getAllowedCorsOrigins } from '../../config/env';

const STATE_CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

@Injectable()
export class CsrfOriginGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    if (context.getType() !== 'http') return true;
    const req = context.switchToHttp().getRequest<Request>();
    const method = (req.method ?? 'GET').toUpperCase();
    if (!STATE_CHANGING_METHODS.has(method)) {
      return true;
    }

    const allowedOrigins = getAllowedCorsOrigins();
    const rawOrigin = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : undefined;
    const rawReferer = typeof req.headers.referer === 'string' ? req.headers.referer.trim() : undefined;
    const secFetchSite =
      typeof req.headers['sec-fetch-site'] === 'string'
        ? req.headers['sec-fetch-site'].trim().toLowerCase()
        : undefined;

    if (secFetchSite === 'cross-site') {
      throw new ForbiddenException({
        code: 'CSRF_ORIGIN_FORBIDDEN',
        message: 'Cross-site state-changing requests are forbidden.',
      });
    }

    if (rawOrigin) {
      if (rawOrigin === 'null' || !allowedOrigins.includes(rawOrigin)) {
        throw new ForbiddenException({
          code: 'CSRF_ORIGIN_FORBIDDEN',
          message: 'Request origin is not permitted for state-changing operations.',
        });
      }
    } else if (rawReferer) {
      let refererOrigin: string | null = null;
      try {
        refererOrigin = new URL(rawReferer).origin;
      } catch {
        refererOrigin = null;
      }
      if (!refererOrigin || !allowedOrigins.includes(refererOrigin)) {
        throw new ForbiddenException({
          code: 'CSRF_ORIGIN_FORBIDDEN',
          message: 'Request referer origin is not permitted for state-changing operations.',
        });
      }
    }

    const cookies = (req.cookies ?? {}) as Record<string, string | undefined>;
    const hasAuthCookies = Boolean(cookies.astrodev_access_token || cookies.astrodev_refresh_token);
    const hasBearerToken =
      typeof req.headers.authorization === 'string' &&
      req.headers.authorization.startsWith('Bearer ');

    // Cookie-backed state-changing requests without Bearer authentication must prove non-form/non-simple origin intent.
    if (hasAuthCookies && !hasBearerToken) {
      const contentType =
        typeof req.headers['content-type'] === 'string'
          ? req.headers['content-type'].toLowerCase()
          : '';
      const hasCustomCsrfSignal =
        Boolean(typeof req.headers['x-requested-with'] === 'string' && req.headers['x-requested-with'].trim()) ||
        Boolean(typeof req.headers['x-csrf-token'] === 'string' && req.headers['x-csrf-token'].trim()) ||
        contentType.startsWith('application/json');

      if (!hasCustomCsrfSignal) {
        throw new ForbiddenException({
          code: 'CSRF_HEADER_REQUIRED',
          message: 'Cookie-authenticated mutations require an explicit JSON or CSRF request header.',
        });
      }
    }

    return true;
  }
}
