'use client';

import React, { useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  MaterialIcon,
  MiniBarChart,
  Modal,
  Pagination,
  ProgressBar,
  SkeletonCard,
  StatCard,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
  Tabs,
  Textarea,
  useToast,
} from '@astrodev/ui';
import { UserRole, type KundliCalculationResult } from '@astrodev/types';
import { formatInrFromPaise, formatIstDateTime } from '@astrodev/utils';
import { DashboardShell } from '@/components/layout/DashboardSidebar';
import { NorthIndianChart } from '@/components/astrology/NorthIndianChart';
import { useAuthStore } from '@/store/auth.store';
import { calculateKundliReport } from '@/services/astrology.service';
import { panelApi, type PanelOverview } from '@/services/panel.service';
import type {
  AstrologerBookingItem as AstrologerBookingRow,
  AstrologerAvailabilityRule as AvailabilitySlot,
  AstrologerProfileUpdateRequest,
  AstrologerPayoutRequest,
} from '@astrodev/types';

const DAY_LABELS: Record<number, string> = {
  1: 'Monday',
  2: 'Tuesday',
  3: 'Wednesday',
  4: 'Thursday',
  5: 'Friday',
  6: 'Saturday',
  0: 'Sunday',
};

const DISPLAY_DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];

const REMEDY_PRESETS = [
  'Chant Gayatri Mantra 108 times every morning facing East',
  'Offer water to Surya Dev in a copper vessel at sunrise',
  'Donate yellow gram dal (Chana Dal) at a temple on Thursdays',
  'Recite Hanuman Chalisa on Tuesdays and Saturdays',
  'Keep fast or light Sattvic meals on Ekadashi',
];

function extractRemediesList(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw.map((item) => String(item)).filter(Boolean);
  }
  return [];
}

function statusBadgeTone(status: string): 'gold' | 'emerald' | 'saffron' | 'error' | 'neutral' {
  switch (status) {
    case 'IN_PROGRESS':
    case 'ACTIVE':
    case 'COMPLETED':
      return 'emerald';
    case 'CONFIRMED':
    case 'WAITING':
      return 'gold';
    case 'PENDING_PAYMENT':
    case 'RESCHEDULED':
      return 'saffron';
    case 'CANCELLED':
    case 'NO_SHOW':
      return 'error';
    default:
      return 'neutral';
  }
}

export default function AstrologerPanelPage() {
  const { accessToken: token, user, hydrated } = useAuthStore();

  const enabled = !!token && (user?.role === UserRole.ASTROLOGER || user?.role === UserRole.ADMIN);
  const query = useQuery({
    queryKey: ['panel', user?.id, 'overview'],
    queryFn: () => panelApi(token!).overview(),
    enabled: hydrated && enabled,
    retry: false,
  });
  return (
    <DashboardShell mode="astrologer">
      {!hydrated ? (
        <SkeletonCard />
      ) : !enabled || !user || !token ? (
        <Card>
          Sign in with an astrologer or administrator account.{' '}
          <Link href="/login?next=/astrologer-panel">Sign in</Link>
        </Card>
      ) : query.isError ? (
        <Card>
          <p role="alert">{query.error.message}</p>
          <Button onClick={() => query.refetch()}>Retry</Button>
        </Card>
      ) : !query.data ? (
        <SkeletonCard />
      ) : (
        <Workspace key={user.id} token={token} account={user.id} overview={query.data} />
      )}
    </DashboardShell>
  );
}

