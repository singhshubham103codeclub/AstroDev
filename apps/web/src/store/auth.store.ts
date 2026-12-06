'use client';

import { create } from 'zustand';
import type { AuthUserSummary } from '@astrodev/types';

interface AuthState {
  user: AuthUserSummary | null;
  accessToken: string | null;
  language: 'en' | 'hi';
  setSession: (user: AuthUserSummary, accessToken: string) => void;
  updateWalletBalance: (balancePaise: number) => void;
  toggleLanguage: () => void;
  clearSession: () => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  accessToken: null,
  language: 'en',
  setSession: (user, accessToken) => set({ user, accessToken }),
  updateWalletBalance: (balancePaise) =>
    set((state) => ({
      user: state.user ? { ...state.user, walletBalancePaise: balancePaise } : null,
    })),
  toggleLanguage: () =>
    set((state) => ({ language: state.language === 'en' ? 'hi' : 'en' })),
  clearSession: () => set({ user: null, accessToken: null }),
}));
