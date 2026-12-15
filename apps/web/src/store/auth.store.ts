'use client';

import { create } from 'zustand';
import type { AuthUserSummary } from '@astrodev/types';

const TOKEN_KEY = 'astrodev_web_access_token';
const LANG_KEY = 'astrodev_web_lang';

interface AuthState {
  user: AuthUserSummary | null;
  accessToken: string | null;
  language: 'en' | 'hi';
  hydrated: boolean;
  setSession: (user: AuthUserSummary, accessToken: string) => void;
  setAccessToken: (accessToken: string, user?: AuthUserSummary) => void;
  setUser: (user: AuthUserSummary | null) => void;
  updateWalletBalance: (balancePaise: number) => void;
  toggleLanguage: () => void;
  setLanguage: (language: 'en' | 'hi') => void;
  setHydrated: (hydrated: boolean) => void;
  clearSession: () => void;
  readStoredToken: () => string | null;
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  accessToken: null,
  language: 'en',
  hydrated: false,
  setSession: (user, accessToken) => {
    if (typeof window !== 'undefined') {
      try {
        if (accessToken) {
          window.sessionStorage.setItem(TOKEN_KEY, accessToken);
        }
      } catch {
        // Ignore storage errors in restricted environments
      }
    }
    set({ user, accessToken, language: user.preferredLanguage ?? 'en', hydrated: true });
  },
  setAccessToken: (accessToken, user) => {
    if (typeof window !== 'undefined') {
      try {
        window.sessionStorage.setItem(TOKEN_KEY, accessToken);
      } catch {
        // Ignore storage errors in restricted environments
      }
    }
    set((state) => ({
      accessToken,
      ...(user ? { user, language: user.preferredLanguage ?? state.language } : {}),
      hydrated: true,
    }));
  },
  setUser: (user) => set({ user }),
  updateWalletBalance: (balancePaise) =>
    set((state) => ({
      user: state.user ? { ...state.user, walletBalancePaise: balancePaise } : null,
    })),
  toggleLanguage: () =>
    set((state) => {
      const next = state.language === 'en' ? 'hi' : 'en';
      if (typeof window !== 'undefined') {
        try {
          window.sessionStorage.setItem(LANG_KEY, next);
        } catch {
          // Ignore storage errors
        }
      }
      return { language: next };
    }),
  setLanguage: (language) => set({ language }),
  setHydrated: (hydrated) => set({ hydrated }),
  clearSession: () => {
    if (typeof window !== 'undefined') {
      try {
        window.sessionStorage.removeItem(TOKEN_KEY);
      } catch {
        // Ignore storage errors
      }
    }
    set({ user: null, accessToken: null, hydrated: true });
  },
  readStoredToken: () => {
    if (typeof window === 'undefined') return null;
    try {
      return window.sessionStorage.getItem(TOKEN_KEY);
    } catch {
      return null;
    }
  },
}));
