'use client';

import { usePlatform } from '@/components/PlatformConfig';
import React, { Suspense, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  LoadingState,
  MaterialIcon,
  Select,
  Textarea,
  useToast,
} from '@astrodev/ui';
import { ConsultationFormat } from '@astrodev/types';
import { formatInrFromPaise } from '@astrodev/utils';
import { createBookingSchema } from '@astrodev/validations';
import { CityCoordinatePicker } from '@/components/astrology/CityCoordinatePicker';
import { PublicShell } from '@/components/layout/PublicShell';
import { fetchMe } from '@/services/sanctuary.service';
import { ApiClientError, apiRequest } from '@/lib/api';
import {
  buildIstDayStrip,
  formatIstDateLabel,
  formatSlotTimeLocal,
} from '@/lib/booking-time';
import { FALLBACK_ASTROLOGER, fetchPrimaryAstrologer } from '@/services/astrology.service';
import { useAuthStore } from '@/store/auth.store';

const TOPICS = [
  'Marriage & Compatibility',
  'Love & Relationship',
  'Career & Job Change',
  'Business & Finance',
  'Health & Dosha Remedies',
  'Education & Abroad',
  'General Life Guidance',
];

interface SavedProfile {
  id: string;
  label: string;
  fullName: string;
  gender: 'MALE' | 'FEMALE' | 'OTHER';
  birthDate: string;
  birthTime: string;
  birthPlace: string;
  latitude: number;
  longitude: number;
  timezoneOffsetMinutes: number;
}

