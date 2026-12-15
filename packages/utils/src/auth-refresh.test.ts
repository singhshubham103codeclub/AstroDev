import { describe, expect, it, vi } from 'vitest';
import {
  AuthHttpError,
  createAuthFetchClient,
  isAuthRefreshExcludedPath,
} from './auth-refresh';

function jsonResponse(status: number, body: unknown) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  };
}

describe('createAuthFetchClient (Phase 2A.3 Single-Flight Refresh & Retry Safety)', () => {
  it('deduplicates concurrent 401 failures into a single /auth/refresh call and retries once', async () => {
    let currentToken = 'expired_token_1';
    const refreshedCallback = vi.fn((session: { accessToken: string }) => {
      currentToken = session.accessToken;
    });
    const failedCallback = vi.fn();

    const fetchMock = vi.fn(async (url: string, init?: Record<string, unknown>) => {
      if (url.endsWith('/auth/refresh')) {
        return jsonResponse(200, {
          success: true,
          data: { accessToken: 'fresh_token_2', user: { id: 'u_1' } },
          timestamp: new Date().toISOString(),
        });
      }

      const headers = (init?.headers ?? {}) as Record<string, string>;
      if (headers.Authorization === 'Bearer fresh_token_2') {
        return jsonResponse(200, {
          success: true,
          data: { endpoint: url, ok: true },
          timestamp: new Date().toISOString(),
        });
      }

      return jsonResponse(401, {
        success: false,
        error: { code: 'SESSION_EXPIRED', message: 'Access token has expired' },
        timestamp: new Date().toISOString(),
      });
    });

    const client = createAuthFetchClient({
      baseUrl: 'https://api.astrodev.test/api/v1',
      getAccessToken: () => currentToken,
      onSessionRefreshed: refreshedCallback,
      onRefreshFailed: failedCallback,
      fetchFn: fetchMock,
    });

    const [r1, r2, r3] = await Promise.all([
      client.requestWithMeta<{ endpoint: string }>('/wallet'),
      client.requestWithMeta<{ endpoint: string }>('/bookings'),
      client.requestWithMeta<{ endpoint: string }>('/auth/me'),
    ]);

    expect(r1.data.endpoint).toContain('/wallet');
    expect(r2.data.endpoint).toContain('/bookings');
    expect(r3.data.endpoint).toContain('/auth/me');

    const refreshCalls = fetchMock.mock.calls.filter(([url]) => url.endsWith('/auth/refresh'));
    expect(refreshCalls).toHaveLength(1);
    expect(refreshCalls[0]?.[1]).toMatchObject({
      method: 'POST',
      credentials: 'include',
    });
    expect(refreshedCallback).toHaveBeenCalledTimes(1);
    expect(failedCallback).not.toHaveBeenCalled();
    expect(currentToken).toBe('fresh_token_2');
  });

  it('retries at most once and prevents infinite refresh loops', async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url.endsWith('/auth/refresh')) {
        return jsonResponse(200, {
          success: true,
          data: { accessToken: 'still_rejected_token' },
          timestamp: new Date().toISOString(),
        });
      }
      return jsonResponse(401, {
        success: false,
        error: { code: 'SESSION_EXPIRED', message: 'Still rejected' },
        timestamp: new Date().toISOString(),
      });
    });

    const client = createAuthFetchClient({
      baseUrl: 'https://api.astrodev.test/api/v1',
      getAccessToken: () => 'expired_token',
      fetchFn: fetchMock,
    });

    await expect(client.requestWithMeta('/wallet')).rejects.toBeInstanceOf(AuthHttpError);

    const refreshCalls = fetchMock.mock.calls.filter(([url]) => url.endsWith('/auth/refresh'));
    const walletCalls = fetchMock.mock.calls.filter(([url]) => url.endsWith('/wallet'));
    expect(refreshCalls).toHaveLength(1);
    expect(walletCalls).toHaveLength(2);
  });

  it('calls onRefreshFailed when /auth/refresh fails and never triggers refresh on auth endpoints', async () => {
    const failedCallback = vi.fn();
    const fetchMock = vi.fn(async (url: string) => {
      if (url.endsWith('/auth/refresh')) {
        return jsonResponse(401, {
          success: false,
          error: { code: 'SESSION_REVOKED', message: 'Refresh revoked' },
          timestamp: new Date().toISOString(),
        });
      }
      return jsonResponse(401, {
        success: false,
        error: { code: 'INVALID_TOKEN', message: 'Unauthorized' },
        timestamp: new Date().toISOString(),
      });
    });

    const client = createAuthFetchClient({
      baseUrl: 'https://api.astrodev.test/api/v1',
      getAccessToken: () => 'old_token',
      onRefreshFailed: failedCallback,
      fetchFn: fetchMock,
    });

    await expect(client.requestWithMeta('/wallet')).rejects.toMatchObject({
      status: 401,
      code: 'SESSION_REVOKED',
    });
    expect(failedCallback).toHaveBeenCalledTimes(1);

    // Auth endpoints must never invoke automatic /auth/refresh
    for (const authPath of [
      '/auth/login',
      '/auth/register',
      '/auth/refresh',
      '/auth/logout',
      '/auth/otp/request',
      '/auth/otp/verify',
    ]) {
      expect(isAuthRefreshExcludedPath(authPath)).toBe(true);
      await expect(client.requestWithMeta(authPath, { method: 'POST' })).rejects.toBeInstanceOf(
        AuthHttpError,
      );
    }
    const totalRefreshCalls = fetchMock.mock.calls.filter(([url]) => url.endsWith('/auth/refresh'));
    // 1 from /wallet + 1 direct call to '/auth/refresh' itself = 2 total
    expect(totalRefreshCalls).toHaveLength(2);
  });

  it('clears local auth immediately on SESSION_REVOKED or ACCOUNT_DISABLED without calling refresh', async () => {
    const failedCallback = vi.fn();
    const fetchMock = vi.fn(async () =>
      jsonResponse(401, {
        success: false,
        error: { code: 'ACCOUNT_DISABLED', message: 'Disabled' },
        timestamp: new Date().toISOString(),
      }),
    );

    const client = createAuthFetchClient({
      baseUrl: 'https://api.astrodev.test/api/v1',
      getAccessToken: () => 'old_token',
      onRefreshFailed: failedCallback,
      fetchFn: fetchMock,
    });

    await expect(client.requestWithMeta('/auth/me')).rejects.toMatchObject({
      code: 'ACCOUNT_DISABLED',
    });
    expect(failedCallback).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('refuses to auto-replay non-idempotent POST/PATCH without an idempotency key, but replays idempotent ones', async () => {
    let calls = 0;
    const fetchMock = vi.fn(async (url: string, init?: Record<string, unknown>) => {
      if (url.endsWith('/auth/refresh')) {
        return jsonResponse(200, {
          success: true,
          data: { accessToken: 'new_token_2' },
          timestamp: new Date().toISOString(),
        });
      }
      calls += 1;
      const headers = (init?.headers ?? {}) as Record<string, string>;
      if (headers.Authorization === 'Bearer new_token_2') {
        return jsonResponse(200, {
          success: true,
          data: { booked: true },
          timestamp: new Date().toISOString(),
        });
      }
      return jsonResponse(401, {
        success: false,
        error: { code: 'SESSION_EXPIRED', message: 'Expired' },
        timestamp: new Date().toISOString(),
      });
    });

    const client = createAuthFetchClient({
      baseUrl: 'https://api.astrodev.test/api/v1',
      getAccessToken: () => 'expired_token',
      fetchFn: fetchMock,
    });

    // Unsafe POST without idempotencyKey -> refreshes session OR rejects WITHOUT replaying POST
    await expect(
      client.requestWithMeta('/reviews', {
        method: 'POST',
        body: JSON.stringify({ rating: 5 }),
      }),
    ).rejects.toBeInstanceOf(AuthHttpError);
    expect(calls).toBe(1);

    // Safe idempotent POST carrying idempotencyKey -> replays once and succeeds!
    const res = await client.requestWithMeta<{ booked: boolean }>('/bookings', {
      method: 'POST',
      body: JSON.stringify({ astrologerId: 'ast_1', idempotencyKey: 'idem_booking_12345' }),
    });
    expect(res.data.booked).toBe(true);
    const bookingCalls = fetchMock.mock.calls.filter(([url]) => url.endsWith('/bookings'));
    expect(bookingCalls).toHaveLength(2);
  });
});
