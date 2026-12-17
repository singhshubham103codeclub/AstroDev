import type { ApiPaginationMeta } from '@astrodev/types';
import type { AuthFetchRequestInit } from '@astrodev/utils';
import { API_BASE_URL, ApiClientError, webRequestWithMeta } from './web-auth-client';

export { API_BASE_URL, ApiClientError };

export async function apiRequestWithMeta<T, M extends ApiPaginationMeta = ApiPaginationMeta>(
  path: string,
  options: AuthFetchRequestInit = {},
): Promise<{ data: T; meta?: M }> {
  return webRequestWithMeta<T, M>(path, options);
}

export async function apiRequest<T>(
  path: string,
  options: AuthFetchRequestInit = {},
): Promise<T> {
  const result = await apiRequestWithMeta<T>(path, options);
  return result.data;
}
