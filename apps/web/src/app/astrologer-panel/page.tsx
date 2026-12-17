'use client';

import React, { useMemo, useState } from 'react';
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
import { apiRequest } from '@/lib/api';
import { useAuthStore } from '@/store/auth.store';
import {
  calculateKundliReport,
  FALLBACK_ASTROLOGER,
  type PrimaryAstrologer,
} from '@/services/astrology.service';
import {
  getAstrologerBookingStatusOverrides,
  getAstrologerProfileOverride,
  saveAstrologerProfileOverride,
  setAstrologerBookingStatusOverride,
  type AstrologerProfilePatch,
} from '@/services/sanctuary.service';

interface AstrologerBookingRow {
  id: string;
  bookingCode: string;
  format: 'CHAT' | 'AUDIO' | 'VIDEO';
  topic: string;
  status: string;
  scheduledStartAt: string;
  estimatedPaise: number;
  user: { id: string; fullName: string; phone: string };
  service: { id?: string; name: string };
  birthProfile?: {
    id?: string;
    fullName: string;
    gender?: string;
    birthDate: string;
    birthTime: string;
    birthPlace: string;
    latitude: number;
    longitude: number;
    timezoneOffsetMinutes: number;
  } | null;
  session?: {
    id: string;
    status: string;
    billedSeconds?: number;
    totalChargedPaise?: number;
    remediesJson?: unknown;
    summaryNote?: string | null;
  } | null;
}

interface AvailabilitySlot {
  id: string;
  dayOfWeek: number;
  startTimeIst: string;
  endTimeIst: string;
  slotMinutes: number;
  isActive: boolean;
}

interface OverviewResponse {
  astrologer: PrimaryAstrologer;
  earningsPaise: number;
  completedSessions: number;
  totalBilledMinutes: number;
  bookings: AstrologerBookingRow[];
  availability: AvailabilitySlot[];
}

interface PayoutRequest {
  id: string;
  amountPaise: number;
  bankLabel: string;
  status: 'PROCESSING' | 'SETTLED';
  createdAt: string;
}

interface NotificationItem {
  id: string;
  title: string;
  body: string;
  isRead: boolean;
  createdAt: string;
}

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

const DEMO_OVERVIEW: OverviewResponse = {
  astrologer: FALLBACK_ASTROLOGER,
  earningsPaise: 248600,
  completedSessions: 42,
  totalBilledMinutes: 915,
  bookings: [
    {
      id: 'demo-bk-101',
      bookingCode: 'AST-2026-8841',
      format: 'VIDEO',
      topic: 'Career Growth & Foreign Relocation Timing',
      status: 'CONFIRMED',
      scheduledStartAt: '2026-12-06T14:30:00.000Z',
      estimatedPaise: 61500,
      user: { id: 'u1', fullName: 'Aarav Kulkarni', phone: '+91 98204 51209' },
      service: { name: '1-on-1 Video Call Consultation' },
      birthProfile: {
        fullName: 'Aarav Kulkarni',
        gender: 'MALE',
        birthDate: '1994-07-18',
        birthTime: '06:42',
        birthPlace: 'Pune, Maharashtra',
        latitude: 18.5204,
        longitude: 73.8567,
        timezoneOffsetMinutes: 330,
      },
      session: { id: 'demo-sess-101', status: 'WAITING' },
    },
    {
      id: 'demo-bk-102',
      bookingCode: 'AST-2026-8839',
      format: 'CHAT',
      topic: 'Marriage Timing & Kundli Manglik Check',
      status: 'LIVE',
      scheduledStartAt: '2026-12-06T12:00:00.000Z',
      estimatedPaise: 31500,
      user: { id: 'u2', fullName: 'Meera Krishnan', phone: '+91 98451 22310' },
      service: { name: '1-on-1 Live Chat Consultation' },
      birthProfile: {
        fullName: 'Meera Krishnan',
        gender: 'FEMALE',
        birthDate: '1996-11-04',
        birthTime: '19:15',
        birthPlace: 'Chennai, Tamil Nadu',
        latitude: 13.0827,
        longitude: 80.2707,
        timezoneOffsetMinutes: 330,
      },
      session: { id: 'demo-sess-102', status: 'ACTIVE' },
    },
    {
      id: 'demo-bk-103',
      bookingCode: 'AST-2026-8812',
      format: 'AUDIO',
      topic: 'Business Partnership & Shani Dasha Remedies',
      status: 'COMPLETED',
      scheduledStartAt: '2026-12-05T10:00:00.000Z',
      estimatedPaise: 46500,
      user: { id: 'u3', fullName: 'Rohan Joshi', phone: '+91 98114 78102' },
      service: { name: 'Private Audio Call Consultation' },
      birthProfile: {
        fullName: 'Rohan Joshi',
        gender: 'MALE',
        birthDate: '1989-03-22',
        birthTime: '11:20',
        birthPlace: 'Jaipur, Rajasthan',
        latitude: 26.9124,
        longitude: 75.7873,
        timezoneOffsetMinutes: 330,
      },
      session: {
        id: 'demo-sess-103',
        status: 'COMPLETED',
        billedSeconds: 1080,
        totalChargedPaise: 55800,
        remediesJson: [
          'Recite Shani Stotram every Saturday evening',
          'Donate black sesame and mustard oil once a month',
        ],
        summaryNote: 'Strong 10th house Jupiter supports partnership expansion after Q3.',
      },
    },
    {
      id: 'demo-bk-104',
      bookingCode: 'AST-2026-8798',
      format: 'CHAT',
      topic: 'Vastu & Griha Pravesh Muhurat Selection',
      status: 'COMPLETED',
      scheduledStartAt: '2026-12-04T08:00:00.000Z',
      estimatedPaise: 31500,
      user: { id: 'u4', fullName: 'Neha Mukherjee', phone: '+91 98301 66418' },
      service: { name: '1-on-1 Live Chat Consultation' },
      birthProfile: null,
      session: {
        id: 'demo-sess-104',
        status: 'COMPLETED',
        billedSeconds: 900,
        totalChargedPaise: 31500,
        remediesJson: ['Perform Ganesh & Vastu Shanti Pooja in morning Abhijit Muhurat'],
        summaryNote: 'Recommended Shukla Paksha Thursday morning window.',
      },
    },
  ],
  availability: DISPLAY_DAY_ORDER.map((dayOfWeek) => ({
    id: `avail-${dayOfWeek}`,
    dayOfWeek,
    startTimeIst: dayOfWeek === 0 ? '10:00' : '09:00',
    endTimeIst: dayOfWeek === 0 ? '16:00' : '21:00',
    slotMinutes: 30,
    isActive: true,
  })),
};

