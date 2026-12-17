import type { ApiPaginationMeta, AuthUserSummary } from '@astrodev/types';
import {
  AuthHttpError,
  createAuthFetchClient,
  type AuthFetchRequestInit,
} from '@astrodev/utils';
import { useAuthStore } from '@/store/auth.store';

export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1';

export class ApiClientError extends AuthHttpError {
  constructor(status: number, code: string, message: string, details?: unknown) {
    super(status, code, message, details);
    this.name = 'ApiClientError';
  }
}

export const webAuthClient = createAuthFetchClient({
  baseUrl: API_BASE_URL,
  getAccessToken: () => {
    const state = useAuthStore.getState();
    return state.accessToken ?? state.readStoredToken();
  },
  onSessionRefreshed: (session) => {
    useAuthStore
      .getState()
      .setAccessToken(session.accessToken, session.user as AuthUserSummary | undefined);
  },
  onRefreshFailed: () => {
    useAuthStore.getState().clearSession();
  },
});

export async function webRequestWithMeta<T, M extends ApiPaginationMeta = ApiPaginationMeta>(
  path: string,
  options: AuthFetchRequestInit = {},
): Promise<{ data: T; meta?: M }> {
  try {
    return await webAuthClient.requestWithMeta<T, M>(path, options);
  } catch (error) {
    if (error instanceof AuthHttpError) {
      throw new ApiClientError(error.status, error.code, error.message, error.details);
    }
    throw error;
  }
}