function BookConsultationContent() {
  const { offerTrial, paused, notice, explainError } = usePlatform();
  const [trialDeclined, setTrialDeclined] = useState(false);
  const showTrial = offerTrial && !trialDeclined;
  const router = useRouter();
  const searchParams = useSearchParams();
  const toast = useToast();
  const { accessToken, user } = useAuthStore();

  const daysStrip = useMemo(() => buildIstDayStrip(), []);

  const [format, setFormat] = useState<ConsultationFormat>(ConsultationFormat.CHAT);
  const [topic, setTopic] = useState(TOPICS[0]!);
  const [isInstant, setIsInstant] = useState(true);
  const [selectedDate, setSelectedDate] = useState(daysStrip[0]!.iso);
  const [selectedSlot, setSelectedSlot] = useState<string>('');
  const [unknownTime, setUnknownTime] = useState(false);
  const [notes, setNotes] = useState('');
  const [selectedProfileId, setSelectedProfileId] = useState<string>('');
  const [birthDetails, setBirthDetails] = useState({
    fullName: 'Rahul Sharma',
    gender: 'MALE' as 'MALE' | 'FEMALE' | 'OTHER',
    birthDate: '1994-08-14',
    birthTime: '16:25',
    birthPlace: 'Varanasi, Uttar Pradesh, India',
    latitude: 25.3176,
    longitude: 82.9739,
    timezoneOffsetMinutes: 330,
  });
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const qFormat = searchParams.get('format')?.toUpperCase();
    const qTopic = searchParams.get('topic');
    const qInstant = searchParams.get('instant');

    if (
      qFormat === ConsultationFormat.CHAT ||
      qFormat === ConsultationFormat.AUDIO ||
      qFormat === ConsultationFormat.VIDEO
    ) {
      setFormat(qFormat);
    }
    if (qTopic) {
      setTopic(qTopic);
    }
    if (qInstant === 'false') {
      setIsInstant(false);
    } else if (qInstant === 'true') {
      setIsInstant(true);
    }
  }, [searchParams]);

  useEffect(() => {
    if (user?.fullName && birthDetails.fullName === 'Rahul Sharma') {
      setBirthDetails((prev) => ({ ...prev, fullName: user.fullName }));
    }
  }, [user?.fullName, birthDetails.fullName]);

  const astroQuery = useQuery({
    queryKey: ['primary-astrologer'],
    queryFn: fetchPrimaryAstrologer,
  });

  const profilesQuery = useQuery({
    queryKey: ['booking-birth-profiles'],
    queryFn: () => apiRequest<SavedProfile[]>('/users/me/birth-profiles', { token: accessToken }),
    enabled: Boolean(user && accessToken),
  });

  const slotsQuery = useQuery({
    queryKey: ['astrologer-slots', selectedDate],
    queryFn: () =>
      apiRequest<{ slots: Array<{ slotStartIso: string; labelIst: string; available: boolean }> }>(
        `/astrologers/acharya-dev-sharma/slots?date=${selectedDate}`,
      ),
    enabled: !isInstant,
  });

  useEffect(() => {
    if (!selectedSlot || !slotsQuery.data?.slots) return;
    const stillAvailable = slotsQuery.data.slots.some(
      (s) => s.slotStartIso === selectedSlot && s.available,
    );
    if (!stillAvailable) {
      setSelectedSlot('');
    }
  }, [slotsQuery.data, selectedSlot]);

  const astro = astroQuery.data ?? FALLBACK_ASTROLOGER;
  const formats = [
    {
      value: ConsultationFormat.CHAT,
      slug: 'chat-consultation',
      title: 'Live Chat Sanctuary',
      ratePaise: astro.chatRatePaisePerMin,
      mrpPaise: 4000,
      badge: showTrial && isInstant ? 'First 5m FREE' : 'Live Chat',
      desc: 'Instant encrypted text with real-time Lagna chart sharing.',
      icon: 'chat',
    },
    {
      value: ConsultationFormat.AUDIO,
      slug: 'audio-consultation',
      title: 'Sacred Audio Call',
      ratePaise: astro.audioRatePaisePerMin,
      mrpPaise: 6000,
      badge: 'Popular',
      desc: 'Private Opus HD voice consultation with Acharya Dev Sharma.',
      icon: 'call',
    },
    {
      value: ConsultationFormat.VIDEO,
      slug: 'video-consultation',
      title: 'Video Kundli Suite',
      ratePaise: astro.videoRatePaisePerMin,
      mrpPaise: 8000,
      badge: 'Screen Share',
      desc: 'Face-to-face video session with shared D-1 & D-9 charts.',
      icon: 'videocam',
    },
  ];

  const activeFormat = formats.find((f) => f.value === format) ?? formats[0]!;
  const isFreeTrialEligible =
    format === ConsultationFormat.CHAT && isInstant && showTrial;
  const minimumHoldPaise = isFreeTrialEligible ? 0 : activeFormat.ratePaise * 5;
  const walletBalancePaise = user?.walletBalancePaise ?? 0;
  const insufficientBalance = Boolean(user && !isFreeTrialEligible && walletBalancePaise < minimumHoldPaise);

  async function handleConfirmBooking(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (paused || submitting) return;

    if (!accessToken) {
      router.push(`/login?next=${encodeURIComponent('/book')}`);
      return;
    }
    const chosenSlot = slotsQuery.data?.slots.find((s) => s.slotStartIso === selectedSlot);
    if (!isInstant && (!chosenSlot || !chosenSlot.available)) {
      setError('Please pick an available time slot or switch to Connect Instantly.');
      return;
    }

    const payload = {
      serviceId: activeFormat.slug,
      expectsFreeTrial: isFreeTrialEligible,
      format,
      topic,
      isInstant,
      ...(!isInstant && chosenSlot ? { slotStartIso: chosenSlot.slotStartIso } : {}),
      ...(selectedProfileId
        ? { birthProfileId: selectedProfileId }
        : {
            birthDetails: {
              label: 'Consultation Subject',
              ...birthDetails,
              birthTime: unknownTime ? '12:00' : birthDetails.birthTime,
            },
          }),
      ...(notes.trim() ? { notes: notes.trim() } : {}),
      idempotencyKey: `book_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    };

    const parsed = createBookingSchema.safeParse(payload);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Please review your birth details and topic.');
      return;
    }

    setSubmitting(true);
    try {
      const booking = await apiRequest<{
        id: string;
        session?: { id: string } | null;
      }>('/bookings', {
        method: 'POST',
        token: accessToken,
        body: JSON.stringify(parsed.data),
      });

      if (isFreeTrialEligible && user) useAuthStore.getState().setUser({ ...user, isFirstChatFreeUsed: true });
      toast.success('Consultation confirmed! Entering Sanctuary...');
      const sessionId = booking.session?.id ?? booking.id;
      router.push(
        format === ConsultationFormat.CHAT
          ? `/consultation/${sessionId}`
          : `/consultation/${sessionId}/call`,
      );
    } catch (err) {
      if (err instanceof ApiClientError && err.code === 'FREE_TRIAL_UNAVAILABLE') {
        setTrialDeclined(true);
        void fetchMe(accessToken).then(fresh => {
          if (fresh.id === useAuthStore.getState().user?.id) useAuthStore.getState().setUser(fresh);
        }).catch(() => undefined);
      }
      const msg = explainError(err);
      setError(msg);
      toast.error(msg);
      if (!isInstant) {
        setSelectedSlot('');
        await slotsQuery.refetch();
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="max-w-[1280px] mx-auto px-4 md:px-8 py-8 space-y-8">
      <div className="space-y-2">
        <Badge tone={astro.isOnline ? 'emerald' : 'gold'}>
          {astro.displayName} • {astro.isOnline ? 'Online Now • Avg Wait ~2 mins' : 'Scheduled Slots Open'}
        </Badge>
        <h1 className="font-display text-display-mobile md:text-display text-white">
          Book Your Consultation
        </h1>
        <p className="text-body-lg text-[#c5b49d]">
          Select your preferred consultation mode, primary question, IST timing, and birth coordinates.
        </p>
      </div>

      {/* 4-Step Progress Bar matching index.html_11 */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
        {[
          { step: '1. Format & Topic', active: true },
          { step: '2. IST Schedule', active: isInstant || Boolean(selectedSlot) },
          { step: '3. Birth Details', active: Boolean(birthDetails.fullName) },
          { step: '4. Confirm & Enter', active: false },
        ].map((item) => (
          <div
            key={item.step}
            className={`rounded-xl px-4 py-2.5 border font-semibold ${
              item.active
                ? 'bg-[#281b0a] border-[#f7ee7a]/50 text-[#f7ee7a]'
                : 'bg-[#191004] border-[#3f301d] text-[#c5b49d]'
            }`}
          >
            {item.step}
          </div>
        ))}
      </div>

      <form onSubmit={handleConfirmBooking} className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        <div className="lg:col-span-8 space-y-6">
          {/* 1. Consultation Format */}
          <Card>
            <h2 className="font-headline-md text-headline-md text-white mb-4">
              1. Choose Consultation Format
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {formats.map((f) => {
                const active = format === f.value;
                return (
                  <button
                    key={f.value}
                    type="button"
                    onClick={() => setFormat(f.value)}
                    className={`text-left rounded-xl p-4 border transition-all ${
                      active
                        ? 'bg-[#281b0a] border-[#f7ee7a] shadow-[0_0_16px_rgba(247,238,122,0.2)]'
                        : 'bg-[#150d01] border-[#3f301d] hover:border-[#f08a2c]/50'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-2">
                      <MaterialIcon name={f.icon} className="text-[#f7ee7a] text-[22px]" />
                      <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-[#f08a2c]/20 text-[#ffb780]">
                        {f.badge}
                      </span>
                    </div>
                    <div className="font-headline-md text-title text-white">{f.title}</div>
                    <div className="flex items-baseline gap-2 mt-1">
                      <span className="font-bold text-[#f7ee7a]">
                        {formatInrFromPaise(f.ratePaise)}/min
                      </span>
                      <span className="text-xs text-[#7e6c55] line-through">
                        {formatInrFromPaise(f.mrpPaise)}
                      </span>
                    </div>
                    <p className="text-body-sm text-[#c5b49d] mt-1.5">{f.desc}</p>
                  </button>
                );
              })}
            </div>
          </Card>

          {/* 2. Primary Topic */}
          <Card>
            <h2 className="font-headline-md text-headline-md text-white mb-4">
              2. Select Primary Consultation Topic
            </h2>
            <div className="flex flex-wrap gap-2.5">
              {TOPICS.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTopic(t)}
                  className={`px-4 py-2 rounded-full text-label-md border transition-all ${
                    topic === t
                      ? 'bg-[#f7ee7a] text-[#1c1304] border-[#f7ee7a] font-bold'
                      : 'bg-[#150d01] text-[#c5b49d] border-[#3f301d] hover:text-white'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          </Card>

          {/* 3. Instant or Scheduled Slot */}
          <Card>
            <h2 className="font-headline-md text-headline-md text-white mb-4">
              3. Instant Connection or Schedule IST Slot
            </h2>
            <div className="flex flex-wrap gap-3 mb-5">
              <button
                type="button"
                onClick={() => setIsInstant(true)}
                className={`px-5 py-2.5 rounded-xl border text-label-md font-semibold ${
                  isInstant
                    ? 'bg-[#34ba5e]/20 border-[#5edf7e] text-[#5edf7e]'
                    : 'bg-[#150d01] border-[#3f301d] text-[#c5b49d]'
                }`}
              >
                Connect Instantly Now
              </button>
              <button
                type="button"
                onClick={() => setIsInstant(false)}
                className={`px-5 py-2.5 rounded-xl border text-label-md font-semibold ${
                  !isInstant
                    ? 'bg-[#f7ee7a]/15 border-[#f7ee7a] text-[#f7ee7a]'
                    : 'bg-[#150d01] border-[#3f301d] text-[#c5b49d]'
                }`}
              >
                Schedule IST Time Slot
              </button>
            </div>

            {!isInstant ? (
              <div className="space-y-4">
                <div className="flex flex-wrap gap-2">
                  {daysStrip.map((d) => (
                    <button
                      key={d.iso}
                      type="button"
                      onClick={() => {
                        setSelectedDate(d.iso);
                        setSelectedSlot('');
                      }}
                      className={`px-3.5 py-2 rounded-xl border text-xs font-semibold ${
                        selectedDate === d.iso
                          ? 'bg-[#f7ee7a] text-[#1c1304] border-[#f7ee7a]'
                          : 'bg-[#150d01] border-[#3f301d] text-[#c5b49d]'
                      }`}
                    >
                      {d.label}
                    </button>
                  ))}
                </div>

                {slotsQuery.isLoading ? (
                  <LoadingState label="Checking Acharya availability in IST..." />
                ) : slotsQuery.isError ? (
                  <div className="rounded-xl bg-error-container/40 border border-error/40 p-4 text-body-sm text-on-error-container">
                    Could not load slots from API ({(slotsQuery.error as Error).message}). Ensure
                    API server is online or choose Instant Connection.
                  </div>
                ) : (slotsQuery.data?.slots ?? []).length > 0 ? (
                  <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-2">
                    {slotsQuery.data!.slots.map((s) => (
                      <button
                        key={s.slotStartIso}
                        type="button"
                        disabled={!s.available}
                        title={`${s.labelIst} IST`}
                        onClick={() => {
                          if (!s.available) return;
                          setSelectedSlot(s.slotStartIso);
                        }}
                        className={`py-2 px-2 rounded-lg text-xs border transition-colors ${
                          selectedSlot === s.slotStartIso
                            ? 'bg-[#f7ee7a] text-[#1c1304] border-[#f7ee7a] font-bold'
                            : s.available
                              ? 'bg-[#150d01] border-[#3f301d] text-[#f3e0c4] hover:border-[#f08a2c]'
                              : 'bg-[#150d01]/40 border-[#3f301d]/40 text-[#7e6c55] line-through cursor-not-allowed'
                        }`}
                      >
                        {formatSlotTimeLocal(s.slotStartIso)}
                      </button>
                    ))}
                  </div>
                ) : (
                  <EmptyState
                    icon="event_busy"
                    title="No open slots for this date"
                    description="Try selecting tomorrow or connect instantaneously."
                  />
                )}
              </div>
            ) : null}
          </Card>

          {/* 4. Birth Details */}
          <Card className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-headline-md text-headline-md text-white">
                4. Enter Birth Details
              </h2>
              {profilesQuery.data && profilesQuery.data.length > 0 ? (
                <div className="flex flex-wrap gap-2 text-xs">
                  {profilesQuery.data.map((bp) => (
                    <button
                      key={bp.id}
                      type="button"
                      onClick={() => {
                        setSelectedProfileId(bp.id);
                        setBirthDetails({
                          fullName: bp.fullName,
                          gender: bp.gender,
                          birthDate: bp.birthDate,
                          birthTime: bp.birthTime,
                          birthPlace: bp.birthPlace,
                          latitude: bp.latitude,
                          longitude: bp.longitude,
                          timezoneOffsetMinutes: bp.timezoneOffsetMinutes,
                        });
                      }}
                      className={`px-3 py-1 rounded-full border ${
                        selectedProfileId === bp.id
                          ? 'bg-[#f7ee7a] text-[#1c1304] border-[#f7ee7a] font-bold'
                          : 'bg-[#150d01] border-[#3f301d] text-[#f7ee7a]'
                      }`}
                    >
                      Use {bp.fullName}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                label="Full Name"
                value={birthDetails.fullName}
                onChange={(e) => {
                  setSelectedProfileId('');
                  setBirthDetails((p) => ({ ...p, fullName: e.target.value }));
                }}
                required
              />
              <Select
                label="Gender"
                value={birthDetails.gender}
                onChange={(e) => {
                  setSelectedProfileId('');
                  setBirthDetails((p) => ({
                    ...p,
                    gender: e.target.value as 'MALE' | 'FEMALE' | 'OTHER',
                  }));
                }}
              >
                <option value="MALE">Male</option>
                <option value="FEMALE">Female</option>
                <option value="OTHER">Other</option>
              </Select>
              <Input
                label="Birth Date"
                type="date"
                value={birthDetails.birthDate}
                onChange={(e) => {
                  setSelectedProfileId('');
                  setBirthDetails((p) => ({ ...p, birthDate: e.target.value }));
                }}
                required
              />
              <Input
                label="Birth Time"
                type="time"
                disabled={unknownTime}
                value={unknownTime ? '12:00' : birthDetails.birthTime}
                onChange={(e) => {
                  setSelectedProfileId('');
                  setBirthDetails((p) => ({ ...p, birthTime: e.target.value }));
                }}
                required
              />
              <div className="sm:col-span-2">
                <CityCoordinatePicker
                  label="Place of Birth"
                  city={birthDetails.birthPlace}
                  latitude={birthDetails.latitude}
                  longitude={birthDetails.longitude}
                  timezoneOffsetMinutes={birthDetails.timezoneOffsetMinutes}
                  onChange={(coords) => {
                    setSelectedProfileId('');
                    setBirthDetails((p) => ({ ...p, ...coords }));
                  }}
                />
              </div>
              <div className="sm:col-span-2">
                <label className="inline-flex items-center gap-2 text-xs text-[#c5b49d] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={unknownTime}
                    onChange={(e) => setUnknownTime(e.target.checked)}
                    className="rounded border-[#3f301d]"
                  />
                  <span>I do not know my exact time of birth (use Prashna noon chart)</span>
                </label>
              </div>
              <div className="sm:col-span-2">
                <Textarea
                  label="Specific Question / Context for Acharya (Optional)"
                  placeholder="Briefly mention key dates or life questions..."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                />
              </div>
            </div>
          </Card>
        </div>

        {/* Right Summary Panel */}
        <div className="lg:col-span-4">
          <Card elevated className="sticky top-32 space-y-5">
            <div className="flex items-center gap-3 pb-4 border-b border-outline-variant/50">
              <img
                src="/images/acharya-meditation-thumb.png"
                alt={astro.displayName}
                className="w-12 h-12 rounded-xl object-cover"
              />
              <div>
                <h3 className="font-headline-md text-title text-white">{astro.displayName}</h3>
                <span className="text-body-sm text-[#5edf7e]">
                  ● Ready for {format} ({formatInrFromPaise(activeFormat.ratePaise)}/min)
                </span>
              </div>
            </div>

            <div className="space-y-2.5 text-body-sm">
              <div className="flex justify-between">
                <span className="text-[#c5b49d]">Format</span>
                <span className="text-white font-semibold">{activeFormat.title}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#c5b49d]">Topic</span>
                <span className="text-white font-semibold text-right">{topic}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#c5b49d]">Timing</span>
                <span className="text-white font-semibold text-right">
                  {isInstant
                    ? 'Instant Sanctuary'
                    : selectedSlot
                      ? `${formatIstDateLabel(selectedDate)} • ${formatSlotTimeLocal(selectedSlot)}`
                      : `${formatIstDateLabel(selectedDate)} (IST)`}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#c5b49d]">5-Min Initial Hold</span>
                <span className="text-[#f7ee7a] font-bold">
                  {isFreeTrialEligible ? '₹0 (First Chat FREE)' : formatInrFromPaise(minimumHoldPaise)}
                </span>
              </div>
              {user ? (
                <div className="flex justify-between pt-2 border-t border-[#3f301d]">
                  <span className="text-[#c5b49d]">Wallet Balance</span>
                  <span className={insufficientBalance ? 'text-error font-bold' : 'text-[#5edf7e] font-bold'}>
                    {formatInrFromPaise(walletBalancePaise)}
                  </span>
                </div>
              ) : null}
            </div>

            {insufficientBalance ? (
              <div className="rounded-xl bg-[#281b0a] border border-[#f08a2c]/60 p-3 text-xs text-[#ffb780] space-y-2">
                <div>
                  Minimum {formatInrFromPaise(minimumHoldPaise)} wallet hold required for 5 minutes
                  of {format}.
                </div>
                <Link href="/wallet" className="text-[#f7ee7a] font-bold underline inline-block">
                  Quick Recharge Wallet →
                </Link>
              </div>
            ) : null}

            {error ? (
              <div className="rounded-xl bg-error-container/60 border border-error/40 p-3 text-body-sm text-on-error-container">
                {error}
              </div>
            ) : null}

            {paused && <p role="status">{notice}</p>}
            <Button
              type="submit"
              shimmer
              className="w-full"
              isLoading={submitting}
              disabled={paused || insufficientBalance}
            >
              {user ? 'Confirm & Start Consultation →' : 'Sign In to Confirm Booking →'}
            </Button>
            <p className="text-xs text-center text-[#c5b49d]">
              UPI • Cards • Netbanking • 100% Refund Assurance on unconsumed minutes.
            </p>
          </Card>
        </div>
      </form>
    </div>
  );
}

export default function BookConsultationPage() {
  return (
    <PublicShell>
      <Suspense fallback={<LoadingState label="Preparing consultation sanctuary..." />}>
        <BookConsultationContent />
      </Suspense>
    </PublicShell>
  );
}
