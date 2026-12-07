'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ToastProvider } from '@astrodev/ui';
import { UserRole } from '@astrodev/types';
import { adminRequest, type AdminUser } from '@/lib/admin-api';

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

  useEffect(() => {
    let active = true;
    async function restore() {
      if (typeof window === 'undefined') return;
      const savedToken = window.sessionStorage.getItem(ADMIN_TOKEN_KEY);
      const savedPreview = window.sessionStorage.getItem(ADMIN_PREVIEW_KEY) === 'true';

      if (savedToken) {
        try {
          const me = await adminRequest<AdminUser>('/auth/me', savedToken);
          if (!active) return;
          if (me.role === UserRole.ADMIN) {
            setToken(savedToken);
            setUser(me);
            setPreviewMode(false);
          } else {
            window.sessionStorage.removeItem(ADMIN_TOKEN_KEY);
          }
        } catch {
          window.sessionStorage.removeItem(ADMIN_TOKEN_KEY);
        }
      } else if (savedPreview) {
        setPreviewMode(true);
        setUser({
          id: 'preview-admin',
          fullName: 'Sansthan Administrator',
          email: 'admin@astrodev.in',
          role: UserRole.ADMIN,
        });
      }
      if (active) setHydrated(true);
    }
    restore();
    return () => {
      active = false;
    };
  }, []);

  const login = useCallback(async (identifier: string, password: string) => {
    const res = await adminRequest<{ accessToken: string; user: AdminUser }>('/auth/login', null, {
      method: 'POST',
      body: JSON.stringify({ identifier: identifier.trim(), password }),
    });
    if (res.user.role !== UserRole.ADMIN) {
      throw new Error('Access denied: Administrator privileges required.');
    }
    if (typeof window !== 'undefined') {
      window.sessionStorage.setItem(ADMIN_TOKEN_KEY, res.accessToken);
      window.sessionStorage.removeItem(ADMIN_PREVIEW_KEY);
    }
    setToken(res.accessToken);
    setUser(res.user);
    setPreviewMode(false);
  }, []);

  const enterPreview = useCallback(() => {
    if (typeof window !== 'undefined') {
      window.sessionStorage.setItem(ADMIN_PREVIEW_KEY, 'true');
      window.sessionStorage.removeItem(ADMIN_TOKEN_KEY);
    }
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
    if (token) {
      adminRequest('/auth/logout', token, { method: 'POST' }).catch(() => undefined);
    }
    if (typeof window !== 'undefined') {
      window.sessionStorage.removeItem(ADMIN_TOKEN_KEY);
      window.sessionStorage.removeItem(ADMIN_PREVIEW_KEY);
    }
    setToken(null);
    setUser(null);
    setPreviewMode(false);
  }, [token]);

  const isLiveBackend = Boolean(token);
  const isAuthorized = isLiveBackend || previewMode;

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
