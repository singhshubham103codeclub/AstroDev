'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  Input,
  LoadingState,
  MaterialIcon,
  Modal,
  Pagination,
  Select,
  Tabs,
  useToast,
} from '@astrodev/ui';
import { formatInrFromPaise, formatIstDateTime } from '@astrodev/utils';
import { CityCoordinatePicker } from '@/components/astrology/CityCoordinatePicker';
import { DashboardShell } from '@/components/layout/DashboardSidebar';
import { API_BASE_URL, apiRequest } from '@/lib/api';
import { formatSlotTimeLocal, getIstDateString } from '@/lib/booking-time';
import {
  fetchBookingsPage,
  fetchWalletSummary,
  type BookingSummaryItem,
} from '@/services/sanctuary.service';
import { useAuthStore } from '@/store/auth.store';

interface BirthProfileItem {
  id: string;
  label: string;
  fullName: string;
  gender: string;
  birthDate: string;
  birthTime: string;
  birthPlace: string;
}

interface KundliReportItem {
  id: string;
  subjectName: string;
  createdAt: string;
}

interface NotificationItem {
  id: string;
  title: string;
  body: string;
  readAt: string | null;
  createdAt: string;
}

export default function CustomerDashboardPage() {
  const toast = useToast();
  const queryClient = useQueryClient();
  const { user, accessToken, setUser, updateWalletBalance, clearSession, setLanguage } =
    useAuthStore();

  const [bookingFilter, setBookingFilter] = useState<'ALL' | 'UPCOMING' | 'COMPLETED' | 'CANCELLED'>('ALL');
  const [bookingSearch, setBookingSearch] = useState('');
  const [bookingPage, setBookingPage] = useState(1);

  const [rescheduleTarget, setRescheduleTarget] = useState<BookingSummaryItem | null>(null);
  const [rescheduleDate, setRescheduleDate] = useState(() => getIstDateString());
  const [rescheduleSlot, setRescheduleSlot] = useState('');

  const [cancelTarget, setCancelTarget] = useState<BookingSummaryItem | null>(null);
  const [cancelReason, setCancelReason] = useState('Rescheduling to another convenient time');

  const [remedyBooking, setRemedyBooking] = useState<BookingSummaryItem | null>(null);
  const [deleteProfileId, setDeleteProfileId] = useState<string | null>(null);

  const [newProfile, setNewProfile] = useState({
    label: 'Family Member',
    fullName: '',
    gender: 'MALE' as 'MALE' | 'FEMALE' | 'OTHER',
    birthDate: '1994-08-14',
    birthTime: '16:25',
    birthPlace: 'Varanasi, Uttar Pradesh, India',
    latitude: 25.3176,
    longitude: 82.9739,
    timezoneOffsetMinutes: 330,
  });

  const [settingsForm, setSettingsForm] = useState({
    fullName: user?.fullName ?? '',
    preferredLanguage: (user?.preferredLanguage ?? 'en') as 'en' | 'hi',
  });

  useEffect(() => {
    if (user) {
      setSettingsForm({
        fullName: user.fullName,
        preferredLanguage: user.preferredLanguage,
      });
    }
  }, [user]);

  const bookingsQuery = useQuery({
    queryKey: ['my-bookings', bookingPage],
    queryFn: () => fetchBookingsPage(accessToken!, bookingPage, 15),
    enabled: Boolean(user && accessToken),
  });

  const walletQuery = useQuery({
    queryKey: ['dashboard-wallet'],
    queryFn: () => fetchWalletSummary(accessToken!),
    enabled: Boolean(user && accessToken),
  });

  useEffect(() => {
    if (walletQuery.data?.balancePaise !== undefined) {
      updateWalletBalance(walletQuery.data.balancePaise);
    }
  }, [walletQuery.data?.balancePaise, updateWalletBalance]);

  const profilesQuery = useQuery({
    queryKey: ['my-birth-profiles'],
    queryFn: () =>
      apiRequest<BirthProfileItem[]>('/users/me/birth-profiles', { token: accessToken }),
    enabled: Boolean(user && accessToken),
  });

  const kundlisQuery = useQuery({
    queryKey: ['my-kundli-reports'],
    queryFn: () =>
      apiRequest<KundliReportItem[]>('/users/me/kundli-reports', { token: accessToken }),
    enabled: Boolean(user && accessToken),
  });

  const notificationsQuery = useQuery({
    queryKey: ['my-notifications'],
    queryFn: () =>
      apiRequest<NotificationItem[]>('/users/me/notifications', { token: accessToken }),
    enabled: Boolean(user && accessToken),
  });

  const rescheduleSlotsQuery = useQuery({
    queryKey: ['reschedule-slots', rescheduleDate],
    queryFn: () =>
      apiRequest<{ slots: Array<{ slotStartIso: string; labelIst: string; available: boolean }> }>(
        `/astrologers/acharya-dev-sharma/slots?date=${rescheduleDate}`,
      ),
    enabled: Boolean(rescheduleTarget),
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
      toast.success('Family birth profile saved.');
    },
    onError: (err) => toast.error((err as Error).message),
  });

  const deleteProfileMutation = useMutation({
    mutationFn: (id: string) =>
      apiRequest(`/users/me/birth-profiles/${id}`, {
        method: 'DELETE',
        token: accessToken,
      }),
    onSuccess: () => {
      setDeleteProfileId(null);
      queryClient.invalidateQueries({ queryKey: ['my-birth-profiles'] });
      toast.info('Birth profile removed.');
    },
    onError: (err) => toast.error((err as Error).message),
  });

  const markNotificationRead = useMutation({
    mutationFn: (id: string) =>
      apiRequest(`/users/me/notifications/${id}/read`, {
        method: 'PATCH',
        token: accessToken,
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['my-notifications'] }),
  });

  const rescheduleMutation = useMutation({
    mutationFn: () =>
      apiRequest(`/bookings/${rescheduleTarget!.id}/reschedule`, {
        method: 'PATCH',
        token: accessToken,
        body: JSON.stringify({ newSlotStartIso: rescheduleSlot }),
      }),
    onSuccess: () => {
      setRescheduleTarget(null);
      setRescheduleSlot('');
      queryClient.invalidateQueries({ queryKey: ['my-bookings'] });
      toast.success('Consultation rescheduled cleanly.');
    },
    onError: (err) => {
      setRescheduleSlot('');
      queryClient.invalidateQueries({ queryKey: ['reschedule-slots', rescheduleDate] });
      toast.error((err as Error).message);
    },
  });

  const cancelMutation = useMutation({
    mutationFn: () =>
      apiRequest(`/bookings/${cancelTarget!.id}/cancel`, {
        method: 'PATCH',
        token: accessToken,
        body: JSON.stringify({ reason: cancelReason }),
      }),
    onSuccess: () => {
      setCancelTarget(null);
      queryClient.invalidateQueries({ queryKey: ['my-bookings'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard-wallet'] });
      toast.info('Booking cancelled and any held Dakshina released.');
    },
    onError: (err) => toast.error((err as Error).message),
  });

  const saveSettingsMutation = useMutation({
    mutationFn: () =>
      apiRequest<{ fullName: string; preferredLanguage: 'en' | 'hi' }>('/users/me', {
        method: 'PATCH',
        token: accessToken,
        body: JSON.stringify(settingsForm),
      }),
    onSuccess: (updated) => {
      if (user) {
        setUser({
          ...user,
          fullName: updated.fullName,
          preferredLanguage: updated.preferredLanguage,
        });
      }
      setLanguage(updated.preferredLanguage);
      toast.success('Account settings saved.');
    },
    onError: (err) => toast.error((err as Error).message),
  });

  const allBookings = useMemo(() => bookingsQuery.data?.items ?? [], [bookingsQuery.data?.items]);
  const filteredBookings = useMemo(() => {
    const q = bookingSearch.trim().toLowerCase();
    return allBookings.filter((b) => {
      const matchTab =
        bookingFilter === 'ALL' ||
        (bookingFilter === 'UPCOMING' &&
          (b.status === 'CONFIRMED' || b.status === 'IN_PROGRESS' || b.status === 'RESCHEDULED')) ||
        (bookingFilter === 'COMPLETED' && b.status === 'COMPLETED') ||
        (bookingFilter === 'CANCELLED' && (b.status === 'CANCELLED' || b.status === 'NO_SHOW'));
      const matchSearch =
        !q ||
        b.bookingCode.toLowerCase().includes(q) ||
        b.topic.toLowerCase().includes(q) ||
        b.service.name.toLowerCase().includes(q);
      return matchTab && matchSearch;
    });
  }, [allBookings, bookingFilter, bookingSearch]);

  const unreadCount = (notificationsQuery.data ?? []).filter((n) => !n.readAt).length;

  return (
    <DashboardShell mode="customer">
      <div className="space-y-8">
        {/* Header */}
        <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-outline-variant/50 pb-6">
          <div>
            <span className="text-label-sm uppercase tracking-widest text-primary">
              Vedic Sanctuary Portal • IST (GMT+5:30)
            </span>
            <h1 className="font-display text-headline-lg text-white mt-1">
              Consultation Sanctuary{' '}
              <span className="text-primary">
                Total: {bookingsQuery.data?.meta.total ?? allBookings.length}
              </span>
            </h1>
          </div>
          <div className="flex flex-wrap items-center gap-3">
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
                  toast.info('Signed out of Sanctuary.');
                }}
              >
                Logout
              </Button>
            ) : (
              <Link href="/login">
                <Button variant="outline" size="sm">
                  Sign In
                </Button>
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
            <Link href="/login?next=/dashboard">
              <Button>Sign In via OTP / Password</Button>
            </Link>
          </Card>
        ) : null}

        {/* Top Summary Cards + Today's Abhijit Muhurat */}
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
            <div className="text-label-sm text-outline uppercase">Available Dakshina</div>
            <div className="font-headline-md text-headline-lg text-primary mt-1">
              {formatInrFromPaise(
                walletQuery.data?.availablePaise ??
                  walletQuery.data?.balancePaise ??
                  user?.walletBalancePaise ??
                  0,
              )}
            </div>
            <Link href="/wallet" className="text-body-sm text-tertiary hover:underline mt-1 inline-block">
              Recharge or View Passbook →
            </Link>
          </Card>
          <Card>
            <div className="text-label-sm text-outline uppercase">Sanctuary Alerts & Muhurat</div>
            <div className="font-headline-md text-headline-lg text-white mt-1">
              {unreadCount} Unread
            </div>
            <p className="text-body-sm text-on-surface-variant mt-1">
              Abhijit Muhurat today: 11:46 AM – 12:32 PM IST
            </p>
          </Card>
        </div>

        {/* Sacred Session Archives */}
        <section id="archives" className="space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <h2 className="font-headline-md text-headline-md text-white">Sacred Session Archives</h2>
            <div className="w-full md:w-64">
              <Input
                placeholder="Search code, topic, service..."
                value={bookingSearch}
                onChange={(e) => setBookingSearch(e.target.value)}
              />
            </div>
          </div>

          <Tabs
            value={bookingFilter}
            onChange={setBookingFilter}
            items={[
              { key: 'ALL', label: 'All Sessions', count: allBookings.length },
              { key: 'UPCOMING', label: 'Upcoming & Live' },
              { key: 'COMPLETED', label: 'Completed' },
              { key: 'CANCELLED', label: 'Cancelled' },
            ]}
          />

          {bookingsQuery.isLoading ? (
            <LoadingState label="Loading your session archives..." />
          ) : filteredBookings.length > 0 ? (
            <div className="space-y-3">
              {filteredBookings.map((b) => {
                const canModify = b.status === 'CONFIRMED' || b.status === 'RESCHEDULED';
                const remedies = Array.isArray(b.session?.remediesJson)
                  ? (b.session?.remediesJson as string[])
                  : [];
                return (
                  <Card
                    key={b.id}
                    className="flex flex-col md:flex-row md:items-center justify-between gap-4"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge
                          tone={
                            b.status === 'COMPLETED'
                              ? 'emerald'
                              : b.status === 'CANCELLED'
                                ? 'error'
                                : 'gold'
                          }
                        >
                          {b.status}
                        </Badge>
                        <span className="text-label-sm text-outline">{b.bookingCode}</span>
                        {b.isFreeTrial ? <Badge tone="saffron">First Chat FREE</Badge> : null}
                      </div>
                      <h3 className="font-headline-md text-title text-white">
                        {b.service.name} — {b.topic}
                      </h3>
                      <p className="text-body-sm text-on-surface-variant">
                        {b.format} • {formatIstDateTime(b.scheduledStartAt)} • Est.{' '}
                        {formatInrFromPaise(b.estimatedPaise)}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {b.session && b.status !== 'CANCELLED' ? (
                        <Link
                          href={
                            b.format === 'CHAT'
                              ? `/consultation/${b.session.id}`
                              : `/consultation/${b.session.id}/call`
                          }
                        >
                          <Button size="sm" variant="secondary">
                            <MaterialIcon name="login" className="text-[18px]" />
                            {b.status === 'COMPLETED' ? 'View Room' : 'Enter Room'}
                          </Button>
                        </Link>
                      ) : null}
                      {b.status === 'COMPLETED' && (remedies.length > 0 || b.session?.summaryNote) ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => setRemedyBooking(b)}
                        >
                          Remedies
                        </Button>
                      ) : null}
                      {canModify ? (
                        <>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => setRescheduleTarget(b)}
                          >
                            Reschedule
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={() => setCancelTarget(b)}
                          >
                            Cancel
                          </Button>
                        </>
                      ) : null}
                    </div>
                  </Card>
                );
              })}

              {bookingsQuery.data?.meta ? (
                <Pagination
                  page={bookingsQuery.data.meta.page}
                  totalPages={bookingsQuery.data.meta.totalPages}
                  total={bookingsQuery.data.meta.total}
                  onPageChange={setBookingPage}
                />
              ) : null}
            </div>
          ) : (
            <EmptyState
              title="No consultations match this view"
              description="Book your first 1-on-1 chat, audio, or video session with Acharya Dev Sharma."
              action={
                <Link href="/book">
                  <Button size="sm">Book Consultation</Button>
                </Link>
              }
            />
          )}
        </section>

        {/* Saved Kundli Reports & Notifications */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Card className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-headline-md text-title text-white">Saved Kundli Reports</h2>
              <Link href="/free-kundli" className="text-xs text-primary hover:underline">
                + Generate New
              </Link>
            </div>
            {kundlisQuery.data && kundlisQuery.data.length > 0 ? (
              <div className="space-y-2.5">
                {kundlisQuery.data.map((rep) => (
                  <div
                    key={rep.id}
                    className="rounded-xl bg-surface-container-lowest border border-outline-variant/50 p-3 flex items-center justify-between gap-3"
                  >
                    <div>
                      <div className="font-semibold text-white">{rep.subjectName}</div>
                      <div className="text-xs text-on-surface-variant">
                        {formatIstDateTime(rep.createdAt)}
                      </div>
                    </div>
                    <a
                      href={`${API_BASE_URL}/astrology/kundli/${rep.id}/pdf`}
                      className="text-xs font-semibold text-primary hover:underline"
                    >
                      Download PDF ↓
                    </a>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-body-sm text-on-surface-variant">
                Saved Kundli dossiers appear here for quick PDF download.
              </p>
            )}
          </Card>

          <Card className="space-y-4">
            <h2 className="font-headline-md text-title text-white">Sanctuary Notifications</h2>
            {notificationsQuery.data && notificationsQuery.data.length > 0 ? (
              <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
                {notificationsQuery.data.map((n) => (
                  <div
                    key={n.id}
                    className={`rounded-xl border p-3 flex items-start justify-between gap-3 ${
                      n.readAt
                        ? 'bg-surface-container-lowest/60 border-outline-variant/30'
                        : 'bg-surface-container-lowest border-primary/40'
                    }`}
                  >
                    <div>
                      <div className="font-semibold text-sm text-white">{n.title}</div>
                      <p className="text-xs text-on-surface-variant mt-0.5">{n.body}</p>
                    </div>
                    {!n.readAt ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => markNotificationRead.mutate(n.id)}
                      >
                        Mark Read
                      </Button>
                    ) : null}
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-body-sm text-on-surface-variant">All cosmic alerts are up to date.</p>
            )}
          </Card>
        </div>

        {/* Birth Profiles & Account Settings */}
        <section id="birth-profiles" className="space-y-4">
          <h2 className="font-headline-md text-headline-md text-white">
            Family Birth Profiles & Account Settings
          </h2>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Card className="space-y-3">
              <h3 className="font-headline-md text-title text-white">Saved Family Profiles</h3>
              {profilesQuery.data && profilesQuery.data.length > 0 ? (
                profilesQuery.data.map((bp) => (
                  <div
                    key={bp.id}
                    className="rounded-xl bg-surface-container-lowest border border-outline-variant/50 p-3 flex items-center justify-between gap-3"
                  >
                    <div>
                      <div className="font-semibold text-white">
                        {bp.fullName} <span className="text-xs text-primary">({bp.label})</span>
                      </div>
                      <div className="text-body-sm text-on-surface-variant">
                        {bp.birthDate} at {bp.birthTime} • {bp.birthPlace}
                      </div>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => setDeleteProfileId(bp.id)}
                      aria-label={`Delete ${bp.fullName}`}
                    >
                      <MaterialIcon name="delete_outline" className="text-[18px] text-error" />
                    </Button>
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
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Input
                    label="Full Name"
                    value={newProfile.fullName}
                    onChange={(e) => setNewProfile((p) => ({ ...p, fullName: e.target.value }))}
                    required
                  />
                  <Select
                    label="Gender"
                    value={newProfile.gender}
                    onChange={(e) =>
                      setNewProfile((p) => ({
                        ...p,
                        gender: e.target.value as 'MALE' | 'FEMALE' | 'OTHER',
                      }))
                    }
                  >
                    <option value="MALE">Male</option>
                    <option value="FEMALE">Female</option>
                    <option value="OTHER">Other</option>
                  </Select>
                </div>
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
                <CityCoordinatePicker
                  label="Birth City"
                  city={newProfile.birthPlace}
                  latitude={newProfile.latitude}
                  longitude={newProfile.longitude}
                  timezoneOffsetMinutes={newProfile.timezoneOffsetMinutes}
                  onChange={(coords) => setNewProfile((p) => ({ ...p, ...coords }))}
                />
                <Button type="submit" size="sm" isLoading={addProfileMutation.isPending} disabled={!user}>
                  Save Birth Profile
                </Button>
              </form>
            </Card>
          </div>
        </section>

        {/* Account Settings */}
        <section id="settings">
          <Card className="space-y-4">
            <h2 className="font-headline-md text-title text-white">Account Preferences</h2>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                saveSettingsMutation.mutate();
              }}
              className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end"
            >
              <Input
                label="Display Name"
                value={settingsForm.fullName}
                onChange={(e) => setSettingsForm((s) => ({ ...s, fullName: e.target.value }))}
                required
              />
              <Select
                label="Preferred Language"
                value={settingsForm.preferredLanguage}
                onChange={(e) =>
                  setSettingsForm((s) => ({ ...s, preferredLanguage: e.target.value as 'en' | 'hi' }))
                }
              >
                <option value="en">English (IN)</option>
                <option value="hi">हिन्दी (Hindi)</option>
              </Select>
              <Button
                type="submit"
                size="sm"
                isLoading={saveSettingsMutation.isPending}
                disabled={!user}
              >
                Save Sacred Changes
              </Button>
            </form>
          </Card>
        </section>
      </div>

      {/* Reschedule Modal */}
      <Modal
        open={Boolean(rescheduleTarget)}
        onClose={() => setRescheduleTarget(null)}
        title={`Reschedule ${rescheduleTarget?.bookingCode ?? ''}`}
      >
        <div className="space-y-4">
          <Input
            label="Choose New Date"
            type="date"
            value={rescheduleDate}
            onChange={(e) => {
              setRescheduleDate(e.target.value);
              setRescheduleSlot('');
            }}
          />
          {rescheduleSlotsQuery.isLoading ? (
            <LoadingState label="Loading open IST slots..." />
          ) : (
            <div className="grid grid-cols-3 gap-2 max-h-48 overflow-y-auto">
              {(rescheduleSlotsQuery.data?.slots ?? []).map((s) => (
                <button
                  key={s.slotStartIso}
                  type="button"
                  disabled={!s.available}
                  title={`${s.labelIst} IST`}
                  onClick={() => {
                    if (!s.available) return;
                    setRescheduleSlot(s.slotStartIso);
                  }}
                  className={`py-2 px-2 rounded-lg text-xs border ${
                    rescheduleSlot === s.slotStartIso
                      ? 'bg-primary text-on-primary border-primary font-bold'
                      : s.available
                        ? 'bg-surface-container-low border-outline-variant text-on-surface'
                        : 'opacity-40 line-through cursor-not-allowed'
                  }`}
                >
                  {formatSlotTimeLocal(s.slotStartIso)}
                </button>
              ))}
            </div>
          )}
          <div className="flex justify-end gap-3 pt-2">
            <Button variant="outline" size="sm" onClick={() => setRescheduleTarget(null)}>
              Close
            </Button>
            <Button
              size="sm"
              disabled={!rescheduleSlot}
              isLoading={rescheduleMutation.isPending}
              onClick={() => rescheduleMutation.mutate()}
            >
              Confirm New Slot
            </Button>
          </div>
        </div>
      </Modal>

      {/* Cancel Confirmation Dialog */}
      <ConfirmDialog
        open={Boolean(cancelTarget)}
        onClose={() => setCancelTarget(null)}
        onConfirm={() => cancelMutation.mutate()}
        title="Cancel Consultation Booking?"
        description={`Any wallet hold for ${cancelTarget?.bookingCode ?? 'this booking'} will be released immediately back to your available balance.`}
        confirmLabel="Cancel & Release Hold"
        danger
        isLoading={cancelMutation.isPending}
      >
        <Input
          label="Cancellation Reason"
          value={cancelReason}
          onChange={(e) => setCancelReason(e.target.value)}
          required
        />
      </ConfirmDialog>

      {/* Delete Birth Profile Confirmation */}
      <ConfirmDialog
        open={Boolean(deleteProfileId)}
        onClose={() => setDeleteProfileId(null)}
        onConfirm={() => {
          if (deleteProfileId) deleteProfileMutation.mutate(deleteProfileId);
        }}
        title="Remove Saved Birth Profile?"
        description="Existing archived Kundli reports remain untouched; this removes the quick-fill profile from your list."
        confirmLabel="Remove Profile"
        danger
        isLoading={deleteProfileMutation.isPending}
      />

      {/* Remedies Summary Modal */}
      <Modal
        open={Boolean(remedyBooking)}
        onClose={() => setRemedyBooking(null)}
        title="Session Remedies & Notes"
      >
        {remedyBooking ? (
          <div className="space-y-3 text-body-sm">
            {remedyBooking.session?.summaryNote ? (
              <p className="text-on-surface">{remedyBooking.session.summaryNote}</p>
            ) : null}
            {Array.isArray(remedyBooking.session?.remediesJson) ? (
              <ul className="space-y-2">
                {(remedyBooking.session.remediesJson as string[]).map((rem, i) => (
                  <li
                    key={i}
                    className="rounded-lg bg-surface-container-low border border-outline-variant p-3 text-primary"
                  >
                    • {rem}
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : null}
      </Modal>
    </DashboardShell>
  );
}
