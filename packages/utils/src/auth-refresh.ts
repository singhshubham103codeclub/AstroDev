import type { ApiErrorResponse, ApiPaginationMeta, ApiSuccessResponse } from '@astrodev/types';

export class AuthHttpError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = 'AuthHttpError';
  }
}

export interface RefreshedSessionData {
  accessToken: string;
  user?: unknown;
}

export type AuthHeadersInput =
  | Record<string, string>
  | Array<[string, string]>
  | { forEach(callback: (value: string, key: string) => void): void };

export interface AuthFetchResponseLike {
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
}

export type AuthFetchLike = (
  input: string,
  init?: Record<string, unknown>,
) => Promise<AuthFetchResponseLike>;

export interface AuthFetchClientConfig {
  baseUrl: string;
  getAccessToken?: () => string | null | undefined;
  onSessionRefreshed?: (session: RefreshedSessionData) => void;
  onRefreshFailed?: () => void;
  fetchFn?: AuthFetchLike;
}

export interface AuthFetchRequestInit {
  method?: string;
  headers?: AuthHeadersInput;
  body?: unknown;
  credentials?: 'omit' | 'same-origin' | 'include';
  signal?: unknown;
  mode?: string;
  cache?: string;
  redirect?: string;
  token?: string | null;
  retryOn401?: boolean;
}

const SAFE_OR_IDEMPOTENT_METHODS = new Set(['GET', 'HEAD', 'OPTIONS', 'PUT', 'DELETE']);
const NON_REFRESHABLE_AUTH_CODES = new Set([
  'SESSION_REVOKED',
  'ACCOUNT_DISABLED',
  'USER_NOT_FOUND',
  'FORBIDDEN_ROLE',
]);

function toNormalizedHeaderRecord(input: AuthHeadersInput | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!input) return result;
  if (Array.isArray(input)) {
    for (const [k, v] of input) {
      result[k] = v;
    }
    return result;
  }
  if (typeof (input as { forEach?: unknown }).forEach === 'function') {
    (input as { forEach(cb: (value: string, key: string) => void): void }).forEach(
      (value, key) => {
        result[key] = value;
      },
    );
    return result;
  }
  for (const [k, v] of Object.entries(input as Record<string, string>)) {
    if (v !== undefined) {
      result[k] = v;
    }
  }
  return result;
}

function getHeaderCaseInsensitive(headers: Record<string, string>, name: string): string | undefined {
  const lowerTarget = name.toLowerCase();
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === lowerTarget) return value;
  }
  return undefined;
}

function setHeaderIfMissing(
  headers: Record<string, string>,
  name: string,
  value: string,
): void {
  if (getHeaderCaseInsensitive(headers, name) === undefined) {
    headers[name] = value;
  }
}

function setHeaderOverwrite(
  headers: Record<string, string>,
  name: string,
  value: string,
): void {
  const lowerTarget = name.toLowerCase();
  for (const key of Object.keys(headers)) {
    if (key.toLowerCase() === lowerTarget) {
      delete headers[key];
    }
  }
  headers[name] = value;
}

function isFormDataBody(body: unknown): boolean {
  return Boolean(
    body &&
      typeof body === 'object' &&
      Object.prototype.toString.call(body) === '[object FormData]',
  );
}

export function isAuthRefreshExcludedPath(path: string): boolean {
  const cleanPath = path.split('?')[0] ?? path;
  return /\/auth\/(?:login|register|refresh|logout|otp(?:\/|$))/i.test(cleanPath);
}

export function isRequestSafeToReplayAfterRefresh(
  init: AuthFetchRequestInit | undefined,
  headers: Record<string, string>,
): boolean {
  if (init?.retryOn401 === false) return false;
  if (init?.retryOn401 === true) return true;

  const method = (init?.method ?? 'GET').toUpperCase();
  if (SAFE_OR_IDEMPOTENT_METHODS.has(method)) {
    return true;
  }

  // Non-idempotent mutations (POST/PATCH) must carry an explicit idempotency key to auto-replay.
  if (
    getHeaderCaseInsensitive(headers, 'idempotency-key')?.trim() ||
    getHeaderCaseInsensitive(headers, 'x-idempotency-key')?.trim()
  ) {
    return true;
  }

  if (typeof init?.body === 'string' && init.body.trim().startsWith('{')) {
    try {
      const parsed = JSON.parse(init.body) as Record<string, unknown>;
      if (typeof parsed.idempotencyKey === 'string' && parsed.idempotencyKey.trim().length > 0) {
        return true;
      }
    } catch {
      return false;
    }
  }

  return false;
}

