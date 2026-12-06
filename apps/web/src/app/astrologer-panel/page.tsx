'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Badge, Button, Card, Input } from '@astrodev/ui';
import { formatInrFromPaise, formatIstDateTime } from '@astrodev/utils';
import { PublicShell } from '@/components/layout/PublicShell';
import { apiRequest } from '@/lib/api';
import { useAuthStore } from '@/store/auth.store';

interface OverviewResponse {
  astrologer: { id: string; displayName: string; isOnline: boolean };
  earningsPaise: number;
  completedSessions: number;
  totalBilledMinutes: number;
  bookings: Array<{
    id: string;
    bookingCode: string;
    format: string;
    topic: string;
    status: string;
    scheduledStartAt: string;
    user: { fullName: string; phone: string | null };
    session?: { id: string } | null;
  }>;
}

export default function AstrologerPanelPage() {
  const { user, accessToken } = useAuthStore();
  const queryClient = useQueryClient();
  const [dayOfWeek, setDayOfWeek] = useState(1);
  const [startTimeIst, setStartTimeIst] = useState('09:00');
  const [endTimeIst, setEndTimeIst] = useState('21:00');

  const overviewQuery = useQuery({
    queryKey: ['astrologer-overview'],
    queryFn: () => apiRequest<OverviewResponse>('/astrologer-panel/overview', { token: accessToken }),
    enabled: Boolean(accessToken),
  });

  const toggleMutation = useMutation({
    mutationFn: (isOnline: boolean) =>
      apiRequest('/astrologer-panel/status', {
        method: 'PATCH',
        token: accessToken,
        body: JSON.stringify({ isOnline }),
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['astrologer-overview'] }),
  });

  const availMutation = useMutation({
    mutationFn: () =>
      apiRequest('/astrologer-panel/availability', {
        method: 'PATCH',
        token: accessToken,
        body: JSON.stringify({ dayOfWeek, startTimeIst, endTimeIst, slotMinutes: 30 }),
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['astrologer-overview'] }),
  });

  return (
    <PublicShell>
      <div className="max-w-6xl mx-auto px-4 md:px-8 py-8 space-y-8">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <Badge tone="gold">Acharya Operations Console</Badge>
            <h1 className="font-display text-display-mobile text-white mt-2">
              Acharya Dev Sharma — Astrologer Dashboard
            </h1>
          </div>
          {overviewQuery.data ? (
            <Button
              variant={overviewQuery.data.astrologer.isOnline ? 'tertiary' : 'outline'}
              onClick={() => toggleMutation.mutate(!overviewQuery.data!.astrologer.isOnline)}
            >
              {overviewQuery.data.astrologer.isOnline ? '● Online for Instant Calls' : 'Offline — Go Online'}
            </Button>
          ) : (
            <Link href="/login"><Button size="sm">Sign In as Acharya / Admin</Button></Link>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <Card>
            <div className="text-xs text-[#c5b49d]">Total Earnings</div>
            <div className="font-headline-lg text-headline-lg text-[#f7ee7a]">
              {formatInrFromPaise(overviewQuery.data?.earningsPaise ?? 0)}
            </div>
          </Card>
          <Card>
            <div className="text-xs text-[#c5b49d]">Completed Sessions</div>
            <div className="font-headline-lg text-headline-lg text-white">
              {overviewQuery.data?.completedSessions ?? 0}
            </div>
          </Card>
          <Card>
            <div className="text-xs text-[#c5b49d]">Total Consultation Minutes</div>
            <div className="font-headline-lg text-headline-lg text-[#5edf7e]">
              {overviewQuery.data?.totalBilledMinutes ?? 0} mins
            </div>
          </Card>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <Card className="lg:col-span-7 space-y-4">
            <h2 className="font-headline-md text-headline-md text-white">Upcoming & Active Bookings</h2>
            {overviewQuery.data?.bookings?.length ? (
              overviewQuery.data.bookings.map((b) => (
                <div
                  key={b.id}
                  className="rounded-xl bg-[#150d01] border border-[#3f301d] p-4 flex items-center justify-between gap-4"
                >
                  <div>
                    <div className="font-semibold text-white">
                      {b.user.fullName} • {b.topic}
                    </div>
                    <div className="text-xs text-[#c5b49d]">
                      {b.bookingCode} • {b.format} • {formatIstDateTime(b.scheduledStartAt)}
                    </div>
                  </div>
                  {b.session ? (
                    <Link href={`/consultation/${b.session.id}`}>
                      <Button size="sm">Join Room</Button>
                    </Link>
                  ) : null}
                </div>
              ))
            ) : (
              <p className="text-body-sm text-[#c5b49d]">
                {user ? 'No active bookings found yet.' : 'Authenticate with ASTROLOGER or ADMIN role to manage live bookings.'}
              </p>
            )}
          </Card>

          <Card className="lg:col-span-5 space-y-4">
            <h2 className="font-headline-md text-headline-md text-white">Availability Rules (IST)</h2>
            <Input
              label="Day of Week (0=Sun .. 6=Sat)"
              type="number"
              min={0}
              max={6}
              value={dayOfWeek}
              onChange={(e) => setDayOfWeek(Number(e.target.value))}
            />
            <div className="grid grid-cols-2 gap-3">
              <Input label="Start Time" type="time" value={startTimeIst} onChange={(e) => setStartTimeIst(e.target.value)} />
              <Input label="End Time" type="time" value={endTimeIst} onChange={(e) => setEndTimeIst(e.target.value)} />
            </div>
            <Button
              size="sm"
              onClick={() => availMutation.mutate()}
              isLoading={availMutation.isPending}
              disabled={!accessToken}
            >
              Save Availability Window
            </Button>
          </Card>
        </div>
      </div>
    </PublicShell>
  );
}
