'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { Badge, Button, Card, Input, MaterialIcon, Select } from '@astrodev/ui';
import { ConsultationFormat } from '@astrodev/types';
import { PublicShell } from '@/components/layout/PublicShell';
import { apiRequest } from '@/lib/api';
import { useAuthStore } from '@/store/auth.store';

const TOPICS = [
  'Marriage & Compatibility',
  'Love & Relationship',
  'Career & Job Change',
  'Business & Finance',
  'Health & Dosha Remedies',
  'Education & Abroad',
];

const FORMATS = [
  {
    value: ConsultationFormat.CHAT,
    slug: 'chat-consultation',
    title: 'Live Chat Sanctuary',
    rate: '₹21/min',
    desc: 'Instant text consultation with real-time Lagna chart sharing.',
    icon: 'chat',
  },
  {
    value: ConsultationFormat.AUDIO,
    slug: 'audio-consultation',
    title: 'Sacred Audio Call',
    rate: '₹31/min',
    desc: 'Encrypted voice consultation with Acharya Dev Sharma.',
    icon: 'call',
  },
  {
    value: ConsultationFormat.VIDEO,
    slug: 'video-consultation',
    title: 'Video Kundli Suite',
    rate: '₹41/min',
    desc: 'Face-to-face video session with shared D-1 & D-9 charts.',
    icon: 'videocam',
  },
];