function Workspace({
  token,
  account,
  overview,
}: {
  token: string;
  account: string;
  overview: PanelOverview;
}) {
  const {
    canManage,
    astrologer: effectiveAstrologer,
    availability: effectiveAvailability,
    liveOrUpcomingCount,
  } = overview;
  const api = panelApi(token);
  const toast = useToast();
  const showToast = (msg: string, tone: 'success' | 'error' | 'info' = 'info') =>
    toast.push(tone, msg);
  const queryClient = useQueryClient();
  // Queue filter & pagination state
  const [queueTab, setQueueTab] = useState('ALL');
  const [formatFilter, setFormatFilter] = useState<'ALL' | 'CHAT' | 'AUDIO' | 'VIDEO'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [queuePage, setQueuePage] = useState(1);

  // Modals
  const [kundliModalBooking, setKundliModalBooking] = useState<AstrologerBookingRow | null>(null);
  const [kundliResult, setKundliResult] = useState<KundliCalculationResult | null>(null);
  const [kundliLoading, setKundliLoading] = useState(false);

  const [remedyBooking, setRemedyBooking] = useState<AstrologerBookingRow | null>(null);
  const [remedyLines, setRemedyLines] = useState<string[]>(['']);
  const [summaryNote, setSummaryNote] = useState('');

  const [editingDay, setEditingDay] = useState<AvailabilitySlot | null>(null);
  const [shiftStart, setShiftStart] = useState('09:00');
  const [shiftEnd, setShiftEnd] = useState('21:00');
  const [shiftMinutes, setShiftMinutes] = useState(30);
  const [shiftActive, setShiftActive] = useState(true);

  const [payoutModalOpen, setPayoutModalOpen] = useState(false);

  const [payoutAmountInr, setPayoutAmountInr] = useState('');
  const [payoutBankLabel, setPayoutBankLabel] = useState('');
  const [historyPage, setHistoryPage] = useState(1);
  const pendingRequest = useRef<AstrologerPayoutRequest | null>(null);
  const queueQuery = useQuery({
    queryKey: ['panel', account, 'queue', queuePage, queueTab, formatFilter, searchQuery],
    queryFn: () => api.bookings(queuePage, queueTab, formatFilter, searchQuery),
    retry: false,
  });
  const payouts = useQuery({
    queryKey: ['panel', account, 'payouts', historyPage],
    queryFn: () => api.payouts(historyPage),
    enabled: canManage,
    retry: false,
  });
  const notificationsQuery = useQuery({
    queryKey: ['panel', account, 'notifications'],
    queryFn: api.notifications,
  });
  const summary = payouts.data?.summary;
  const payoutRequests = payouts.data?.items ?? [];

  const weeklyEarningsBars =
    summary?.dailyRevenue.map(({ date, amountPaise }) => ({
      label: date.slice(5),
      value: amountPaise,
      formattedValue: formatInrFromPaise(amountPaise),
    })) ?? [];
  const pagedBookings = useMemo(() => queueQuery.data?.items ?? [], [queueQuery.data]);
  const [profileForm, setProfileForm] = useState(() => ({
    displayName: effectiveAstrologer.displayName,
    title: effectiveAstrologer.title,
    lineage: effectiveAstrologer.lineage,
    bio: effectiveAstrologer.bio,
    experienceYears: String(effectiveAstrologer.experienceYears),
    languagesText: effectiveAstrologer.languages.join(', '),
    specializationsText: effectiveAstrologer.specializations.join(', '),
    chatInr: String(effectiveAstrologer.chatRatePaisePerMin / 100),
    audioInr: String(effectiveAstrologer.audioRatePaisePerMin / 100),
    videoInr: String(effectiveAstrologer.videoRatePaisePerMin / 100),
  }));
  const refresh = () =>
    Promise.all(
      [
        ['panel', account],
        ['primary-astrologer'],
        ['astrologer-slots'],
        ['catalog-services'],
        ['bookings'],
        ['consultation'],
      ].map((queryKey) => queryClient.invalidateQueries({ queryKey })),
    );
  const onError = (error: Error) => showToast(error.message, 'error');
  const toggleOnlineMutation = useMutation({ mutationFn: api.online, onSuccess: refresh, onError });
  const availabilityMutation = useMutation({
    mutationFn: api.availability,
    onSuccess: () => {
      setEditingDay(null);
      return refresh();
    },
    onError,
  });
  const remediesMutation = useMutation({
    mutationFn: api.remedies,
    onSuccess: () => {
      setRemedyBooking(null);
      showToast('Remedies saved.', 'success');
      return refresh();
    },
    onError,
  });
  const saveProfile = useMutation({
    mutationFn: api.profile,
    onSuccess: () => {
      showToast('Profile and rates saved.', 'success');
      return refresh();
    },
    onError,
  });
  const transition = useMutation({ mutationFn: api.transition, onSettled: refresh, onError });
  const withdraw = useMutation({
    mutationFn: api.withdraw,
    onSuccess: () => {
      pendingRequest.current = null;
      setPayoutModalOpen(false);
      setHistoryPage(1);
      setPayoutAmountInr('');
      setPayoutBankLabel('');
      showToast('Payout requested for manual processing.', 'success');
      return refresh();
    },
  });
  function handleRequestPayout(e: React.FormEvent) {
    e.preventDefault();
    if (withdraw.isPending) return;
    const amountPaise = Math.round(Number(payoutAmountInr) * 100),
      bankLabel = payoutBankLabel.trim();
    if (
      pendingRequest.current?.amountPaise !== amountPaise ||
      pendingRequest.current.bankLabel !== bankLabel
    ) {
      pendingRequest.current = { amountPaise, bankLabel, idempotencyKey: crypto.randomUUID() };
    }
    withdraw.mutate(pendingRequest.current);
  }
  const uniqueCustomers = useMemo(() => {
    const map = new Map<
      string,
      {
        id: string;
        fullName: string;

        sessions: number;
        lastDate: string;
        latestBooking: AstrologerBookingRow;
      }
    >();
    for (const b of pagedBookings) {
      const existing = map.get(b.user.id);
      if (!existing) {
        map.set(b.user.id, {
          id: b.user.id,
          fullName: b.user.fullName,

          sessions: 1,
          lastDate: b.scheduledStartAt,
          latestBooking: b,
        });
      } else {
        existing.sessions += 1;
        if (b.scheduledStartAt > existing.lastDate) {
          existing.lastDate = b.scheduledStartAt;
          existing.latestBooking = b;
        }
      }
    }
    return Array.from(map.values());
  }, [pagedBookings]);

  // Handlers
  async function handleOpenKundli(booking: AstrologerBookingRow) {
    const bp = booking.birthProfile;
    if (!bp) return;
    setKundliModalBooking(booking);
    setKundliResult(null);
    setKundliLoading(true);
    try {
      const res = await calculateKundliReport({
        label: bp.fullName,
        fullName: bp.fullName,
        gender: bp.gender as 'MALE' | 'FEMALE' | 'OTHER',
        birthDate: bp.birthDate.slice(0, 10),
        birthTime: bp.birthTime,
        birthPlace: bp.birthPlace,
        latitude: bp.latitude,
        longitude: bp.longitude,
        timezoneOffsetMinutes: bp.timezoneOffsetMinutes,
      });
      setKundliResult(res.calculation);
    } finally {
      setKundliLoading(false);
    }
  }

  function handleOpenRemedyModal(booking: AstrologerBookingRow) {
    setRemedyBooking(booking);
    const existing = extractRemediesList(booking.session?.remediesJson);
    setRemedyLines(existing.length > 0 ? existing : ['']);
    setSummaryNote(booking.session?.summaryNote ?? '');
  }

  function handleOpenEditDay(dayOfWeek: number) {
    const existing = effectiveAvailability.find((a) => a.dayOfWeek === dayOfWeek) ?? {
      id: `avail-${dayOfWeek}`,
      astrologerId: effectiveAstrologer.id,
      dayOfWeek,
      startTimeIst: '09:00',
      endTimeIst: '21:00',
      slotMinutes: 30,
      isActive: false,
    };
    setEditingDay(existing);
    setShiftStart(existing.startTimeIst);
    setShiftEnd(existing.endTimeIst);
    setShiftMinutes(existing.slotMinutes);
    setShiftActive(existing.isActive);
  }

  function handleSaveAvailability(e: React.FormEvent) {
    e.preventDefault();
    if (!editingDay) return;
    if (shiftStart >= shiftEnd) {
      showToast('End time (IST) must be after Start time (IST).', 'error');
      return;
    }
    availabilityMutation.mutate({
      dayOfWeek: editingDay.dayOfWeek,
      startTimeIst: shiftStart,
      endTimeIst: shiftEnd,
      slotMinutes: shiftMinutes,
      isActive: shiftActive,
    });
  }

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    const exp = Number(profileForm.experienceYears);
    const chatRate = Math.round(Number(profileForm.chatInr) * 100);
    const audioRate = Math.round(Number(profileForm.audioInr) * 100);
    const videoRate = Math.round(Number(profileForm.videoInr) * 100);
    if (!profileForm.displayName.trim() || chatRate <= 0 || audioRate <= 0 || videoRate <= 0) {
      showToast('Enter valid display name and positive per-minute rates.', 'error');
      return;
    }
    const patch: AstrologerProfileUpdateRequest = {
      displayName: profileForm.displayName.trim(),
      title: profileForm.title.trim(),
      lineage: profileForm.lineage.trim(),
      bio: profileForm.bio.trim(),
      experienceYears: exp,
      languages: profileForm.languagesText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      specializations: profileForm.specializationsText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      chatRatePaisePerMin: chatRate,
      audioRatePaisePerMin: audioRate,
      videoRatePaisePerMin: videoRate,
    };
    saveProfile.mutate(patch);
  }
  return (
    <>
      <div className="space-y-8">
        {/* Top Bar & Availability Switch */}
        <section className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={effectiveAstrologer.isOnline ? 'emerald' : 'neutral'}>
                {effectiveAstrologer.isOnline ? 'Online for Consultations' : 'Currently Offline'}
              </Badge>
              <Badge tone="gold">
                {effectiveAstrologer.ratingAvg > 0
                  ? `${effectiveAstrologer.ratingAvg.toFixed(1)} ★`
                  : 'Unrated'}{' '}
                ({effectiveAstrologer.totalConsultations.toLocaleString('en-IN')} consultations)
              </Badge>
              {!canManage && <Badge tone="saffron">Read only</Badge>}
            </div>
            <h1 className="font-display text-display-md text-on-surface">
              {effectiveAstrologer.displayName} — Jyotish Console
            </h1>
            <p className="text-body-md text-on-surface-variant">{effectiveAstrologer.title}</p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Button
              type="button"
              variant={effectiveAstrologer.isOnline ? 'outline' : 'primary'}
              disabled={!canManage || toggleOnlineMutation.isPending}
              onClick={() => toggleOnlineMutation.mutate(!effectiveAstrologer.isOnline)}
            >
              <MaterialIcon
                name={effectiveAstrologer.isOnline ? 'toggle_on' : 'toggle_off'}
                className="text-[20px]"
              />
              {effectiveAstrologer.isOnline ? 'Go Offline' : 'Go Online Now'}
            </Button>
            <a href="#availability">
              <Button type="button" variant="secondary">
                <MaterialIcon name="schedule" className="text-[18px]" />
                Manage IST Shifts
              </Button>
            </a>
          </div>
        </section>
        <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <StatCard
            label="Net earnings"
            value={summary ? formatInrFromPaise(summary.netEarningsPaise) : '—'}
            icon="payments"
            tone="gold"
          />
          <StatCard
            label="Completed Sessions"
            value={overview.completedSessions}
            icon="check_circle"
            tone="emerald"
          />
          <StatCard
            label="Available for payout"
            value={summary ? formatInrFromPaise(summary.availableForPayoutPaise) : '—'}
            icon="account_balance"
            tone="saffron"
          />
          <StatCard label="Active Queue" value={liveOrUpcomingCount} icon="forum" tone="neutral" />
        </section>

        {/* Consultations Queue & History */}
        <section id="consultations" className="space-y-4 scroll-mt-24">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-headline-lg font-bold text-on-surface">
                Consultations Queue & History
              </h2>
              <p className="text-body-sm text-on-surface-variant">
                Inspect birth charts before entering rooms, launch live audio/video/chat, or
                prescribe post-session Vedic remedies.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {(['ALL', 'CHAT', 'AUDIO', 'VIDEO'] as const).map((fmt) => (
                <button
                  key={fmt}
                  type="button"
                  onClick={() => {
                    setFormatFilter(fmt);
                    setQueuePage(1);
                  }}
                  className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                    formatFilter === fmt
                      ? 'bg-primary text-on-primary border-primary'
                      : 'bg-surface-container border-outline-variant text-on-surface-variant hover:text-on-surface'
                  }`}
                >
                  {fmt === 'ALL' ? 'All Formats' : fmt}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <Tabs
              value={queueTab}
              onChange={(val) => {
                setQueueTab(val);
                setQueuePage(1);
              }}
              items={[
                {
                  key: 'ALL',
                  label: 'All Bookings',
                  count: queueTab === 'ALL' ? queueQuery.data?.meta.total : undefined,
                },
                { key: 'UPCOMING_LIVE', label: 'Live & Upcoming', count: liveOrUpcomingCount },
                {
                  key: 'COMPLETED',
                  label: 'Completed',
                  count: overview.completedSessions,
                },
                { key: 'CANCELLED', label: 'Cancelled & no-show' },
              ]}
            />
            <div className="relative w-full sm:w-72">
              <MaterialIcon
                name="search"
                className="text-[18px] text-outline absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              />
              <Input
                maxLength={100}
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setQueuePage(1);
                }}
                placeholder="Search seeker or booking code"
                className="pl-10"
              />
            </div>
          </div>

          {queueQuery.isError ? (
            <p role="alert">
              {queueQuery.error.message}{' '}
              <Button onClick={() => queueQuery.refetch()}>Retry queue</Button>
            </p>
          ) : queueQuery.isLoading ? (
            <SkeletonCard />
          ) : pagedBookings.length === 0 ? (
            <EmptyState
              icon="event_busy"
              title="No consultations match these filters"
              description="Clear the search query or format filter to see all bookings in your queue."
              action={
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setQueueTab('ALL');
                    setFormatFilter('ALL');
                    setSearchQuery('');
                    setQueuePage(1);
                  }}
                >
                  Reset Filters
                </Button>
              }
            />
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {pagedBookings.map((booking) => {
                  const remedies = extractRemediesList(booking.session?.remediesJson);
                  const canonicalSessionId = booking.session?.id ?? null;
                  const joinHref = canonicalSessionId
                    ? booking.format === 'CHAT'
                      ? `/consultation/${canonicalSessionId}`
                      : `/consultation/${canonicalSessionId}/call?mode=${booking.format}`
                    : null;
                  return (
                    <Card key={booking.id} className="space-y-4 flex flex-col justify-between">
                      <div className="space-y-3">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono text-xs font-semibold text-primary">
                                {booking.bookingCode}
                              </span>
                              <Badge tone="neutral">{booking.format}</Badge>
                              <Badge tone={statusBadgeTone(booking.status)}>{booking.status}</Badge>
                            </div>
                            <h3 className="font-display text-title font-bold text-on-surface mt-1">
                              {booking.user.fullName}
                            </h3>
                          </div>
                          <div className="text-right">
                            <div className="font-display text-title font-bold text-primary">
                              {formatInrFromPaise(
                                booking.session?.totalChargedPaise ?? booking.estimatedPaise,
                              )}
                            </div>
                            <div className="text-[11px] text-on-surface-variant">
                              {formatIstDateTime(booking.scheduledStartAt)}
                            </div>
                          </div>
                        </div>

                        <div className="rounded-xl bg-surface-container-low border border-outline-variant/40 p-3 space-y-1.5">
                          <div className="text-xs font-semibold uppercase tracking-wider text-on-surface-variant">
                            {booking.service.name}
                          </div>
                          <p className="text-body-sm text-on-surface">{booking.topic}</p>
                          {booking.birthProfile ? (
                            <p className="text-xs text-primary/90 flex items-center gap-1.5 pt-1">
                              <MaterialIcon name="auto_awesome" className="text-[14px]" />
                              Birth Chart: {booking.birthProfile.birthDate.slice(0, 10)} •{' '}
                              {booking.birthProfile.birthTime} • {booking.birthProfile.birthPlace}
                            </p>
                          ) : (
                            <p className="text-xs text-on-surface-variant pt-1">
                              No saved birth profile attached
                            </p>
                          )}
                        </div>

                        {remedies.length > 0 || booking.session?.summaryNote ? (
                          <div className="rounded-xl bg-tertiary/5 border border-tertiary/30 p-3 space-y-1">
                            <div className="text-xs font-semibold text-tertiary">
                              Prescribed Remedies ({remedies.length})
                            </div>
                            {booking.session?.summaryNote ? (
                              <p className="text-xs text-on-surface-variant">
                                {booking.session.summaryNote}
                              </p>
                            ) : null}
                          </div>
                        ) : null}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-outline-variant/40">
                        <div className="flex flex-wrap gap-2">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={!booking.birthProfile}
                            onClick={() => handleOpenKundli(booking)}
                          >
                            <MaterialIcon name="explore" className="text-[16px]" />
                            Birth Chart
                          </Button>
                          {canManage && booking.session?.id ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="secondary"
                              onClick={() => handleOpenRemedyModal(booking)}
                            >
                              <MaterialIcon name="spa" className="text-[16px]" />
                              Remedies
                            </Button>
                          ) : null}
                          {canManage &&
                            booking.session &&
                            (booking.status === 'IN_PROGRESS' ? (
                              <Button
                                size="sm"
                                disabled={transition.isPending}
                                onClick={() =>
                                  transition.mutate({ id: booking.id, status: 'COMPLETED' })
                                }
                              >
                                Complete session
                              </Button>
                            ) : (
                              ['CONFIRMED', 'RESCHEDULED'].includes(booking.status) && (
                                <>
                                  <Button
                                    size="sm"
                                    disabled={transition.isPending}
                                    onClick={() =>
                                      transition.mutate({ id: booking.id, status: 'IN_PROGRESS' })
                                    }
                                  >
                                    Start session
                                  </Button>
                                  {Date.parse(booking.scheduledEndAt) <= Date.now() && (
                                    <Button
                                      variant="outline"
                                      size="sm"
                                      disabled={transition.isPending}
                                      onClick={() =>
                                        transition.mutate({ id: booking.id, status: 'NO_SHOW' })
                                      }
                                    >
                                      Mark no-show
                                    </Button>
                                  )}
                                </>
                              )
                            ))}
                        </div>
                        {canManage &&
                        ['CONFIRMED', 'IN_PROGRESS', 'RESCHEDULED'].includes(booking.status) ? (
                          joinHref ? (
                            <Link href={joinHref}>
                              <Button type="button" size="sm">
                                <MaterialIcon
                                  name={
                                    booking.format === 'VIDEO'
                                      ? 'videocam'
                                      : booking.format === 'AUDIO'
                                        ? 'call'
                                        : 'chat'
                                  }
                                  className="text-[16px]"
                                />
                                {booking.session?.status === 'PAUSED'
                                  ? 'Resume Room'
                                  : booking.session?.status === 'ACTIVE'
                                    ? 'Rejoin Live'
                                    : 'Join Room'}
                              </Button>
                            </Link>
                          ) : (
                            <Button type="button" size="sm" variant="outline" disabled>
                              Session Unavailable
                            </Button>
                          )
                        ) : null}
                      </div>
                    </Card>
                  );
                })}
              </div>

              <Pagination
                page={queuePage}
                totalPages={queueQuery.data!.meta.totalPages}
                total={queueQuery.data!.meta.total}
                onPageChange={setQueuePage}
              />
            </div>
          )}
        </section>

        {/* Weekly IST Availability Schedule */}
        <section id="availability" className="space-y-4 scroll-mt-24">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-headline-lg font-bold text-on-surface">
                Weekly Availability Schedule (IST)
              </h2>
              <p className="text-body-sm text-on-surface-variant">
                Configure consultation shifts in Indian Standard Time (`Asia/Kolkata`). Updates
                reflect directly in seeker booking slots.
              </p>
            </div>
          </div>

          <Table>
            <TableHead>
              <TableRow>
                <TableHeaderCell>Day</TableHeaderCell>
                <TableHeaderCell>Shift Hours (IST)</TableHeaderCell>
                <TableHeaderCell>Slot Duration</TableHeaderCell>
                <TableHeaderCell>Status</TableHeaderCell>
                <TableHeaderCell className="text-right">Action</TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {DISPLAY_DAY_ORDER.map((dayOfWeek) => {
                const slot = effectiveAvailability.find((a) => a.dayOfWeek === dayOfWeek);
                return (
                  <TableRow key={dayOfWeek}>
                    <TableCell className="font-semibold">{DAY_LABELS[dayOfWeek]}</TableCell>
                    <TableCell>
                      {slot ? `${slot.startTimeIst} – ${slot.endTimeIst} IST` : 'Not configured'}
                    </TableCell>
                    <TableCell>{slot ? `${slot.slotMinutes} mins` : '—'}</TableCell>
                    <TableCell>
                      <Badge tone={slot?.isActive ? 'emerald' : 'neutral'}>
                        {slot?.isActive ? 'Active' : 'Paused'}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={!canManage}
                        onClick={() => handleOpenEditDay(dayOfWeek)}
                      >
                        <MaterialIcon name="edit_calendar" className="text-[16px]" />
                        Configure
                      </Button>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </section>

        {/* Profile & Rates Management */}
        <section id="profile" className="space-y-4 scroll-mt-24">
          <div>
            <h2 className="font-display text-headline-lg font-bold text-on-surface">
              Profile, Lineage & Per-Minute Consultation Rates
            </h2>
            <p className="text-body-sm text-on-surface-variant">
              Maintain your public bio, languages, specializations, and Chat / Audio / Video
              consultation tariffs.
            </p>
          </div>

          <Card>
            <fieldset disabled={!canManage || saveProfile.isPending}>
              <form onSubmit={handleSaveProfile} className="space-y-5">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <Input
                    id="display-name"
                    label="Display Name"
                    value={profileForm.displayName}
                    onChange={(e) => setProfileForm((p) => ({ ...p, displayName: e.target.value }))}
                    required
                  />
                  <Input
                    label="Traditional Title"
                    value={profileForm.title}
                    onChange={(e) => setProfileForm((p) => ({ ...p, title: e.target.value }))}
                    required
                  />
                  <Input
                    label="Years of Practice"
                    type="number"
                    min={1}
                    max={80}
                    value={profileForm.experienceYears}
                    onChange={(e) =>
                      setProfileForm((p) => ({ ...p, experienceYears: e.target.value }))
                    }
                    required
                  />
                </div>

                <Input
                  label="Sampradaya / Lineage"
                  value={profileForm.lineage}
                  onChange={(e) => setProfileForm((p) => ({ ...p, lineage: e.target.value }))}
                />

                <Textarea
                  label="Vedic Jyotish Biography"
                  value={profileForm.bio}
                  onChange={(e) => setProfileForm((p) => ({ ...p, bio: e.target.value }))}
                  rows={3}
                  maxLength={2000}
                  showCount
                />

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <Input
                    label="Languages (comma-separated)"
                    value={profileForm.languagesText}
                    onChange={(e) =>
                      setProfileForm((p) => ({ ...p, languagesText: e.target.value }))
                    }
                  />
                  <Input
                    label="Specializations (comma-separated)"
                    value={profileForm.specializationsText}
                    onChange={(e) =>
                      setProfileForm((p) => ({ ...p, specializationsText: e.target.value }))
                    }
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-outline-variant/40">
                  <Input
                    label="Chat Rate (₹ / min)"
                    type="number"
                    min={1}
                    max={1000}
                    step="0.01"
                    value={profileForm.chatInr}
                    onChange={(e) => setProfileForm((p) => ({ ...p, chatInr: e.target.value }))}
                    required
                  />
                  <Input
                    label="Audio Rate (₹ / min)"
                    type="number"
                    min={1}
                    max={1000}
                    step="0.01"
                    value={profileForm.audioInr}
                    onChange={(e) => setProfileForm((p) => ({ ...p, audioInr: e.target.value }))}
                    required
                  />
                  <Input
                    label="Video Rate (₹ / min)"
                    type="number"
                    min={1}
                    max={1000}
                    step="0.01"
                    value={profileForm.videoInr}
                    onChange={(e) => setProfileForm((p) => ({ ...p, videoInr: e.target.value }))}
                    required
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span className="text-xs text-on-surface-variant">
                    New rates apply only to future bookings.
                  </span>
                  <Button type="submit">
                    <MaterialIcon name="save" className="text-[18px]" />
                    Save Profile & Rates
                  </Button>
                </div>
              </form>
            </fieldset>
          </Card>
        </section>

        {canManage &&
          (payouts.isError ? (
            <p role="alert">
              {payouts.error.message}{' '}
              <Button onClick={() => payouts.refetch()}>Retry payouts</Button>
            </p>
          ) : !summary ? (
            <SkeletonCard />
          ) : (
            <section id="earnings" className="space-y-4 scroll-mt-24">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-headline-lg font-bold text-on-surface">
                    Earnings Breakdown & Settlement Wallet
                  </h2>
                  <p className="text-body-sm text-on-surface-variant">
                    Format-wise revenue share, weekly consultation trends, and payout settlement
                    requests.
                  </p>
                </div>
                <Button
                  type="button"
                  disabled={
                    summary.availableForPayoutPaise < 50000 || summary.reconciliationPending
                  }
                  onClick={() => setPayoutModalOpen(true)}
                >
                  <MaterialIcon name="account_balance" className="text-[18px]" />
                  Request Payout Settlement
                </Button>
              </div>

              {summary.reconciliationPending && (
                <p role="alert">Withdrawals paused for reconciliation.</p>
              )}
              <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
                {Object.entries({
                  'Eligible revenue': summary.totalEarnedPaise,
                  Commission: summary.platformCommissionPaise,
                  Processing: summary.processingPaise,
                  Settled: summary.settledPaise,
                  Rejected: summary.rejectedPaise,
                }).map(([name, amount]) => (
                  <Card key={name}>
                    {name}
                    <div className="font-bold text-primary">{formatInrFromPaise(amount)}</div>
                  </Card>
                ))}
              </div>
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <Card className="space-y-4">
                  <h3 className="font-display text-title font-bold text-on-surface">
                    7-Day Consultation Revenue Trend
                  </h3>
                  <MiniBarChart data={weeklyEarningsBars} height={156} />
                </Card>

                <Card className="space-y-4">
                  <h3 className="font-display text-title font-bold text-on-surface">
                    Revenue by Consultation Format
                  </h3>
                  <div className="space-y-3 pt-1">
                    <ProgressBar
                      label="Video Call Consultations"
                      value={summary.formatRevenue.VIDEO}
                      max={Math.max(1, summary.totalEarnedPaise)}
                      barClassName="bg-primary"
                      valueLabel={formatInrFromPaise(summary.formatRevenue.VIDEO)}
                    />
                    <ProgressBar
                      label="Private Audio Calls"
                      value={summary.formatRevenue.AUDIO}
                      max={Math.max(1, summary.totalEarnedPaise)}
                      barClassName="bg-secondary"
                      valueLabel={formatInrFromPaise(summary.formatRevenue.AUDIO)}
                    />
                    <ProgressBar
                      label="1-on-1 Encrypted Chat"
                      value={summary.formatRevenue.CHAT}
                      max={Math.max(1, summary.totalEarnedPaise)}
                      barClassName="bg-tertiary"
                      valueLabel={formatInrFromPaise(summary.formatRevenue.CHAT)}
                    />
                  </div>

                  {payoutRequests.length > 0 ? (
                    <div className="pt-3 border-t border-outline-variant/40 space-y-2">
                      <div className="text-xs font-semibold uppercase tracking-wider text-on-surface-variant">
                        Payout history
                      </div>
                      {payoutRequests.map((req) => (
                        <div
                          key={req.payoutCode}
                          className="flex items-center justify-between text-body-sm py-1.5 px-3 rounded-lg bg-surface-container-low"
                        >
                          <div>
                            <span className="font-mono text-xs text-primary">{req.payoutCode}</span>
                            <span className="text-on-surface-variant ml-2">{req.bankLabel}</span>
                            <p>
                              {formatIstDateTime(req.createdAt)}{' '}
                              {req.failureReason ?? req.gatewayReference}
                            </p>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-on-surface">
                              {formatInrFromPaise(req.netAmountPaise)}
                            </span>
                            <Badge tone="saffron">{req.status}</Badge>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p>No payout requests yet.</p>
                  )}
                  <Pagination
                    page={historyPage}
                    totalPages={payouts.data!.meta.totalPages}
                    total={payouts.data!.meta.total}
                    onPageChange={setHistoryPage}
                  />
                </Card>
              </div>
            </section>
          ))}

        {/* Seekers Directory & Alerts */}
        <section id="customers" className="grid grid-cols-1 lg:grid-cols-3 gap-6 scroll-mt-24">
          <div className="lg:col-span-2 space-y-4">
            <h2 className="font-display text-headline-lg font-bold text-on-surface">
              Seekers on this page
            </h2>
            <Table>
              <TableHead>
                <TableRow>
                  <TableHeaderCell>Seeker</TableHeaderCell>
                  <TableHeaderCell>Sessions</TableHeaderCell>
                  <TableHeaderCell>Latest Date (IST)</TableHeaderCell>
                  <TableHeaderCell className="text-right">Kundli</TableHeaderCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {uniqueCustomers.map((c) => (
                  <TableRow key={c.id}>
                    <TableCell>
                      <div className="font-semibold text-on-surface">{c.fullName}</div>
                    </TableCell>
                    <TableCell>{c.sessions}</TableCell>
                    <TableCell className="text-xs text-on-surface-variant">
                      {formatIstDateTime(c.lastDate)}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        disabled={!c.latestBooking.birthProfile}
                        onClick={() => handleOpenKundli(c.latestBooking)}
                      >
                        Open Chart
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          <div className="space-y-4">
            <h2 className="font-display text-headline-lg font-bold text-on-surface">
              Console Notifications
            </h2>
            <div className="space-y-3">
              {notificationsQuery.isError ? (
                <p role="alert">Unable to load alerts.</p>
              ) : notificationsQuery.isLoading ? (
                <SkeletonCard />
              ) : !notificationsQuery.data?.length ? (
                <p>No notifications yet.</p>
              ) : (
                notificationsQuery.data.map((n) => (
                  <Card key={n.id} className="space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-semibold text-body-sm text-on-surface">{n.title}</span>
                      {!n.readAt ? <Badge tone="gold">New</Badge> : null}
                    </div>
                    <p className="text-xs text-on-surface-variant leading-relaxed">{n.body}</p>
                  </Card>
                ))
              )}
            </div>
          </div>
        </section>
      </div>

      {/* Customer Birth Chart & Kundli Inspection Modal */}
      <Modal
        open={Boolean(kundliModalBooking)}
        onClose={() => setKundliModalBooking(null)}
        size="lg"
        title={
          kundliModalBooking
            ? `Janam Kundli — ${kundliModalBooking.user.fullName} (${kundliModalBooking.bookingCode})`
            : 'Janam Kundli'
        }
      >
        {kundliLoading ? (
          <div className="py-10 text-center text-body-md text-on-surface-variant">
            Computing Lahiri Chitrapaksha Ephemeris & Navamsha chart...
          </div>
        ) : kundliResult ? (
          <div className="space-y-5">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
              <div className="p-3 rounded-xl bg-surface-container-low border border-outline-variant/40">
                <div className="text-[11px] uppercase text-on-surface-variant">
                  Ascendant (Lagna)
                </div>
                <div className="font-display font-bold text-primary mt-0.5">
                  {kundliResult.ascendant.sign}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-surface-container-low border border-outline-variant/40">
                <div className="text-[11px] uppercase text-on-surface-variant">
                  Moon Sign (Rashi)
                </div>
                <div className="font-display font-bold text-on-surface mt-0.5">
                  {kundliResult.moonSign}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-surface-container-low border border-outline-variant/40">
                <div className="text-[11px] uppercase text-on-surface-variant">Nakshatra</div>
                <div className="font-display font-bold text-on-surface mt-0.5">
                  {kundliResult.nakshatra}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-surface-container-low border border-outline-variant/40">
                <div className="text-[11px] uppercase text-on-surface-variant">
                  Active Mahadasha
                </div>
                <div className="font-display font-bold text-secondary mt-0.5">
                  {kundliResult.dashas.find((d) => d.isCurrent)?.planet ??
                    kundliResult.dashas[0]?.planet ??
                    '—'}
                </div>
              </div>
            </div>

            <NorthIndianChart
              planets={kundliResult.planets}
              ascendantSignIndex={kundliResult.ascendant.signIndex}
              ascendantLongitude={kundliResult.ascendant.longitude}
              showControls
            />

            <div className="flex flex-wrap gap-2">
              <Badge tone={kundliResult.doshas.manglik.present ? 'error' : 'emerald'}>
                Manglik:{' '}
                {kundliResult.doshas.manglik.present
                  ? `Present (${kundliResult.doshas.manglik.severity})`
                  : 'No Dosha'}
              </Badge>
              <Badge tone={kundliResult.doshas.kaalSarp.present ? 'saffron' : 'emerald'}>
                Kaal Sarp:{' '}
                {kundliResult.doshas.kaalSarp.present
                  ? (kundliResult.doshas.kaalSarp.type ?? 'Present')
                  : 'None'}
              </Badge>
              <Badge tone={kundliResult.doshas.sadeSati.active ? 'saffron' : 'neutral'}>
                Sade Sati:{' '}
                {kundliResult.doshas.sadeSati.active
                  ? (kundliResult.doshas.sadeSati.phase ?? 'Active Phase')
                  : 'Inactive'}
              </Badge>
            </div>
          </div>
        ) : null}
      </Modal>

      {/* Remedies Prescription Modal */}
      <Modal
        open={Boolean(remedyBooking)}
        onClose={() => setRemedyBooking(null)}
        size="lg"
        title={
          remedyBooking
            ? `Prescribe Vedic Remedies — ${remedyBooking.user.fullName}`
            : 'Prescribe Remedies'
        }
      >
        <div className="space-y-4">
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-on-surface-variant mb-2">
              Quick Classical Presets
            </div>
            <div className="flex flex-wrap gap-1.5">
              {REMEDY_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() =>
                    setRemedyLines((prev) =>
                      prev.length === 1 && !prev[0]?.trim() ? [preset] : [...prev, preset],
                    )
                  }
                  className="text-left text-xs px-2.5 py-1.5 rounded-lg bg-surface-container border border-outline-variant hover:border-primary text-on-surface-variant hover:text-primary transition-colors"
                >
                  + {preset}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-label-sm font-semibold uppercase tracking-wider text-on-surface-variant">
                Prescribed Remedies List
              </label>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setRemedyLines((prev) => [...prev, ''])}
              >
                + Add Line
              </Button>
            </div>
            {remedyLines.map((line, idx) => (
              <div key={idx} className="flex items-center gap-2">
                <Input
                  value={line}
                  onChange={(e) =>
                    setRemedyLines((prev) =>
                      prev.map((item, i) => (i === idx ? e.target.value : item)),
                    )
                  }
                  placeholder={`Remedy #${idx + 1} (mantra, charity, gemstone, vrat...)`}
                />
                {remedyLines.length > 1 ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => setRemedyLines((prev) => prev.filter((_, i) => i !== idx))}
                  >
                    <MaterialIcon name="delete" className="text-[18px] text-error" />
                  </Button>
                ) : null}
              </div>
            ))}
          </div>

          <Textarea
            label="Session Summary & Planetary Guidance Note"
            value={summaryNote}
            onChange={(e) => setSummaryNote(e.target.value)}
            rows={3}
            placeholder="Key predictions, auspicious transit windows, and follow-up timing..."
          />

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setRemedyBooking(null)}>
              Cancel
            </Button>
            <Button
              type="button"
              disabled={remediesMutation.isPending}
              onClick={() => {
                if (!remedyBooking?.session?.id) return;
                const clean = remedyLines.map((s) => s.trim()).filter(Boolean);
                if (clean.length === 0) {
                  showToast('Add at least one remedy before saving.', 'error');
                  return;
                }
                remediesMutation.mutate({
                  sessionId: remedyBooking.session.id,
                  remedies: clean,
                  note: summaryNote,
                });
              }}
            >
              {remediesMutation.isPending ? 'Saving...' : 'Save Remedies to Session'}
            </Button>
          </div>
        </div>
      </Modal>

      {/* Edit Day Availability Modal */}
      <Modal
        open={Boolean(editingDay)}
        onClose={() => setEditingDay(null)}
        title={editingDay ? `Configure ${DAY_LABELS[editingDay.dayOfWeek]} Shift (IST)` : 'Shift'}
      >
        <form onSubmit={handleSaveAvailability} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Start Time (IST)"
              type="time"
              value={shiftStart}
              onChange={(e) => setShiftStart(e.target.value)}
              required
            />
            <Input
              label="End Time (IST)"
              type="time"
              value={shiftEnd}
              onChange={(e) => setShiftEnd(e.target.value)}
              required
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-label-sm font-semibold uppercase tracking-wider text-on-surface-variant mb-1.5">
                Slot Duration
              </label>
              <select
                value={shiftMinutes}
                onChange={(e) => setShiftMinutes(Number(e.target.value))}
                className="w-full h-11 rounded-xl bg-surface-container-lowest border border-outline-variant px-3 text-body-md text-on-surface focus:outline-none focus:border-primary"
              >
                <option value={15}>15 minutes</option>
                <option value={30}>30 minutes</option>
                <option value={45}>45 minutes</option>
                <option value={60}>60 minutes</option>
              </select>
            </div>
            <div>
              <label className="block text-label-sm font-semibold uppercase tracking-wider text-on-surface-variant mb-1.5">
                Shift Status
              </label>
              <select
                value={shiftActive ? 'ACTIVE' : 'PAUSED'}
                onChange={(e) => setShiftActive(e.target.value === 'ACTIVE')}
                className="w-full h-11 rounded-xl bg-surface-container-lowest border border-outline-variant px-3 text-body-md text-on-surface focus:outline-none focus:border-primary"
              >
                <option value="ACTIVE">Active (Accepting Bookings)</option>
                <option value="PAUSED">Paused (Day Off)</option>
              </select>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setEditingDay(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={availabilityMutation.isPending}>
              {availabilityMutation.isPending ? 'Saving...' : 'Save IST Shift'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Payout Settlement Request Modal */}
      <Modal
        open={payoutModalOpen}
        onClose={() => setPayoutModalOpen(false)}
        title="Request Settlement Payout"
      >
        <form onSubmit={handleRequestPayout} className="space-y-4">
          <div className="rounded-xl bg-surface-container-low border border-outline-variant/40 p-3 flex items-center justify-between">
            <span className="text-body-sm text-on-surface-variant">Available for payout</span>
            <span className="font-display font-bold text-primary">
              {summary ? formatInrFromPaise(summary.availableForPayoutPaise) : '—'}
            </span>
          </div>
          <Input
            id="withdrawal"
            label="Withdrawal Amount (INR)"
            type="number"
            min={500}
            step="0.01"
            max={Math.min(500000, (summary?.availableForPayoutPaise ?? 0) / 100)}
            value={payoutAmountInr}
            onChange={(e) => setPayoutAmountInr(e.target.value)}
            required
          />
          <Input
            id="bank-label"
            label="Masked bank label (bank name and ****1234 only)"
            value={payoutBankLabel}
            onChange={(e) => setPayoutBankLabel(e.target.value)}
            required
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setPayoutModalOpen(false)}>
              Cancel
            </Button>
            {withdraw.isError && <p role="alert">{withdraw.error.message}</p>}
            <Button
              type="submit"
              disabled={!summary || summary.reconciliationPending || withdraw.isPending}
            >
              {withdraw.isPending ? 'Submitting…' : 'Submit Payout Request'}
            </Button>
          </div>
        </form>
      </Modal>
    </>
  );
}
