import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UserRole } from '@astrodev/types';
import { ApiClientError, webRequestWithMeta } from './web-auth-client';
import { useAuthStore } from '@/store/auth.store';

function createMemoryStorage() {
  const store = new Map<string, string>();
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
    clear: () => {
      store.clear();
    },
  };
}

function makeMockResponse(status: number, body: unknown): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as Response;
}

describe('apps/web webRequestWithMeta + useAuthStore single-flight refresh security', () => {
  const originalWindow = (globalThis as { window?: unknown }).window;
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    const sessionStorage = createMemoryStorage();
    const localStorage = createMemoryStorage();
    (globalThis as { window?: unknown }).window = { sessionStorage, localStorage };
    useAuthStore.getState().clearSession();
    useAuthStore.getState().setSession(
      {
        id: 'cust_1',
        fullName: 'Aarav',
        email: 'aarav@astrodev.in',
        phone: null,
        role: UserRole.CUSTOMER,
        walletBalancePaise: 5000,
        isFirstChatFreeUsed: false,
        preferredLanguage: 'en',
      },
      'expired_access_token',
    );
  });

  afterEach(() => {
    (globalThis as { window?: unknown }).window = originalWindow;
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('performs one single-flight refresh on concurrent 401s, updates Zustand/sessionStorage without storing refreshToken, and retries once', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/auth/refresh')) {
        return makeMockResponse(200, {
          success: true,
          data: {
            accessToken: 'fresh_access_token_2',
            refreshToken: 'opaque_refresh_secret_must_not_persist_in_storage',
            user: useAuthStore.getState().user,
          },
          timestamp: new Date().toISOString(),
        });
      }

      const headers = (init?.headers ?? {}) as Record<string, string>;
      if (headers.Authorization === 'Bearer fresh_access_token_2') {
        return makeMockResponse(200, {
          success: true,
          data: { path: url, balanced: true },
          timestamp: new Date().toISOString(),
        });
      }

      return makeMockResponse(401, {
        success: false,
        error: { code: 'SESSION_EXPIRED', message: 'Access token expired' },
        timestamp: new Date().toISOString(),
      });
    });
    globalThis.fetch = fetchMock as typeof fetch;

    const [wallet, me] = await Promise.all([
      webRequestWithMeta<{ balanced: boolean }>('/wallet'),
      webRequestWithMeta<{ path: string }>('/auth/me'),
    ]);

    expect(wallet.data.balanced).toBe(true);
    expect(me.data.path).toContain('/auth/me');

    const refreshCalls = fetchMock.mock.calls.filter(([url]) => String(url).endsWith('/auth/refresh'));
    expect(refreshCalls).toHaveLength(1);
    expect(refreshCalls[0]?.[1]).toMatchObject({ credentials: 'include' });

    const win = (globalThis as { window: { sessionStorage: Storage; localStorage: Storage } }).window;
    expect(useAuthStore.getState().accessToken).toBe('fresh_access_token_2');
    expect(win.sessionStorage.getItem('astrodev_web_access_token')).toBe('fresh_access_token_2');
    expect(win.localStorage.getItem('astrodev_web_access_token')).toBeNull();
    expect(win.localStorage.getItem('refreshToken')).toBeNull();
    expect(win.sessionStorage.getItem('refreshToken')).toBeNull();
  });

  it('clears Zustand and sessionStorage auth state cleanly when refresh fails', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/auth/refresh')) {
        return makeMockResponse(401, {
          success: false,
          error: { code: 'SESSION_REVOKED', message: 'Session revoked' },
          timestamp: new Date().toISOString(),
        });
      }
      return makeMockResponse(401, {
        success: false,
        error: { code: 'SESSION_EXPIRED', message: 'Expired' },
        timestamp: new Date().toISOString(),
      });
    });
    globalThis.fetch = fetchMock as typeof fetch;

    await expect(webRequestWithMeta('/wallet')).rejects.toBeInstanceOf(ApiClientError);

    expect(useAuthStore.getState().accessToken).toBeNull();
    expect(useAuthStore.getState().user).toBeNull();
    const win = (globalThis as { window: { sessionStorage: Storage } }).window;
    expect(win.sessionStorage.getItem('astrodev_web_access_token')).toBeNull();
  });
});