export default function BookConsultationPage() {
  const router = useRouter();
  const { accessToken, user } = useAuthStore();

  const [format, setFormat] = useState<ConsultationFormat>(ConsultationFormat.CHAT);
  const [topic, setTopic] = useState(TOPICS[0]!);
  const [isInstant, setIsInstant] = useState(true);
  const [selectedDate, setSelectedDate] = useState(new Date().toISOString().slice(0, 10));
  const [selectedSlot, setSelectedSlot] = useState<string>('');
  const [birthDetails, setBirthDetails] = useState({
    fullName: user?.fullName ?? 'Rahul Sharma',
    gender: 'MALE' as const,
    birthDate: '1994-08-14',
    birthTime: '16:25',
    birthPlace: 'Varanasi, India',
  });
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const slotsQuery = useQuery({
    queryKey: ['astrologer-slots', selectedDate],
    queryFn: () =>
      apiRequest<{ slots: Array<{ slotStartIso: string; labelIst: string; available: boolean }> }>(
        `/astrologers/acharya-dev-sharma/slots?date=${selectedDate}`,
      ),
    enabled: !isInstant,
  });

  async function handleConfirmBooking(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!accessToken) {
      router.push('/login');
      return;
    }

    const fmtConfig = FORMATS.find((f) => f.value === format)!;
    setSubmitting(true);
    try {
      const booking = await apiRequest<{
        id: string;
        session?: { id: string } | null;
      }>('/bookings', {
        method: 'POST',
        token: accessToken,
        body: JSON.stringify({
          serviceId: fmtConfig.slug,
          format,
          topic,
          isInstant,
          ...(!isInstant && selectedSlot ? { slotStartIso: selectedSlot } : {}),
          birthDetails: {
            label: 'Consultation Subject',
            ...birthDetails,
            latitude: 25.3176,
            longitude: 82.9739,
            timezoneOffsetMinutes: 330,
          },
          idempotencyKey: `book_${Date.now()}`,
        }),
      });

      const sessionId = booking.session?.id ?? booking.id;
      router.push(
        format === ConsultationFormat.CHAT
          ? `/consultation/${sessionId}`
          : `/consultation/${sessionId}/call`,
      );
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <PublicShell>
      <div className="max-w-6xl mx-auto px-4 md:px-8 py-8 space-y-8">
        <div className="space-y-2">
          <Badge tone="gold">Acharya Dev Sharma • Online Now</Badge>
          <h1 className="font-display text-display-mobile md:text-display text-white">
            Book Your Consultation
          </h1>
          <p className="text-body-lg text-[#c5b49d]">
            Select your preferred consultation mode, primary life question, and birth coordinates.
          </p>
        </div>

        <form onSubmit={handleConfirmBooking} className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          <div className="lg:col-span-8 space-y-6">
            {/* 1. Consultation Format */}
            <Card>
              <h2 className="font-headline-md text-headline-md text-white mb-4">
                Choose Consultation Format
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {FORMATS.map((f) => {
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
                        <span className="text-label-sm font-bold text-[#f08a2c]">{f.rate}</span>
                      </div>
                      <div className="font-headline-md text-title text-white">{f.title}</div>
                      <p className="text-body-sm text-[#c5b49d] mt-1">{f.desc}</p>
                    </button>
                  );
                })}
              </div>
            </Card>

            {/* 2. Primary Topic */}
            <Card>
              <h2 className="font-headline-md text-headline-md text-white mb-4">
                Select Primary Consultation Topic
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
                Instant Connection or Schedule Slot
              </h2>
              <div className="flex gap-3 mb-5">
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
                  <Input
                    label="Select Date"
                    type="date"
                    value={selectedDate}
                    onChange={(e) => setSelectedDate(e.target.value)}
                  />
                  <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-2">
                    {(slotsQuery.data?.slots ?? []).slice(0, 12).map((s) => (
                      <button
                        key={s.slotStartIso}
                        type="button"
                        disabled={!s.available}
                        onClick={() => setSelectedSlot(s.slotStartIso)}
                        className={`py-2 px-2 rounded-lg text-xs border transition-colors ${
                          selectedSlot === s.slotStartIso
                            ? 'bg-[#f7ee7a] text-[#1c1304] border-[#f7ee7a] font-bold'
                            : s.available
                              ? 'bg-[#150d01] border-[#3f301d] text-[#f3e0c4] hover:border-[#f08a2c]'
                              : 'bg-[#150d01]/40 border-[#3f301d]/40 text-[#7e6c55] line-through cursor-not-allowed'
                        }`}
                      >
                        {s.labelIst}
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}
            </Card>

            {/* 4. Birth Details */}
            <Card>
              <h2 className="font-headline-md text-headline-md text-white mb-4">
                Enter Birth Details
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Input
                  label="Full Name"
                  value={birthDetails.fullName}
                  onChange={(e) => setBirthDetails((p) => ({ ...p, fullName: e.target.value }))}
                  required
                />
                <Select
                  label="Gender"
                  value={birthDetails.gender}
                  onChange={(e) =>
                    setBirthDetails((p) => ({ ...p, gender: e.target.value as 'MALE' }))
                  }
                >
                  <option value="MALE">Male</option>
                  <option value="FEMALE">Female</option>
                  <option value="OTHER">Other</option>
                </Select>
                <Input
                  label="Birth Date"
                  type="date"
                  value={birthDetails.birthDate}
                  onChange={(e) => setBirthDetails((p) => ({ ...p, birthDate: e.target.value }))}
                  required
                />
                <Input
                  label="Birth Time"
                  type="time"
                  value={birthDetails.birthTime}
                  onChange={(e) => setBirthDetails((p) => ({ ...p, birthTime: e.target.value }))}
                  required
                />
                <div className="sm:col-span-2">
                  <Input
                    label="Place of Birth"
                    value={birthDetails.birthPlace}
                    onChange={(e) => setBirthDetails((p) => ({ ...p, birthPlace: e.target.value }))}
                    required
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
                  alt="Acharya Dev Sharma"
                  className="w-12 h-12 rounded-xl object-cover"
                />
                <div>
                  <h3 className="font-headline-md text-title text-white">Acharya Dev Sharma</h3>
                  <span className="text-body-sm text-[#5edf7e]">● Available for {format}</span>
                </div>
              </div>

              <div className="space-y-2 text-body-sm">
                <div className="flex justify-between">
                  <span className="text-[#c5b49d]">Format</span>
                  <span className="text-white font-semibold">{format}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#c5b49d]">Topic</span>
                  <span className="text-white font-semibold">{topic}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#c5b49d]">Timing</span>
                  <span className="text-white font-semibold">
                    {isInstant ? 'Instant Sanctuary' : selectedDate}
                  </span>
                </div>
              </div>

              {error ? (
                <div className="rounded-xl bg-error-container/60 border border-error/40 p-3 text-body-sm text-on-error-container">
                  {error}
                </div>
              ) : null}

              <Button type="submit" shimmer className="w-full" isLoading={submitting}>
                {user ? 'Confirm & Start Consultation' : 'Sign In to Confirm Booking'}
              </Button>
              <p className="text-xs text-center text-[#c5b49d]">
                First 5 minutes free for new seekers on Chat. Wallet is only charged for verified session minutes.
              </p>
            </Card>
          </div>
        </form>
      </div>
    </PublicShell>
  );
}