const FALLBACK_NOTIFICATIONS: NotificationItem[] = [
  {
    id: 'notif-1',
    title: 'Upcoming Video Consultation in 45 mins',
    body: 'Aarav Kulkarni (AST-2026-8841) has attached their Janam Kundli birth chart for pre-session review.',
    isRead: false,
    createdAt: '2026-12-06T12:05:00.000Z',
  },
  {
    id: 'notif-2',
    title: 'New 5★ Seeker Review Verified',
    body: 'Rohan Joshi rated their Shani Dasha Remedies audio consultation 5/5.',
    isRead: false,
    createdAt: '2026-12-06T09:15:00.000Z',
  },
];

const PAYOUTS_STORAGE_KEY = 'astrodev_astrologer_payout_requests';

function readPayoutRequests(): PayoutRequest[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(PAYOUTS_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as PayoutRequest[]) : [];
  } catch {
    return [];
  }
}

function savePayoutRequests(rows: PayoutRequest[]) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PAYOUTS_STORAGE_KEY, JSON.stringify(rows));
  } catch {
    // Ignore storage error
  }
}

function extractRemediesList(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw.map((item) => String(item)).filter(Boolean);
  }
  return [];
}

function statusBadgeTone(status: string): 'gold' | 'emerald' | 'saffron' | 'error' | 'neutral' {
  switch (status) {
    case 'LIVE':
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
  const toast = useToast();
  const showToast = (msg: string, tone: 'success' | 'error' | 'info' = 'info') =>
    toast.push(tone, msg);
  const queryClient = useQueryClient();

  const isAuthorizedStaff =
    Boolean(token) && (user?.role === UserRole.ASTROLOGER || user?.role === UserRole.ADMIN);

  // Queue filter & pagination state
  const [queueTab, setQueueTab] = useState('ALL');
  const [formatFilter, setFormatFilter] = useState<'ALL' | 'CHAT' | 'AUDIO' | 'VIDEO'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [queuePage, setQueuePage] = useState(1);

  // Mock adapter local overrides synced into state
  const [statusOverrides, setStatusOverrides] = useState<Record<string, string>>(() =>
    getAstrologerBookingStatusOverrides(),
  );
  const [demoOnlineState, setDemoOnlineState] = useState<boolean>(true);
  const [demoAvailability, setDemoAvailability] = useState<AvailabilitySlot[]>(
    DEMO_OVERVIEW.availability,
  );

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
  const [payoutAmountInr, setPayoutAmountInr] = useState('5000');
  const [payoutBankLabel, setPayoutBankLabel] = useState('HDFC Bank •••• 4821 (Kashi Ashram)');
  const [payoutRequests, setPayoutRequests] = useState<PayoutRequest[]>(() => readPayoutRequests());

  // Overview query (falls back cleanly to demo mode when offline or unauthenticated)
  const overviewQuery = useQuery({
    queryKey: ['astrologer-overview', token, isAuthorizedStaff],
    queryFn: async (): Promise<{ data: OverviewResponse; isLiveBackend: boolean }> => {
      if (!token || !isAuthorizedStaff) {
        return { data: DEMO_OVERVIEW, isLiveBackend: false };
      }
      try {
        const res = await apiRequest<OverviewResponse>('/astrologer-panel/overview', { token });
        return { data: res, isLiveBackend: true };
      } catch {
        return { data: DEMO_OVERVIEW, isLiveBackend: false };
      }
    },
  });

  const notificationsQuery = useQuery({
    queryKey: ['astrologer-notifications', token],
    queryFn: async (): Promise<NotificationItem[]> => {
      if (!token || !isAuthorizedStaff) return FALLBACK_NOTIFICATIONS;
      try {
        const rows = await apiRequest<NotificationItem[]>('/users/me/notifications', { token });
        return rows.length > 0 ? rows : FALLBACK_NOTIFICATIONS;
      } catch {
        return FALLBACK_NOTIFICATIONS;
      }
    },
  });

  const isLiveBackend = overviewQuery.data?.isLiveBackend ?? false;
  const overview = overviewQuery.data?.data ?? DEMO_OVERVIEW;

  // Merge astrologer profile with local mock adapter override
  const [profileOverride, setProfileOverride] = useState<Partial<AstrologerProfilePatch> | null>(
    () => getAstrologerProfileOverride(),
  );

  const effectiveAstrologer: PrimaryAstrologer = useMemo(() => {
    const base = overview.astrologer;
    const merged: PrimaryAstrologer = {
      ...base,
      displayName: profileOverride?.displayName ?? base.displayName,
      title: profileOverride?.title ?? base.title,
      lineage: profileOverride?.lineage ?? base.lineage,
      bio: profileOverride?.bio ?? base.bio,
      experienceYears: profileOverride?.experienceYears ?? base.experienceYears,
      languages: profileOverride?.languages ?? base.languages,
      specializations: profileOverride?.specializations ?? base.specializations,
      chatRatePaisePerMin: profileOverride?.chatRatePaisePerMin ?? base.chatRatePaisePerMin,
      audioRatePaisePerMin: profileOverride?.audioRatePaisePerMin ?? base.audioRatePaisePerMin,
      videoRatePaisePerMin: profileOverride?.videoRatePaisePerMin ?? base.videoRatePaisePerMin,
      isOnline: isLiveBackend ? base.isOnline : demoOnlineState,
    };
    return merged;
  }, [overview.astrologer, profileOverride, isLiveBackend, demoOnlineState]);

  // Profile Editor state
  const [profileForm, setProfileForm] = useState<{
    displayName: string;
    title: string;
    lineage: string;
    bio: string;
    experienceYears: string;
    languagesText: string;
    specializationsText: string;
    chatInr: string;
    audioInr: string;
    videoInr: string;
  }>(() => ({
    displayName: effectiveAstrologer.displayName,
    title: effectiveAstrologer.title,
    lineage: effectiveAstrologer.lineage,
    bio: effectiveAstrologer.bio,
    experienceYears: String(effectiveAstrologer.experienceYears),
    languagesText: effectiveAstrologer.languages.join(', '),
    specializationsText: effectiveAstrologer.specializations.join(', '),
    chatInr: String(Math.round(effectiveAstrologer.chatRatePaisePerMin / 100)),
    audioInr: String(Math.round(effectiveAstrologer.audioRatePaisePerMin / 100)),
    videoInr: String(Math.round(effectiveAstrologer.videoRatePaisePerMin / 100)),
  }));

  // Sync profile form once live overview arrives if untouched
  const [profileSyncedFromApi, setProfileSyncedFromApi] = useState(false);
  if (isLiveBackend && !profileSyncedFromApi && overview.astrologer) {
    setProfileSyncedFromApi(true);
    setProfileForm({
      displayName: effectiveAstrologer.displayName,
      title: effectiveAstrologer.title,
      lineage: effectiveAstrologer.lineage,
      bio: effectiveAstrologer.bio,
      experienceYears: String(effectiveAstrologer.experienceYears),
      languagesText: effectiveAstrologer.languages.join(', '),
      specializationsText: effectiveAstrologer.specializations.join(', '),
      chatInr: String(Math.round(effectiveAstrologer.chatRatePaisePerMin / 100)),
      audioInr: String(Math.round(effectiveAstrologer.audioRatePaisePerMin / 100)),
      videoInr: String(Math.round(effectiveAstrologer.videoRatePaisePerMin / 100)),
    });
  }

  const effectiveAvailability = isLiveBackend ? overview.availability : demoAvailability;

  // Mutations
  const toggleOnlineMutation = useMutation({
    mutationFn: async (nextOnline: boolean) => {
      if (isLiveBackend && token) {
        return apiRequest('/astrologer-panel/status', {
          method: 'PATCH',
          token,
          body: JSON.stringify({ isOnline: nextOnline }),
        });
      }
      setDemoOnlineState(nextOnline);
      return { isOnline: nextOnline };
    },
    onSuccess: (_res, nextOnline) => {
      queryClient.invalidateQueries({ queryKey: ['astrologer-overview'] });
      showToast(
        nextOnline
          ? 'You are now Online and visible for instant consultations.'
          : 'Status set to Offline. Scheduled bookings remain active.',
        'success',
      );
    },
    onError: (err) => {
      showToast(err instanceof Error ? err.message : 'Unable to update status', 'error');
    },
  });

  const availabilityMutation = useMutation({
    mutationFn: async (payload: {
      dayOfWeek: number;
      startTimeIst: string;
      endTimeIst: string;
      slotMinutes: number;
      isActive: boolean;
    }) => {
      if (isLiveBackend && token) {
        return apiRequest('/astrologer-panel/availability', {
          method: 'PATCH',
          token,
          body: JSON.stringify(payload),
        });
      }
      setDemoAvailability((prev) => {
        const exists = prev.some((slot) => slot.dayOfWeek === payload.dayOfWeek);
        if (exists) {
          return prev.map((slot) =>
            slot.dayOfWeek === payload.dayOfWeek ? { ...slot, ...payload } : slot,
          );
        }
        return [
          ...prev,
          { id: `avail-${payload.dayOfWeek}`, ...payload },
        ];
      });
      return payload;
    },
    onSuccess: () => {
      setEditingDay(null);
      queryClient.invalidateQueries({ queryKey: ['astrologer-overview'] });
      showToast('Weekly IST availability updated successfully.', 'success');
    },
    onError: (err) => {
      showToast(err instanceof Error ? err.message : 'Unable to save availability', 'error');
    },
  });

  const remediesMutation = useMutation({
    mutationFn: async ({
      sessionId,
      remedies,
      note,
    }: {
      sessionId: string;
      remedies: string[];
      note: string;
    }) => {
      if (isLiveBackend && token) {
        return apiRequest(`/astrologer-panel/sessions/${sessionId}/remedies`, {
          method: 'POST',
          token,
          body: JSON.stringify({
            remedies,
            summaryNote: note.trim() || undefined,
          }),
        });
      }
      return { sessionId, remediesJson: remedies, summaryNote: note };
    },
    onSuccess: () => {
      setRemedyBooking(null);
      queryClient.invalidateQueries({ queryKey: ['astrologer-overview'] });
      showToast('Vedic remedies and session summary saved to seeker dossier.', 'success');
    },
    onError: (err) => {
      showToast(err instanceof Error ? err.message : 'Unable to save remedies', 'error');
    },
  });

  // Derived bookings with status override
  const enrichedBookings = useMemo(
    () =>
      overview.bookings.map((b) => ({
        ...b,
        effectiveStatus: statusOverrides[b.id] ?? b.status,
      })),
    [overview.bookings, statusOverrides],
  );

  const filteredBookings = useMemo(() => {
    return enrichedBookings.filter((b) => {
      if (queueTab === 'UPCOMING_LIVE') {
        if (!['CONFIRMED', 'LIVE', 'RESCHEDULED', 'PENDING_PAYMENT'].includes(b.effectiveStatus)) {
          return false;
        }
      } else if (queueTab === 'COMPLETED') {
        if (b.effectiveStatus !== 'COMPLETED') return false;
      } else if (queueTab === 'CANCELLED') {
        if (!['CANCELLED', 'NO_SHOW'].includes(b.effectiveStatus)) return false;
      }
      if (formatFilter !== 'ALL' && b.format !== formatFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        const hay = `${b.bookingCode} ${b.user.fullName} ${b.topic} ${b.user.phone}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [enrichedBookings, queueTab, formatFilter, searchQuery]);

  const pageSize = 6;
  const totalPages = Math.max(1, Math.ceil(filteredBookings.length / pageSize));
  const pagedBookings = filteredBookings.slice((queuePage - 1) * pageSize, queuePage * pageSize);

  const liveOrUpcomingCount = enrichedBookings.filter((b) =>
    ['LIVE', 'CONFIRMED', 'RESCHEDULED'].includes(b.effectiveStatus),
  ).length;

  // Earnings analytics derived from bookings
  const formatRevenue = useMemo(() => {
    const totals = { CHAT: 0, AUDIO: 0, VIDEO: 0 };
    for (const b of enrichedBookings) {
      const amount = b.session?.totalChargedPaise ?? b.estimatedPaise;
      totals[b.format] += amount;
    }
    const sum = Math.max(1, totals.CHAT + totals.AUDIO + totals.VIDEO);
    return { totals, sum };
  }, [enrichedBookings]);

  const weeklyEarningsBars = useMemo(() => {
    const base = Math.max(25000, Math.round(overview.earningsPaise / 6));
    return [
      { label: 'Mon', value: Math.round(base * 0.8), formattedValue: formatInrFromPaise(Math.round(base * 0.8)) },
      { label: 'Tue', value: Math.round(base * 1.05), formattedValue: formatInrFromPaise(Math.round(base * 1.05)) },
      { label: 'Wed', value: Math.round(base * 0.92), formattedValue: formatInrFromPaise(Math.round(base * 0.92)) },
      { label: 'Thu', value: Math.round(base * 1.25), formattedValue: formatInrFromPaise(Math.round(base * 1.25)) },
      { label: 'Fri', value: Math.round(base * 1.38), formattedValue: formatInrFromPaise(Math.round(base * 1.38)) },
      { label: 'Sat', value: Math.round(base * 1.55), formattedValue: formatInrFromPaise(Math.round(base * 1.55)) },
      { label: 'Sun', value: Math.round(base * 1.15), formattedValue: formatInrFromPaise(Math.round(base * 1.15)) },
    ];
  }, [overview.earningsPaise]);

  // Unique customers directory
  const uniqueCustomers = useMemo(() => {
    const map = new Map<
      string,
      {
        id: string;
        fullName: string;
        phone: string;
        sessions: number;
        lastDate: string;
        latestBooking: AstrologerBookingRow;
      }
    >();
    for (const b of enrichedBookings) {
      const existing = map.get(b.user.id);
      if (!existing) {
        map.set(b.user.id, {
          id: b.user.id,
          fullName: b.user.fullName,
          phone: b.user.phone,
          sessions: 1,
          lastDate: b.scheduledStartAt,
          latestBooking: b,
        });
      } else {
        existing.sessions += 1;
      }
    }
    return Array.from(map.values());
  }, [enrichedBookings]);

  // Handlers
  async function handleOpenKundli(booking: AstrologerBookingRow) {
    setKundliModalBooking(booking);
    setKundliResult(null);
    setKundliLoading(true);
    try {
      const bp = booking.birthProfile ?? {
        fullName: booking.user.fullName,
        gender: 'OTHER',
        birthDate: '1993-08-15',
        birthTime: '08:30',
        birthPlace: 'Varanasi, India',
        latitude: 25.3176,
        longitude: 82.9739,
        timezoneOffsetMinutes: 330,
      };
      const res = await calculateKundliReport({
        label: bp.fullName,
        fullName: bp.fullName,
        gender: (bp.gender as 'MALE' | 'FEMALE' | 'OTHER') ?? 'OTHER',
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
    const patch: AstrologerProfilePatch = {
      displayName: profileForm.displayName.trim(),
      title: profileForm.title.trim(),
      lineage: profileForm.lineage.trim(),
      bio: profileForm.bio.trim(),
      experienceYears: Number.isFinite(exp) && exp > 0 ? exp : 18,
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
    await saveAstrologerProfileOverride(patch);
    setProfileOverride(patch);
    showToast(
      'Acharya profile and consultation rates saved (stored in workspace profile adapter).',
      'success',
    );
  }

  function handleStatusOverride(bookingId: string, nextStatus: string) {
    setAstrologerBookingStatusOverride(bookingId, nextStatus);
    setStatusOverrides(getAstrologerBookingStatusOverrides());
    showToast(`Booking status marked ${nextStatus}.`, 'success');
  }

  function handleRequestPayout(e: React.FormEvent) {
    e.preventDefault();
    const paise = Math.round(Number(payoutAmountInr) * 100);
    if (!Number.isFinite(paise) || paise < 50000) {
      showToast('Minimum withdrawal amount is ₹500.', 'error');
      return;
    }
    const req: PayoutRequest = {
      id: `PAY-${Date.now().toString().slice(-6)}`,
      amountPaise: paise,
      bankLabel: payoutBankLabel.trim() || 'Primary Bank Account',
      status: 'PROCESSING',
      createdAt: new Date().toISOString(),
    };
    const next = [req, ...payoutRequests];
    setPayoutRequests(next);
    savePayoutRequests(next);
    setPayoutModalOpen(false);
    showToast(`Settlement request ${req.id} submitted for processing.`, 'success');
  }

  return (
    <DashboardShell mode="astrologer">
      <div className="space-y-8">
        {/* Role & Backend Connection Notice */}
        {hydrated && !isAuthorizedStaff ? (
          <Card className="border-primary/40 bg-primary/10">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <MaterialIcon name="shield_person" className="text-primary text-[24px] mt-0.5" />
                <div>
                  <h2 className="font-display text-title font-bold text-on-surface">
                    Acharya Workspace — Interactive Preview Mode
                  </h2>
                  <p className="text-body-sm text-on-surface-variant">
                    Sign in with an <strong className="text-on-surface">ASTROLOGER</strong> or{' '}
                    <strong className="text-on-surface">ADMIN</strong> account to sync live queue,
                    toggle availability on PostgreSQL, and save remedies directly to seeker sessions.
                  </p>
                </div>
              </div>
              <Link href="/login?redirect=/astrologer-panel">
                <Button size="sm">Sign In as Acharya</Button>
              </Link>
            </div>
          </Card>
        ) : null}

        {/* Top Bar & Availability Switch */}
        <section className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={effectiveAstrologer.isOnline ? 'emerald' : 'neutral'}>
                {effectiveAstrologer.isOnline ? 'Online for Consultations' : 'Currently Offline'}
              </Badge>
              <Badge tone="gold">
                {effectiveAstrologer.ratingAvg > 0 ? `${effectiveAstrologer.ratingAvg.toFixed(1)} ★` : 'Unrated'} ({effectiveAstrologer.totalConsultations.toLocaleString('en-IN')} consultations)
              </Badge>
              {isLiveBackend ? (
                <Badge tone="neutral">Live Backend Connected</Badge>
              ) : (
                <Badge tone="saffron">Preview Adapter</Badge>
              )}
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
              disabled={toggleOnlineMutation.isPending}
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

        {/* KPI Cards */}
        {overviewQuery.isLoading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <SkeletonCard />
            <SkeletonCard />
            <SkeletonCard />
            <SkeletonCard />
          </div>
        ) : (
          <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <StatCard
              label="Total Session Earnings"
              value={formatInrFromPaise(overview.earningsPaise)}
              subtitle="Verified consultation settlements"
              icon="payments"
              tone="gold"
            />
            <StatCard
              label="Completed Sessions"
              value={overview.completedSessions}
              subtitle="Prescriptions & recordings archived"
              icon="check_circle"
              tone="emerald"
            />
            <StatCard
              label="Total Billed Duration"
              value={`${overview.totalBilledMinutes} mins`}
              subtitle="Across Chat, Audio & Video"
              icon="timer"
              tone="saffron"
            />
            <StatCard
              label="Active Queue"
              value={liveOrUpcomingCount}
              subtitle="Live or confirmed upcoming bookings"
              icon="forum"
              tone="neutral"
            />
          </section>
        )}

        {/* Consultations Queue & History */}
        <section id="consultations" className="space-y-4 scroll-mt-24">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-headline-lg font-bold text-on-surface">
                Consultations Queue & History
              </h2>
              <p className="text-body-sm text-on-surface-variant">
                Inspect birth charts before entering rooms, launch live audio/video/chat, or prescribe post-session Vedic remedies.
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
                { key: 'ALL', label: 'All Bookings', count: enrichedBookings.length },
                { key: 'UPCOMING_LIVE', label: 'Live & Upcoming', count: liveOrUpcomingCount },
                {
                  key: 'COMPLETED',
                  label: 'Completed',
                  count: enrichedBookings.filter((b) => b.effectiveStatus === 'COMPLETED').length,
                },
                {
                  key: 'CANCELLED',
                  label: 'Cancelled',
                  count: enrichedBookings.filter((b) =>
                    ['CANCELLED', 'NO_SHOW'].includes(b.effectiveStatus),
                  ).length,
                },
              ]}
            />
            <div className="relative w-full sm:w-72">
              <MaterialIcon
                name="search"
                className="text-[18px] text-outline absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              />
              <Input
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setQueuePage(1);
                }}
                placeholder="Search seeker, AST code, topic..."
                className="pl-10"
              />
            </div>
          </div>

          {pagedBookings.length === 0 ? (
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
                              <Badge tone={statusBadgeTone(booking.effectiveStatus)}>
                                {booking.effectiveStatus}
                              </Badge>
                            </div>
                            <h3 className="font-display text-title font-bold text-on-surface mt-1">
                              {booking.user.fullName}
                            </h3>
                            <p className="text-xs text-on-surface-variant">{booking.user.phone}</p>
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
                              No saved birth profile attached (Prashna / sample coordinates available)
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
                            onClick={() => handleOpenKundli(booking)}
                          >
                            <MaterialIcon name="explore" className="text-[16px]" />
                            Birth Chart
                          </Button>
                          {booking.session?.id ? (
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
                          {['CONFIRMED', 'LIVE', 'RESCHEDULED'].includes(booking.effectiveStatus) ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              onClick={() => handleStatusOverride(booking.id, 'COMPLETED')}
                            >
                              Mark Done
                            </Button>
                          ) : null}
                        </div>

                        {['CONFIRMED', 'LIVE', 'RESCHEDULED'].includes(booking.effectiveStatus) ? (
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
                totalPages={totalPages}
                total={filteredBookings.length}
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
                Configure consultation shifts in Indian Standard Time (`Asia/Kolkata`). Updates reflect directly in seeker booking slots.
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
              Maintain your public bio, languages, specializations, and Chat / Audio / Video consultation tariffs.
            </p>
          </div>

          <Card>
            <form onSubmit={handleSaveProfile} className="space-y-5">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <Input
                  label="Display Name"
                  value={profileForm.displayName}
                  onChange={(e) =>
                    setProfileForm((p) => ({ ...p, displayName: e.target.value }))
                  }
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
                maxLength={600}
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
                  value={profileForm.chatInr}
                  onChange={(e) => setProfileForm((p) => ({ ...p, chatInr: e.target.value }))}
                  required
                />
                <Input
                  label="Audio Rate (₹ / min)"
                  type="number"
                  min={1}
                  value={profileForm.audioInr}
                  onChange={(e) => setProfileForm((p) => ({ ...p, audioInr: e.target.value }))}
                  required
                />
                <Input
                  label="Video Rate (₹ / min)"
                  type="number"
                  min={1}
                  value={profileForm.videoInr}
                  onChange={(e) => setProfileForm((p) => ({ ...p, videoInr: e.target.value }))}
                  required
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="text-xs text-on-surface-variant">
                  Note: Uses profile adapter until backend `PATCH /astrologer-panel/profile` endpoint is added.
                </span>
                <Button type="submit">
                  <MaterialIcon name="save" className="text-[18px]" />
                  Save Profile & Rates
                </Button>
              </div>
            </form>
          </Card>
        </section>

        {/* Earnings & Settlements */}
        <section id="earnings" className="space-y-4 scroll-mt-24">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-headline-lg font-bold text-on-surface">
                Earnings Breakdown & Settlement Wallet
              </h2>
              <p className="text-body-sm text-on-surface-variant">
                Format-wise revenue share, weekly consultation trends, and payout settlement requests.
              </p>
            </div>
            <Button type="button" onClick={() => setPayoutModalOpen(true)}>
              <MaterialIcon name="account_balance" className="text-[18px]" />
              Request Payout Settlement
            </Button>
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
                  value={formatRevenue.totals.VIDEO}
                  max={formatRevenue.sum}
                  barClassName="bg-primary"
                  valueLabel={formatInrFromPaise(formatRevenue.totals.VIDEO)}
                />
                <ProgressBar
                  label="Private Audio Calls"
                  value={formatRevenue.totals.AUDIO}
                  max={formatRevenue.sum}
                  barClassName="bg-secondary"
                  valueLabel={formatInrFromPaise(formatRevenue.totals.AUDIO)}
                />
                <ProgressBar
                  label="1-on-1 Encrypted Chat"
                  value={formatRevenue.totals.CHAT}
                  max={formatRevenue.sum}
                  barClassName="bg-tertiary"
                  valueLabel={formatInrFromPaise(formatRevenue.totals.CHAT)}
                />
              </div>

              {payoutRequests.length > 0 ? (
                <div className="pt-3 border-t border-outline-variant/40 space-y-2">
                  <div className="text-xs font-semibold uppercase tracking-wider text-on-surface-variant">
                    Recent Settlement Requests (Adapter)
                  </div>
                  {payoutRequests.slice(0, 3).map((req) => (
                    <div
                      key={req.id}
                      className="flex items-center justify-between text-body-sm py-1.5 px-3 rounded-lg bg-surface-container-low"
                    >
                      <div>
                        <span className="font-mono text-xs text-primary">{req.id}</span>
                        <span className="text-on-surface-variant ml-2">{req.bankLabel}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-on-surface">
                          {formatInrFromPaise(req.amountPaise)}
                        </span>
                        <Badge tone="saffron">{req.status}</Badge>
                      </div>
                    </div>
                  ))}
                </div>
              ) : null}
            </Card>
          </div>
        </section>

        {/* Seekers Directory & Alerts */}
        <section id="customers" className="grid grid-cols-1 lg:grid-cols-3 gap-6 scroll-mt-24">
          <div className="lg:col-span-2 space-y-4">
            <h2 className="font-display text-headline-lg font-bold text-on-surface">
              Recent Seekers Directory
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
                      <div className="text-xs text-on-surface-variant">{c.phone}</div>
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
              {(notificationsQuery.data ?? FALLBACK_NOTIFICATIONS).map((n) => (
                <Card key={n.id} className="space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-semibold text-body-sm text-on-surface">{n.title}</span>
                    {!n.isRead ? <Badge tone="gold">New</Badge> : null}
                  </div>
                  <p className="text-xs text-on-surface-variant leading-relaxed">{n.body}</p>
                </Card>
              ))}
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
                <div className="text-[11px] uppercase text-on-surface-variant">Ascendant (Lagna)</div>
                <div className="font-display font-bold text-primary mt-0.5">
                  {kundliResult.ascendant.sign}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-surface-container-low border border-outline-variant/40">
                <div className="text-[11px] uppercase text-on-surface-variant">Moon Sign (Rashi)</div>
                <div className="font-display font-bold text-on-surface mt-0.5">{kundliResult.moonSign}</div>
              </div>
              <div className="p-3 rounded-xl bg-surface-container-low border border-outline-variant/40">
                <div className="text-[11px] uppercase text-on-surface-variant">Nakshatra</div>
                <div className="font-display font-bold text-on-surface mt-0.5">{kundliResult.nakshatra}</div>
              </div>
              <div className="p-3 rounded-xl bg-surface-container-low border border-outline-variant/40">
                <div className="text-[11px] uppercase text-on-surface-variant">Active Mahadasha</div>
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
                Manglik: {kundliResult.doshas.manglik.present ? `Present (${kundliResult.doshas.manglik.severity})` : 'No Dosha'}
              </Badge>
              <Badge tone={kundliResult.doshas.kaalSarp.present ? 'saffron' : 'emerald'}>
                Kaal Sarp: {kundliResult.doshas.kaalSarp.present ? (kundliResult.doshas.kaalSarp.type ?? 'Present') : 'None'}
              </Badge>
              <Badge tone={kundliResult.doshas.sadeSati.active ? 'saffron' : 'neutral'}>
                Sade Sati: {kundliResult.doshas.sadeSati.active ? (kundliResult.doshas.sadeSati.phase ?? 'Active Phase') : 'Inactive'}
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
                    onClick={() =>
                      setRemedyLines((prev) => prev.filter((_, i) => i !== idx))
                    }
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
            <span className="text-body-sm text-on-surface-variant">Settled Lifetime Earnings</span>
            <span className="font-display font-bold text-primary">
              {formatInrFromPaise(overview.earningsPaise)}
            </span>
          </div>
          <Input
            label="Withdrawal Amount (INR)"
            type="number"
            min={500}
            value={payoutAmountInr}
            onChange={(e) => setPayoutAmountInr(e.target.value)}
            required
          />
          <Input
            label="Registered Settlement Bank Account"
            value={payoutBankLabel}
            onChange={(e) => setPayoutBankLabel(e.target.value)}
            required
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setPayoutModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Submit Payout Request</Button>
          </div>
        </form>
      </Modal>
    </DashboardShell>
  );
}
