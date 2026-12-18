'use client';

import { PlatformProvider } from '@/components/PlatformConfig';
import React, { useEffect, useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ToastProvider } from '@astrodev/ui';
import { fetchMe } from '@/services/sanctuary.service';
import { useAuthStore } from '@/store/auth.store';

function SessionHydrator() {
  const { hydrated, setSession, setHydrated, readStoredToken } = useAuthStore();

  useEffect(() => {
    if (hydrated) return;
    let cancelled = false;
    const token = readStoredToken();

    fetchMe(token)
      .then((user) => {
        if (!cancelled) {
          const latestToken = useAuthStore.getState().accessToken ?? token ?? '';
          setSession(user, latestToken);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setHydrated(true);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [hydrated, setSession, setHydrated, readStoredToken]);

  return null;
}

export function Providers({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 30_000,
            retry: 1,
            refetchOnWindowFocus: false,
          },
        },
      }),
  );

  return (
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <SessionHydrator />
        <PlatformProvider>{children}</PlatformProvider>
      </ToastProvider>
    </QueryClientProvider>
  );
}
