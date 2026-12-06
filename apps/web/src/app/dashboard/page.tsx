'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Badge, Button, Card, EmptyState, Input, MaterialIcon } from '@astrodev/ui';
import { formatInrFromPaise, formatIstDateTime } from '@astrodev/utils';
import { DashboardSidebar } from '@/components/layout/DashboardSidebar';
import { apiRequest } from '@/lib/api';
import { useAuthStore } from '@/store/auth.store';

interface BookingItem {
  id: string;
  bookingCode: string;
  format: string;
  topic: string;
  status: string;
  scheduledStartAt: string;
  estimatedPaise: number;
  service: { name: string };
  session?: { id: string; status: string } | null;
}

interface BirthProfileItem {
  id: string;
  label: string;
  fullName: string;
  birthDate: string;
  birthTime: string;
  birthPlace: string;
}

export default function CustomerDashboardPage() {
  const { user, accessToken, clearSession } = useAuthStore();
  const queryClient = useQueryClient();
  const [newProfile, setNewProfile] = useState({
    label: 'Family Member',
    fullName: '',
    birthDate: '1994-08-14',
    birthTime: '16:25',
    birthPlace: 'Varanasi, India',
  });

  const bookingsQuery = useQuery({
    queryKey: ['my-bookings'],
    queryFn: () => apiRequest<BookingItem[]>('/bookings', { token: accessToken }),
    enabled: Boolean(user),
  });

  const profilesQuery = useQuery({
    queryKey: ['my-birth-profiles'],
    queryFn: () => apiRequest<BirthProfileItem[]>('/users/me/birth-profiles', { token: accessToken }),
    enabled: Boolean(user),
  });

  const notificationsQuery = useQuery({
    queryKey: ['my-notifications'],
    queryFn: () =>
      apiRequest<Array<{ id: string; title: string; body: string; createdAt: string }>>(
        '/users/me/notifications',
        { token: accessToken },
      ),
    enabled: Boolean(user),
  });

  const addProfileMutation = useMutation({
    mutationFn: () =>
      apiRequest('/users/me/birth-profiles', {
        method: 'POST',
        token: accessToken,
        body: JSON.stringify(newProfile),
      }),
    onSuccess: () => {
      setNewProfile((prev) => ({ ...prev, fullName: '' }));
      queryClient.invalidateQueries({ queryKey: ['my-birth-profiles'] });
    },
  });

  return (
    <div className="theme-dashboard min-h-screen bg-background text-on-surface flex">
      <DashboardSidebar />
      <main className="flex-1 lg:ml-64 p-4 md:p-8 max-w-6xl space-y-8">
        <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-outline-variant/50 pb-6">
          <div>
            <span className="text-label-sm uppercase tracking-widest text-primary">
              Vedic Sanctuary Portal
            </span>
            <h1 className="font-display text-headline-lg text-white mt-1">
              Consultation Sanctuary{' '}
              <span className="text-primary">
                Total: {bookingsQuery.data?.length ?? 0}
              </span>
            </h1>
          </div>
          <div className="flex items-center gap-3">
            <Link href="/book">
              <Button size="sm">New Consultation</Button>
            </Link>
            {user ? (
              <Button
                variant="outline"
                size="sm"
                onClick={async () => {
                  await apiRequest('/auth/logout', { method: 'POST', token: accessToken }).catch(
                    () => undefined,
                  );
                  clearSession();
                }}
              >
                Logout
              </Button>
            ) : (
              <Link href="/login">
                <Button variant="outline" size="sm">Sign In</Button>
              </Link>
            )}
          </div>
        </header>

        {!user ? (
          <Card elevated className="flex flex-col sm:flex-row items-center justify-between gap-4">
            <div>
              <h2 className="font-headline-md text-title text-white">
                Sign in to unlock your personal Consultation Sanctuary
              </h2>
              <p className="text-body-sm text-on-surface-variant mt-1">
                Manage saved family Kundlis, wallet transactions, and active Acharya sessions.
              </p>
            </div>
            <Link href="/login">
              <Button>Sign In via OTP / Password</Button>
            </Link>
          </Card>
        ) : null}

        {/* Top Summary Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <Card>
            <div className="text-label-sm text-outline uppercase">Seeker Profile</div>
            <h2 className="font-headline-md text-headline-md text-white mt-1">
              {user?.fullName ?? 'Guest Seeker'}
            </h2>
            <p className="text-body-sm text-on-surface-variant mt-1">
              {user?.email ?? user?.phone ?? 'Not signed in'}
            </p>
          </Card>
          <Card>
            <div className="text-label-sm text-outline uppercase">Dakshina Wallet</div>
            <div className="font-headline-md text-headline-lg text-primary mt-1">
              {formatInrFromPaise(user?.walletBalancePaise ?? 0)}
            </div>
            <Link href="/wallet" className="text-body-sm text-tertiary hover:underline mt-1 inline-block">
              Recharge or View Passbook →
            </Link>
          </Card>
          <Card>
            <div className="text-label-sm text-outline uppercase">Sanctuary Notifications</div>
            <div className="font-headline-md text-headline-lg text-white mt-1">
              {notificationsQuery.data?.length ?? 0} Updates
            </div>
            <p className="text-body-sm text-on-surface-variant mt-1">
              {notificationsQuery.data?.[0]?.title ?? 'All cosmic alerts up to date'}
            </p>
          </Card>
        </div>

        {/* Sacred Session Archives */}
        <section id="archives" className="space-y-4">
          <h2 className="font-headline-md text-headline-md text-white">Sacred Session Archives</h2>
          {bookingsQuery.data && bookingsQuery.data.length > 0 ? (
            <div className="space-y-3">
              {bookingsQuery.data.map((b) => (
                <Card key={b.id} className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <Badge tone={b.status === 'COMPLETED' ? 'emerald' : 'gold'}>{b.status}</Badge>
                      <span className="text-label-sm text-outline">{b.bookingCode}</span>
                    </div>
                    <h3 className="font-headline-md text-title text-white">
                      {b.service.name} — {b.topic}
                    </h3>
                    <p className="text-body-sm text-on-surface-variant">
                      {b.format} • {formatIstDateTime(b.scheduledStartAt)} • Est.{' '}
                      {formatInrFromPaise(b.estimatedPaise)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2.5">
                    {b.session ? (
                      <Link
                        href={
                          b.format === 'CHAT'
                            ? `/consultation/${b.session.id}`
                            : `/consultation/${b.session.id}/call`
                        }
                      >
                        <Button size="sm" variant="secondary">
                          <MaterialIcon name="login" className="text-[18px]" />
                          Enter Room
                        </Button>
                      </Link>
                    ) : null}
                  </div>
                </Card>
              ))}
            </div>
          ) : (
            <EmptyState
              title="No consultations booked yet"
              description="Book your first 1-on-1 chat, audio, or video session with Acharya Dev Sharma."
              action={
                <Link href="/book">
                  <Button size="sm">Book Consultation</Button>
                </Link>
              }
            />
          )}
        </section>

        {/* Birth Profiles Management */}
        <section id="birth-profiles" className="space-y-4">
          <h2 className="font-headline-md text-headline-md text-white">
            Account Settings & Sacred Birth Details
          </h2>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Card className="space-y-3">
              <h3 className="font-headline-md text-title text-white">Saved Family Profiles</h3>
              {profilesQuery.data && profilesQuery.data.length > 0 ? (
                profilesQuery.data.map((bp) => (
                  <div
                    key={bp.id}
                    className="rounded-xl bg-surface-container-lowest border border-outline-variant/50 p-3 flex items-center justify-between"
                  >
                    <div>
                      <div className="font-semibold text-white">
                        {bp.fullName} <span className="text-xs text-primary">({bp.label})</span>
                      </div>
                      <div className="text-body-sm text-on-surface-variant">
                        {bp.birthDate} at {bp.birthTime} • {bp.birthPlace}
                      </div>
                    </div>
                  </div>
                ))
              ) : (
                <p className="text-body-sm text-on-surface-variant">
                  Save birth coordinates once for instant Kundli and consultation access.
                </p>
              )}
            </Card>

            <Card>
              <h3 className="font-headline-md text-title text-white mb-4">Add New Birth Profile</h3>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  addProfileMutation.mutate();
                }}
                className="space-y-3"
              >
                <Input
                  label="Full Name"
                  value={newProfile.fullName}
                  onChange={(e) => setNewProfile((p) => ({ ...p, fullName: e.target.value }))}
                  required
                />
                <div className="grid grid-cols-2 gap-3">
                  <Input
                    label="Birth Date"
                    type="date"
                    value={newProfile.birthDate}
                    onChange={(e) => setNewProfile((p) => ({ ...p, birthDate: e.target.value }))}
                    required
                  />
                  <Input
                    label="Birth Time"
                    type="time"
                    value={newProfile.birthTime}
                    onChange={(e) => setNewProfile((p) => ({ ...p, birthTime: e.target.value }))}
                    required
                  />
                </div>
                <Input
                  label="Birth City"
                  value={newProfile.birthPlace}
                  onChange={(e) => setNewProfile((p) => ({ ...p, birthPlace: e.target.value }))}
                  required
                />
                <Button type="submit" size="sm" isLoading={addProfileMutation.isPending} disabled={!user}>
                  Save Birth Profile
                </Button>
              </form>
            </Card>
          </div>
        </section>
      </main>
    </div>
  );
}
