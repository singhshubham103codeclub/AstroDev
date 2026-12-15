'use client';

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ToastProvider } from '@astrodev/ui';
import { UserRole } from '@astrodev/types';
import { adminRequest, configureAdminAuthHandlers, type AdminUser } from '@/lib/admin-api';

const ADMIN_TOKEN_KEY = 'astrodev_admin_token';
const ADMIN_PREVIEW_KEY = 'astrodev_admin_preview';

interface AdminAuthContextValue {
  token: string | null;
  user: AdminUser | null;
  previewMode: boolean;
  isLiveBackend: boolean;
  isAuthorized: boolean;
  hydrated: boolean;
  login: (identifier: string, password: string) => Promise<void>;
  enterPreview: () => void;
  logout: () => void;
}

const AdminAuthContext = createContext<AdminAuthContextValue | null>(null);

function AdminAuthProviderInner({ children }: { children: React.ReactNode }) {
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<AdminUser | null>(null);
  const [previewMode, setPreviewMode] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const tokenRef = useRef<string | null>(null);
  tokenRef.current = token;

  const clearLocalAuth = useCallback(() => {
    if (typeof window !== 'undefined') {
      try {
        window.sessionStorage.removeItem(ADMIN_TOKEN_KEY);
        window.sessionStorage.removeItem(ADMIN_PREVIEW_KEY);
      } catch {
        // Ignore storage cleanup errors
      }
    }
    tokenRef.current = null;
    setToken(null);
    setUser(null);
    setPreviewMode(false);
  }, []);

  useEffect(() => {
    configureAdminAuthHandlers({
      getAccessToken: () => {
        if (tokenRef.current) return tokenRef.current;
        if (typeof window === 'undefined') return null;
        try {
          return window.sessionStorage.getItem(ADMIN_TOKEN_KEY);
        } catch {
          return null;
        }
      },
      onSessionRefreshed: (session) => {
        const refreshedUser = session.user as AdminUser | undefined;
        if (refreshedUser && refreshedUser.role !== UserRole.ADMIN) {
          clearLocalAuth();
          return;
        }
        if (typeof window !== 'undefined') {
          try {
            window.sessionStorage.setItem(ADMIN_TOKEN_KEY, session.accessToken);
            window.sessionStorage.removeItem(ADMIN_PREVIEW_KEY);
          } catch {
            // Ignore storage errors
          }
        }
        tokenRef.current = session.accessToken;
        setToken(session.accessToken);
        if (refreshedUser) {
          setUser(refreshedUser);
        }
        setPreviewMode(false);
      },
      onRefreshFailed: () => {
        clearLocalAuth();
      },
    });
  }, [clearLocalAuth]);

  useEffect(() => {
    let active = true;
    async function restore() {
      if (typeof window === 'undefined') return;
      const savedToken = window.sessionStorage.getItem(ADMIN_TOKEN_KEY);
      const savedPreview = window.sessionStorage.getItem(ADMIN_PREVIEW_KEY) === 'true';

      if (savedPreview && !savedToken) {
        setPreviewMode(true);
        setUser({
          id: 'preview-admin',
          fullName: 'Sansthan Administrator',
          email: 'admin@astrodev.in',
          role: UserRole.ADMIN,
        });
        if (active) setHydrated(true);
        return;
      }

      try {
        const me = await adminRequest<AdminUser>('/auth/me', savedToken);
        if (!active) return;
        if (me.role === UserRole.ADMIN) {
          const resolvedToken = tokenRef.current ?? savedToken;
          setToken(resolvedToken);
          setUser(me);
          setPreviewMode(false);
        } else {
          adminRequest('/auth/logout', tokenRef.current ?? savedToken, { method: 'POST' }).catch(
            () => undefined,
          );
          clearLocalAuth();
        }
      } catch {
        clearLocalAuth();
      }
      if (active) setHydrated(true);
    }
    restore();
    return () => {
      active = false;
    };
  }, [clearLocalAuth]);

  const login = useCallback(async (identifier: string, password: string) => {
    const res = await adminRequest<{ accessToken: string; user: AdminUser }>('/auth/login', null, {
      method: 'POST',
      body: JSON.stringify({ identifier: identifier.trim(), password }),
    });
    if (res.user.role !== UserRole.ADMIN) {
      await adminRequest('/auth/logout', res.accessToken, { method: 'POST' }).catch(
        () => undefined,
      );
      throw new Error('Access denied: Administrator privileges required.');
    }
    if (typeof window !== 'undefined') {
      window.sessionStorage.setItem(ADMIN_TOKEN_KEY, res.accessToken);
      window.sessionStorage.removeItem(ADMIN_PREVIEW_KEY);
    }
    tokenRef.current = res.accessToken;
    setToken(res.accessToken);
    setUser(res.user);
    setPreviewMode(false);
  }, []);

  const enterPreview = useCallback(() => {
    if (typeof window !== 'undefined') {
      window.sessionStorage.setItem(ADMIN_PREVIEW_KEY, 'true');
      window.sessionStorage.removeItem(ADMIN_TOKEN_KEY);
    }
    tokenRef.current = null;
    setToken(null);
    setPreviewMode(true);
    setUser({
      id: 'preview-admin',
      fullName: 'Sansthan Administrator',
      email: 'admin@astrodev.in',
      role: UserRole.ADMIN,
    });
  }, []);

  const logout = useCallback(() => {
    const activeToken = tokenRef.current;
    if (!previewMode) {
      adminRequest('/auth/logout', activeToken, { method: 'POST' }).catch(() => undefined);
    }
    clearLocalAuth();
  }, [clearLocalAuth, previewMode]);

  const isLiveBackend = Boolean(token) && user?.role === UserRole.ADMIN;
  const isAuthorized = (isLiveBackend && user?.role === UserRole.ADMIN) || previewMode;

  return (
    <AdminAuthContext.Provider
      value={{
        token,
        user,
        previewMode,
        isLiveBackend,
        isAuthorized,
        hydrated,
        login,
        enterPreview,
        logout,
      }}
    >
      {children}
    </AdminAuthContext.Provider>
  );
}

export function useAdminAuth() {
  const ctx = useContext(AdminAuthContext);
  if (!ctx) throw new Error('useAdminAuth must be used inside AdminProviders');
  return ctx;
}

export function AdminProviders({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 20_000,
            retry: 1,
          },
        },
      }),
  );

  return (
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <AdminAuthProviderInner>{children}</AdminAuthProviderInner>
      </ToastProvider>
    </QueryClientProvider>
  );
}
