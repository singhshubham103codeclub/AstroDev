import type { ApiErrorResponse, ApiPaginationMeta, ApiSuccessResponse } from '@astrodev/types';

export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1';

export class ApiClientError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
  }
}

export async function apiRequestWithMeta<T, M extends ApiPaginationMeta = ApiPaginationMeta>(
  path: string,
  options: RequestInit & { token?: string | null } = {},
): Promise<{ data: T; meta?: M }> {
  if (process.env.NEXT_PUBLIC_ASTRODEV_PREVIEW === '1') {
    const { previewRequest } = await import('./preview-api');
    return (await previewRequest(path, options)) as { data: T; meta?: M };
  }
  const { token, headers, ...rest } = options;
  const res = await fetch(`${API_BASE_URL}${path}`, {
    ...rest,
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
  });

  const payload = (await res.json().catch(() => null)) as
    | ApiSuccessResponse<T>
    | ApiErrorResponse
    | null;

  if (!res.ok || !payload || !payload.success) {
    const err = payload && !payload.success ? payload.error : undefined;
    throw new ApiClientError(
      res.status,
      err?.code ?? 'REQUEST_FAILED',
      err?.message ?? `Request failed (${res.status})`,
      err?.details,
    );
  }

  return { data: payload.data, meta: payload.meta as M };
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit & { token?: string | null } = {},
): Promise<T> {
  const result = await apiRequestWithMeta<T>(path, options);
  return result.data;
}
