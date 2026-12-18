'use client';

import { createContext, useContext, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { PlatformConfigResponse } from '@astrodev/types';
import { apiRequest, ApiClientError } from '@/lib/api';
import { useAuthStore } from '@/store/auth.store';

function usePublicPolicy() {
  const query = useQuery({
    queryKey: ['platform-config'],
    queryFn: () => apiRequest<PlatformConfigResponse>('/platform/config', { cache: 'no-store' }),
    refetchInterval: 30000,
    refetchOnWindowFocus: 'always',
    refetchOnReconnect: 'always',
  });
  const used = useAuthStore((s) => s.user?.isFirstChatFreeUsed);
  const config = query.isSuccess ? query.data : undefined;
  const paused = !config || config.maintenanceMode;
  const notice = !config
    ? query.isPending
      ? 'Checking availability…'
      : 'Unable to check availability. Please try again.'
    : config.maintenanceMode
      ? 'New bookings, recharges and pooja orders are paused for maintenance.'
      : '';

  function explainError(error: unknown) {
    if (
      error instanceof ApiClientError &&
      [
        'MAINTENANCE_MODE',
        'PLATFORM_CONFIG_UNAVAILABLE',
        'FREE_TRIAL_UNAVAILABLE',
        'RECHARGE_BELOW_MINIMUM',
      ].includes(error.code)
    ) {
      void query.refetch();
      if (error.code === 'MAINTENANCE_MODE') return 'Temporarily paused for maintenance.';
      if (error.code === 'PLATFORM_CONFIG_UNAVAILABLE')
        return 'Unable to check availability. Please try again.';
    }
    return error instanceof Error ? error.message : 'Please try again.';
  }

  return {
    config,
    paused,
    notice,
    offerTrial: Boolean(config?.freeTrialEnabled && !paused && !used),
    explainError,
    retry: query.isError ? query.refetch : undefined,
  };
}

const Context = createContext<ReturnType<typeof usePublicPolicy> | null>(null);

export function PlatformProvider({ children }: { children: ReactNode }) {
  const value = usePublicPolicy();
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function usePlatform() {
  const value = useContext(Context);
  if (!value) throw new Error('PlatformProvider is missing');
  return value;
}

export function TrialText({ children, fallback }: { children: ReactNode; fallback: string }) {
  return usePlatform().offerTrial ? children : fallback;
}