export function createAuthFetchClient(config: AuthFetchClientConfig) {
  let inFlightRefresh: Promise<RefreshedSessionData> | null = null;

  const getFetch = (): AuthFetchLike => {
    if (config.fetchFn) return config.fetchFn;
    const globalFetch = (globalThis as { fetch?: AuthFetchLike }).fetch;
    if (!globalFetch) {
      throw new Error('Global fetch implementation is unavailable');
    }
    return globalFetch;
  };

  async function refreshSession(): Promise<RefreshedSessionData> {
    if (inFlightRefresh) {
      return inFlightRefresh;
    }

    inFlightRefresh = (async () => {
      try {
        const res = await getFetch()(`${config.baseUrl}/auth/refresh`, {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'XMLHttpRequest',
          },
          body: JSON.stringify({}),
        });

        const payload = (await res.json().catch(() => null)) as
          | ApiSuccessResponse<RefreshedSessionData>
          | ApiErrorResponse
          | null;

        if (!res.ok || !payload || !payload.success || !payload.data?.accessToken) {
          const err = payload && !payload.success ? payload.error : undefined;
          config.onRefreshFailed?.();
          throw new AuthHttpError(
            res.status,
            err?.code ?? 'REFRESH_FAILED',
            err?.message ?? `Session refresh failed (${res.status})`,
            err?.details,
          );
        }

        config.onSessionRefreshed?.(payload.data);
        return payload.data;
      } catch (error) {
        if (!(error instanceof AuthHttpError)) {
          config.onRefreshFailed?.();
        }
        throw error;
      } finally {
        inFlightRefresh = null;
      }
    })();

    return inFlightRefresh;
  }

  function buildHeaders(
    initHeaders: AuthHeadersInput | undefined,
    token: string | null | undefined,
    hasFormDataBody: boolean,
  ): Record<string, string> {
    const merged = toNormalizedHeaderRecord(initHeaders);
    if (!hasFormDataBody) {
      setHeaderIfMissing(merged, 'Content-Type', 'application/json');
    }
    setHeaderIfMissing(merged, 'X-Requested-With', 'XMLHttpRequest');
    if (token) {
      setHeaderOverwrite(merged, 'Authorization', `Bearer ${token}`);
    }
    return merged;
  }

  async function executeRequest<T, M = ApiPaginationMeta>(
    path: string,
    options: AuthFetchRequestInit = {},
    hasRetried = false,
  ): Promise<{ data: T; meta?: M }> {
    const { token, headers: rawHeaders, retryOn401: _retryFlag, ...rest } = options;
    const effectiveToken = token !== undefined ? token : config.getAccessToken?.();
    const requestHeaders = buildHeaders(rawHeaders, effectiveToken, isFormDataBody(rest.body));

    const res = await getFetch()(`${config.baseUrl}${path}`, {
      ...rest,
      credentials: 'include',
      headers: requestHeaders,
    });

    const payload = (await res.json().catch(() => null)) as
      | ApiSuccessResponse<T>
      | ApiErrorResponse
      | null;

    if (res.ok && payload && payload.success) {
      return {
        data: payload.data,
        meta: (payload as ApiSuccessResponse<T> & { meta?: M }).meta,
      };
    }

    const err = payload && !payload.success ? payload.error : undefined;
    const errorCode = err?.code ?? 'REQUEST_FAILED';

    if (res.status === 401 && NON_REFRESHABLE_AUTH_CODES.has(errorCode)) {
      config.onRefreshFailed?.();
    } else if (res.status === 401 && !hasRetried && !isAuthRefreshExcludedPath(path)) {
      const replayAllowed = isRequestSafeToReplayAfterRefresh(options, requestHeaders);
      const refreshed = await refreshSession();

      if (replayAllowed) {
        return executeRequest<T, M>(
          path,
          {
            ...options,
            token: refreshed.accessToken,
          },
          true,
        );
      }
    }

    throw new AuthHttpError(
      res.status,
      errorCode,
      err?.message ?? `Request failed (${res.status})`,
      err?.details,
    );
  }

  return {
    requestWithMeta: <T, M = ApiPaginationMeta>(path: string, options: AuthFetchRequestInit = {}) =>
      executeRequest<T, M>(path, options, false),
    refreshSession,
  };
}
