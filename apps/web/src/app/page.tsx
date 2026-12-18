'use client';

import { usePlatform } from '@/components/PlatformConfig';
import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { MaterialIcon, ProgressBar } from '@astrodev/ui';
import { formatInrFromPaise } from '@astrodev/utils';
import { PublicShell } from '@/components/layout/PublicShell';
import {
  FALLBACK_ASTROLOGER,
  fetchHoroscope,
  fetchPrimaryAstrologer,
  fetchReviewsPage,
} from '@/services/astrology.service';

const QUICK_ACTIONS = [
  { icon: 'chat', title: 'Chat with Acharya Dev', sub: 'First 5 Min FREE', href: '/book?format=CHAT&instant=true' },
  { icon: 'call', title: 'Talk on Audio Call', sub: 'Direct HD Line', href: '/book?format=AUDIO' },
  { icon: 'nights_stay', title: 'Today’s Horoscope', sub: '12 Rashi Transits', href: '/horoscope' },
  { icon: 'auto_awesome', title: 'Free Janam Kundli', sub: 'D-1 & D-9 Ephemeris', href: '/free-kundli' },
];

const TOPICS = [
  { icon: 'favorite', title: 'Love & Relationships', count: '4,280+ sessions', desc: 'Compatibility, reconciliation timing & Shukra analysis', href: '/love-guidance' },
  { icon: 'diversity_1', title: 'Marriage & Kundli Matching', count: '6,120+ sessions', desc: '36-Guna Ashtakoot, Mangal Dosha & Navamsha matching', href: '/kundli-matching' },
  { icon: 'work', title: 'Career & Job Progression', count: '5,840+ sessions', desc: 'Dasha switches, promotion Muhurat & 10th house strength', href: '/book?topic=Career%20%26%20Job%20Change' },
  { icon: 'account_balance', title: 'Business & Wealth', count: '3,760+ sessions', desc: 'Partnership synastry, Dhana Yoga & investment timing', href: '/book?topic=Business%20%26%20Finance' },
  { icon: 'spa', title: 'Health & Family Peace', count: '2,480+ sessions', desc: 'Maha Mrityunjaya remedies, Vastu balance & peace', href: '/pooja' },
  { icon: 'school', title: 'Education & Abroad', count: '1,920+ sessions', desc: '9th/12th house foreign settlement & competitive exams', href: '/book?topic=Education%20%26%20Abroad' },
];

const SERVICES_12 = [
  { badge: 'Intuitive', title: 'Tarot Reading', desc: '3-Card, Celtic Cross & Career Clarity spreads.', href: '/tarot', icon: 'style' },
  { badge: '7th House', title: 'Love Guidance', desc: 'Compassionate Shukra & synastry counseling.', href: '/love-guidance', icon: 'favorite' },
  { badge: 'Daily Gochar', title: 'Daily Horoscope', desc: 'Sidereal Moon transits for all 12 Rashis.', href: '/horoscope', icon: 'brightness_5' },
  { badge: 'Free PDF', title: 'Free Janam Kundli', desc: 'Lahiri Ayanamsa D-1, D-9 & Vimshottari Dasha.', href: '/free-kundli', icon: 'auto_awesome' },
  { badge: 'Varanasi IST', title: 'Shubh Muhurat & Panchang', desc: 'Tithi, Nakshatra, Abhijit, Rahu Kaal & Choghadiya.', href: '/panchang', icon: 'sunny' },
  { badge: '36-Guna', title: 'Ashtakoot Matching', desc: 'Complete 8-Koota marriage compatibility check.', href: '/kundli-matching', icon: 'diversity_1' },
  { badge: 'Free Tool', title: 'Love Compatibility', desc: 'Vedic resonance & Mulank relationship meter.', href: '/love-calculator', icon: 'volunteer_activism' },
  { badge: '12 Calculators', title: 'Astrology Calculators', desc: 'Rashi, Nakshatra, Manglik, Sade Sati & Rudraksha.', href: '/calculators', icon: 'calculate' },
  { badge: 'Kashi Ritual', title: 'Book Vedic Pooja', desc: '1080p streamed Sankalp & Prasad courier.', href: '/pooja', icon: 'local_fire_department' },
  { badge: '₹21/min', title: '1-on-1 Live Chat', desc: 'Instant encrypted consultation with chart share.', href: '/book?format=CHAT', icon: 'chat' },
  { badge: '₹31/min', title: 'Private Voice Call', desc: 'Direct Opus HD audio line with Acharya Dev.', href: '/book?format=AUDIO', icon: 'call' },
  { badge: '₹41/min', title: 'Video Kundli Analysis', desc: 'Face-to-face screen-shared chart walkthrough.', href: '/book?format=VIDEO', icon: 'videocam' },
];

const ZODIAC_QUICK = [
  { name: 'Aries', sanskrit: 'Mesha' },
  { name: 'Taurus', sanskrit: 'Vrishabha' },
  { name: 'Gemini', sanskrit: 'Mithuna' },
  { name: 'Cancer', sanskrit: 'Karka' },
  { name: 'Leo', sanskrit: 'Simha' },
  { name: 'Virgo', sanskrit: 'Kanya' },
  { name: 'Libra', sanskrit: 'Tula' },
  { name: 'Scorpio', sanskrit: 'Vrishchika' },
  { name: 'Sagittarius', sanskrit: 'Dhanu' },
  { name: 'Capricorn', sanskrit: 'Makara' },
  { name: 'Aquarius', sanskrit: 'Kumbha' },
  { name: 'Pisces', sanskrit: 'Meena' },
];

const ACTIVITY_ITEMS = [
  'Amit from Mumbai booked Live Chat • 4m ago',
  'Priya from Delhi generated Janam Kundli • 6m ago',
  'Rohan from Bengaluru checked 36-Guna Match • 9m ago',
  'Meera from Pune booked Kashi Rudrabhishek • 12m ago',
];

const DEMO_CHAT_MESSAGES = [
  { sender: 'USER', text: 'Namaste Acharya ji, when does my career Saturn phase stabilize?' },
  { sender: 'ACHARYA', text: 'Namaste! Your 10th lord Jupiter enters Pushya aspect next month. Avoid impulsive job changes until Shukla Paksha.' },
  { sender: 'ACHARYA', text: 'Prescribed Remedy: Brihaspati Gayatri 108x on Thursday mornings.' },
];

const FAQS = [
  {
    q: 'How does the First Chat FREE work?',
    a: 'Eligible seekers can try up to 5 minutes of instant chat once. Continuing at the paid rate requires authorization.',
  },
  {
    q: 'Will I always speak directly with Acharya Dev Sharma?',
    a: 'Yes. AstroDev is a dedicated single-Acharya Vedic Sanctuary — there are no random marketplace call-center transfers.',
  },
  {
    q: 'How are Kundli and Panchang calculations computed?',
    a: 'All ephemeris coordinates follow Lahiri (Chitrapaksha) Ayanamsa with VSOP87/ELP2000 astronomical precision, keeping mathematical data strictly separate from remedies.',
  },
  {
    q: 'Are my birth details and chat transcripts private?',
    a: 'All consultations and birth coordinates are sealed inside your encrypted Sanctuary account and are never shared with third-party advertisers.',
  },
  {
    q: 'What if I am dissatisfied or disconnected mid-session?',
    a: 'Our double-entry ledger bills only verified active minutes and pauses immediately during network interruptions. A 1–2★ review alerts our moderation team.',
  },
];

export default function LandingPage() {
  const { offerTrial } = usePlatform();
  const [selectedSign, setSelectedSign] = useState(ZODIAC_QUICK[6]!);
  const [chatStep, setChatStep] = useState(2);

  const astrologerQuery = useQuery({
    queryKey: ['primary-astrologer'],
    queryFn: fetchPrimaryAstrologer,
  });

  const horoscopeQuery = useQuery({
    queryKey: ['landing-horoscope', selectedSign.name],
    queryFn: () => fetchHoroscope(`${selectedSign.name} (${selectedSign.sanskrit})`, 'DAILY'),
  });

  const reviewsQuery = useQuery({
    staleTime: 0,
    refetchOnWindowFocus: true,
    queryKey: ['public-reviews', { page: 1, limit: 3 }],
    queryFn: () => fetchReviewsPage({ page: 1, limit: 3 }),
  });

  useEffect(() => {
    const id = setInterval(() => {
      setChatStep((s) => (s >= DEMO_CHAT_MESSAGES.length ? 1 : s + 1));
    }, 3200);
    return () => clearInterval(id);
  }, []);

  const astro = astrologerQuery.data ?? FALLBACK_ASTROLOGER;
  const horoscope = horoscopeQuery.data;
  const reviews = reviewsQuery.data?.items ?? [];
  const summary = reviewsQuery.data?.summary;
  const avgPillar = horoscope
    ? Math.round((horoscope.loveScore + horoscope.careerScore + horoscope.healthScore) / 3)
    : 84;

  return (
    <PublicShell>
      <div className="max-w-[1440px] mx-auto px-4 md:px-8 py-6 space-y-14">
        {/* 1. HERO SECTION */}
        <section className="relative w-full rounded-3xl bg-gradient-to-b from-[#180f03] via-[#140c02] to-[#100901] border border-[#3f301d]/60 p-6 md:p-10 lg:p-14 overflow-hidden shadow-[0_12px_48px_rgba(0,0,0,0.6)]">
          <div className="absolute inset-0 pointer-events-none opacity-25">
            <div className="absolute w-2 h-2 rounded-full bg-white top-12 left-16 animate-twinkle-1" />
            <div className="absolute w-1.5 h-1.5 rounded-full bg-[#f7ee7a] top-28 left-1/3 animate-twinkle-2" />
            <div className="absolute w-2 h-2 rounded-full bg-[#f08a2c] top-1/2 left-8 animate-twinkle-1" />
          </div>

          <div className="absolute -right-24 -top-20 w-[520px] h-[520px] rounded-full border border-[#f08a2c]/20 pointer-events-none hidden md:flex items-center justify-center animate-mandala-spin">
            <div className="w-[390px] h-[390px] rounded-full border border-dashed border-[#f7ee7a]/25 flex items-center justify-center animate-mandala-reverse">
              <div className="w-[260px] h-[260px] rounded-full border border-[#f08a2c]/30" />
            </div>
          </div>

          <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-7 flex flex-col space-y-6">
              <div className="inline-flex items-center gap-3 px-4 py-1.5 rounded-full bg-[#241a09]/90 border border-[#4d381c] text-[#f3e0c4] text-label-md w-fit">
                <span className="relative flex h-2.5 w-2.5">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#5edf7e] opacity-75" />
                  <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-[#5edf7e]" />
                </span>
                <span className="font-medium text-white text-xs sm:text-sm">
                  {astro.isOnline
                    ? 'Acharya Dev Sharma is Online Now'
                    : 'Acharya Dev Sharma • Schedule Next IST Slot'}
                </span>
              </div>

              <div className="space-y-4">
                <h1 className="font-display text-4xl sm:text-5xl lg:text-[52px] font-extrabold text-white tracking-tight leading-[1.12]">
                  India’s most accurate <br className="hidden sm:block" />
                  <span className="text-[#f08a2c]">astrology platform</span>
                </h1>
                <p className="text-body-lg text-[#c5b49d] max-w-xl">
                  Direct 1-on-1 guidance from Varanasi’s revered Vedic Jyotish Acharya — no
                  marketplace middlemen, 100% private encrypted sanctuary.
                </p>

                <div className="space-y-2.5 pt-1 text-[#c5b49d] text-base">
                  {[
                    offerTrial ? 'First 5-minute instant chat with Acharya Dev Sharma is FREE' : 'Live one-on-one chat with Acharya Dev Sharma',
                    'True Lahiri Chitrapaksha Ayanamsa & Parashari Dasha calculations',
                    'Transparent per-minute Dakshina wallet with instant refund assurance',
                  ].map((bullet) => (
                    <div key={bullet} className="flex items-center gap-3">
                      <span className="w-5 h-5 rounded-full bg-[#f7ee7a] text-[#1c1304] flex items-center justify-center font-bold text-xs shrink-0">
                        ✓
                      </span>
                      <span className="text-white/90 text-body-md">{bullet}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-4 pt-2">
                <Link
                  href="/book?instant=true"
                  className="h-12 px-7 rounded-full bg-[#f7ee7a] text-[#1c1304] font-bold text-label-md inline-flex items-center gap-2 hover:brightness-105 transition-all shadow-[0_0_24px_rgba(247,238,122,0.35)] btn-shimmer"
                >
                  <MaterialIcon name="chat" className="text-[20px]" />
                  {offerTrial ? 'Start Free Consultation' : 'Book a Consultation'}
                </Link>
                <Link
                  href="/free-kundli"
                  className="h-12 px-7 rounded-full bg-[#241a09] border border-[#3f301d] text-[#f3e0c4] font-semibold text-label-md inline-flex items-center gap-2 hover:border-[#f08a2c]/60 transition-colors"
                >
                  <MaterialIcon name="auto_awesome" className="text-[20px] text-[#f08a2c]" />
                  Generate Free Kundli
                </Link>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
                {[
                  { val: `${astro.totalConsultations.toLocaleString('en-IN')}+`, label: 'Consultations' },
                  { val: `${astro.experienceYears}+ Years`, label: 'Kashi Lineage' },
                  { val: summary?.averageRating ? `${summary.averageRating.toFixed(1)} ★` : '—', label: 'Average Rating' },
                  { val: summary?.totalCount.toLocaleString('en-IN') ?? '—', label: 'Published Reviews' },
                ].map((stat) => (
                  <div
                    key={stat.label}
                    className="rounded-xl bg-[#150d01]/90 border border-[#3f301d]/70 px-3 py-2.5"
                  >
                    <div className="font-headline-md text-title text-[#f7ee7a] font-bold">
                      {stat.val}
                    </div>
                    <div className="text-[11px] text-[#c5b49d]">{stat.label}</div>
                  </div>
                ))}
              </div>
            </div>

            <div className="lg:col-span-5 flex flex-col items-center gap-5">
              <div className="w-52 sm:w-64 h-64 sm:h-72 rounded-full border-4 border-[#f7ee7a] p-1.5 bg-[#150d01] shadow-[0_0_40px_rgba(247,238,122,0.2)] animate-float">
                <img
                  src="/images/acharya-meditation-thumb.png"
                  alt="Acharya Dev Sharma"
                  className="w-full h-full rounded-full object-cover"
                />
              </div>

              <div className="w-full rounded-2xl bg-[#1f1506]/95 border border-[#3f301d] p-5 shadow-2xl space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="flex items-center gap-1.5">
                      <h2 className="font-headline-md text-headline-md text-white">
                        {astro.displayName}
                      </h2>
                      <MaterialIcon name="verified" filled className="text-[#5edf7e] text-[18px]" />
                    </div>
                    <p className="text-body-sm text-[#c5b49d]">{astro.title}</p>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2.5 text-center">
                  {[
                    { label: 'Chat', rate: `${formatInrFromPaise(astro.chatRatePaisePerMin)}/m`, href: '/book?format=CHAT' },
                    { label: 'Audio', rate: `${formatInrFromPaise(astro.audioRatePaisePerMin)}/m`, href: '/book?format=AUDIO' },
                    { label: 'Video', rate: `${formatInrFromPaise(astro.videoRatePaisePerMin)}/m`, href: '/book?format=VIDEO' },
                  ].map((tier) => (
                    <Link
                      key={tier.label}
                      href={tier.href}
                      className="rounded-xl bg-[#150d01] border border-[#3f301d] p-2.5 hover:border-[#f7ee7a]/60 transition-colors"
                    >
                      <div className="text-label-sm text-[#c5b49d]">{tier.label}</div>
                      <div className="font-headline-md text-title text-[#f7ee7a] mt-0.5">
                        {tier.rate}
                      </div>
                    </Link>
                  ))}
                </div>

                <Link
                  href="/astrologer"
                  className="block text-center text-body-sm text-[#f08a2c] hover:underline"
                >
                  View Acharya’s Full Lineage & Credentials →
                </Link>
              </div>
            </div>
          </div>
        </section>

        {/* LIVE ACTIVITY TICKER */}
        <section className="rounded-2xl bg-[#191004] border border-[#3f301d]/70 px-4 py-3 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-[#c5b49d]">
            <span className="inline-flex items-center gap-2 text-[#5edf7e] font-semibold">
              <span className="w-2 h-2 rounded-full bg-[#5edf7e] animate-pulse" />
              Live Sanctuary Activity
            </span>
            <div className="flex flex-wrap items-center gap-4">
              {ACTIVITY_ITEMS.map((item) => (
                <span key={item} className="text-[#f3e0c4]">
                  • {item}
                </span>
              ))}
            </div>
          </div>
        </section>

        {/* 4 QUICK ACTION CARDS */}
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {QUICK_ACTIONS.map((qa) => (
            <Link
              key={qa.title}
              href={qa.href}
              className="rounded-2xl bg-[#1f1506] border border-[#3f301d] p-5 card-lift flex items-center gap-4"
            >
              <div className="w-12 h-12 rounded-xl bg-[#281b0a] border border-[#f7ee7a]/30 flex items-center justify-center text-[#f7ee7a] shrink-0">
                <MaterialIcon name={qa.icon} className="text-[24px]" />
              </div>
              <div>
                <div className="font-headline-md text-title text-white">{qa.title}</div>
                <div className="text-xs text-[#f08a2c] font-semibold">{qa.icon === 'chat' && !offerTrial ? 'Private chat' : qa.sub}</div>
              </div>
            </Link>
          ))}
        </section>

        {/* 2. TOPICS I CAN HELP YOU WITH */}
        <section>
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-6">
            <div>
              <span className="text-label-sm uppercase tracking-widest text-[#f08a2c]">
                Personal Life Guidance
              </span>
              <h2 className="font-headline-lg text-headline-lg text-white mt-1">
                Topics I Can Help You With
              </h2>
            </div>
            <Link href="/book" className="text-label-md text-[#f7ee7a] hover:underline">
              Explore all consultation topics →
            </Link>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {TOPICS.map((t) => (
              <Link
                key={t.title}
                href={t.href}
                className="rounded-2xl bg-[#191004] border border-[#3f301d] p-6 card-lift flex items-start gap-4"
              >
                <div className="w-12 h-12 rounded-xl bg-[#281b0a] border border-[#3f301d] flex items-center justify-center text-[#f7ee7a] shrink-0">
                  <MaterialIcon name={t.icon} className="text-[24px]" />
                </div>
                <div className="space-y-1">
                  <div className="text-[11px] font-semibold text-[#5edf7e]">{t.count}</div>
                  <h3 className="font-headline-md text-title text-white">{t.title}</h3>
                  <p className="text-body-sm text-[#c5b49d]">{t.desc}</p>
                </div>
              </Link>
            ))}
          </div>
        </section>

        {/* 3. COMPREHENSIVE 12 SERVICES GRID */}
        <section>
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
            <div>
              <span className="text-label-sm uppercase tracking-widest text-[#f08a2c]">
                Sacred Offerings
              </span>
              <h2 className="font-headline-lg text-headline-lg text-white mt-1">
                Our Comprehensive Services
              </h2>
            </div>
            <Link href="/services" className="text-label-md text-[#f7ee7a] hover:underline">
              View full 15-service catalog →
            </Link>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {SERVICES_12.map((svc) => (
              <Link
                key={svc.title}
                href={svc.href}
                className="rounded-2xl bg-[#1f1506] border border-[#3f301d] p-5 card-lift flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="px-3 py-1 rounded-full bg-[#281b0a] border border-[#3f301d] text-[11px] font-semibold text-[#f7ee7a]">
                      {svc.badge}
                    </span>
                    <MaterialIcon name={svc.icon} className="text-[#f08a2c] text-[22px]" />
                  </div>
                  <h3 className="font-headline-md text-title text-white">{svc.title}</h3>
                  <p className="text-body-sm text-[#c5b49d]">{svc.desc}</p>
                </div>
                <span className="text-label-md text-[#f7ee7a] inline-flex items-center gap-1">
                  Proceed <MaterialIcon name="arrow_forward" className="text-[16px]" />
                </span>
              </Link>
            ))}
          </div>
        </section>

        {/* 4. DAILY HOROSCOPE INTERACTIVE WIDGET */}
        <section className="rounded-3xl bg-[#191004] border border-[#3f301d] p-6 md:p-10 space-y-6">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div>
              <h2 className="font-headline-lg text-headline-lg text-white">
                Your Daily Horoscope Reading
              </h2>
              <p className="text-body-md text-[#c5b49d]">
                Select your Janam Rashi or Lagna sign for today’s Vedic planetary transit overview.
              </p>
            </div>
            <Link
              href={`/horoscope?sign=${encodeURIComponent(selectedSign.name)}`}
              className="px-5 py-2.5 rounded-full bg-[#f7ee7a] text-[#1c1304] font-bold text-label-md w-fit"
            >
              Read Full {selectedSign.name} Transit
            </Link>
          </div>

          <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-12 gap-2.5">
            {ZODIAC_QUICK.map((z) => {
              const active = z.name === selectedSign.name;
              return (
                <button
                  key={z.name}
                  type="button"
                  onClick={() => setSelectedSign(z)}
                  className={
                    active
                      ? 'rounded-xl py-2.5 px-2 bg-[#f7ee7a] text-[#1c1304] font-bold text-xs text-center transition-all'
                      : 'rounded-xl py-2.5 px-2 bg-[#150d01] border border-[#3f301d] text-[#c5b49d] hover:text-white text-xs text-center transition-all'
                  }
                >
                  <div>{z.name}</div>
                  <div className="text-[10px] opacity-80">{z.sanskrit}</div>
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 rounded-2xl bg-[#150d01] border border-[#3f301d] p-6">
            <div className="lg:col-span-7 space-y-3">
              <div className="flex flex-wrap items-center gap-3">
                <span className="text-label-sm text-[#f08a2c] uppercase font-bold">
                  {selectedSign.name} ({selectedSign.sanskrit}) • Today’s Transit
                </span>
                <span className="text-xs px-2.5 py-0.5 rounded-full bg-[#281b0a] text-[#5edf7e]">
                  {avgPillar}% Auspicious
                </span>
              </div>
              <p className="text-body-lg text-white leading-relaxed">
                {horoscope?.prediction ??
                  `Harmonious Moon-Jupiter alignment supports clarity in commitments and calm family dialogue for ${selectedSign.name} today.`}
              </p>
              <div className="flex flex-wrap gap-4 pt-2 text-xs text-[#c5b49d]">
                <span>
                  Lucky Color:{' '}
                  <strong className="text-[#f7ee7a]">
                    {horoscope?.luckyColor ?? 'Ivory White'}
                  </strong>
                </span>
                <span>
                  Lucky Number:{' '}
                  <strong className="text-[#f7ee7a]">{horoscope?.luckyNumber ?? 7}</strong>
                </span>
                <Link href="/panchang" className="text-[#5edf7e] hover:underline ml-auto">
                  Check Today’s Shubh Muhurat →
                </Link>
              </div>
            </div>
            <div className="lg:col-span-5 space-y-3">
              <ProgressBar
                label="Love & Relationships"
                value={horoscope?.loveScore ?? 85}
                barClassName="bg-[#f08a2c]"
              />
              <ProgressBar
                label="Career & Wealth"
                value={horoscope?.careerScore ?? 90}
                barClassName="bg-[#f7ee7a]"
              />
              <ProgressBar
                label="Health & Vitality"
                value={horoscope?.healthScore ?? 78}
                barClassName="bg-[#5edf7e]"
              />
            </div>
          </div>
        </section>

        {/* 5. REAL PEOPLE. REAL SOLACE. + INTERACTIVE PHONE SANCTUARY PREVIEW */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-7 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <span className="text-label-sm uppercase tracking-widest text-[#f08a2c]">
                  Customer Feedback {summary?.averageRating ? `• ${summary.averageRating.toFixed(1)} ★` : ''}
                </span>
                <h2 className="font-headline-lg text-headline-lg text-white mt-1">
                  Real People. Real Solace.
                </h2>
              </div>
              <Link href="/reviews" className="text-label-md text-[#f7ee7a] hover:underline">
                Read all reviews →
              </Link>
            </div>
            <div className="space-y-4">
              {reviewsQuery.isError ? <p>Reviews are unavailable.</p> : reviewsQuery.isLoading ? <p>Loading reviews…</p> : !reviews.length ? <p>No published reviews yet.</p> : null}
              {reviews.map((r) => (
                <div
                  key={r.id}
                  className="rounded-2xl bg-[#191004] border border-[#3f301d] p-5 space-y-2"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[#f08a2c] font-semibold">{r.topic}</span>
                    <span className="text-[#f7ee7a] font-bold">{'★'.repeat(r.rating)}</span>
                  </div>
                  <p className="text-body-md text-[#f3e0c4]">“{r.comment}”</p>
                  <div className="text-xs text-[#c5b49d]">
                    — {r.isVerified ? 'Verified consultation' : 'Customer feedback'}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-5 rounded-3xl bg-[#191004] border border-[#3f301d] p-6 space-y-5">
            <div className="space-y-1">
              <span className="text-label-sm text-[#5edf7e] uppercase">
                Live Encrypted Sanctuary Preview
              </span>
              <h3 className="font-headline-md text-headline-md text-white">
                Vedic Wisdom, Right in Your Pocket
              </h3>
            </div>
            <div className="rounded-2xl bg-[#0e0801] border border-[#3f301d] p-4 space-y-3 min-h-[240px] flex flex-col justify-between">
              <div className="flex items-center justify-between border-b border-[#3f301d]/60 pb-2.5">
                <div className="flex items-center gap-2">
                  <img
                    src="/images/acharya-meditation-thumb.png"
                    alt="Acharya"
                    className="w-7 h-7 rounded-full object-cover"
                  />
                  <span className="text-xs font-bold text-white">Acharya Dev Sharma</span>
                </div>
                <span className="text-[11px] text-[#5edf7e]">● Encrypted</span>
              </div>
              <div className="space-y-2.5 flex-1">
                {DEMO_CHAT_MESSAGES.slice(0, chatStep).map((m, idx) => (
                  <div
                    key={idx}
                    className={`flex ${m.sender === 'ACHARYA' ? 'justify-start' : 'justify-end'}`}
                  >
                    <div
                      className={`max-w-[85%] rounded-xl px-3 py-2 text-xs ${
                        m.sender === 'ACHARYA'
                          ? 'bg-[#281b0a] text-[#f3e0c4]'
                          : 'bg-[#f7ee7a] text-[#1c1304] font-semibold'
                      }`}
                    >
                      {m.text}
                    </div>
                  </div>
                ))}
              </div>
              <Link
                href="/book?instant=true"
                className="w-full py-2 rounded-full bg-[#f7ee7a] text-[#1c1304] text-center text-xs font-bold hover:brightness-105"
              >
                {offerTrial ? 'Try 5-Minute Free Chat Now →' : 'Explore Consultations →'}
              </Link>
            </div>
          </div>
        </section>

        {/* 6. PRESS STRIP */}
        <section className="rounded-2xl bg-[#150d01] border border-[#3f301d]/60 px-6 py-5 flex flex-wrap items-center justify-between gap-6">
          <span className="text-xs uppercase tracking-widest text-[#7e6c55] font-semibold">
            Featured & Recognized By
          </span>
          <div className="flex flex-wrap items-center gap-6 text-sm font-headline-md text-[#c5b49d]">
            {['Times of India', 'Hindustan Times', 'The Economic Times', 'Outlook India', 'Zee News', 'LiveMint'].map(
              (pub) => (
                <span key={pub} className="opacity-80 hover:opacity-100 transition-opacity">
                  {pub}
                </span>
              ),
            )}
          </div>
        </section>

        {/* 7. HOW YOUR CONSULTATION WORKS (4 STEPS) */}
        <section>
          <h2 className="font-headline-lg text-headline-lg text-white mb-6 text-center">
            How Your Consultation Works
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {[
              { step: '01', title: 'Sign In via OTP', desc: 'Verify in seconds with mobile OTP or password — no spam calls.' },
              { step: '02', title: 'Share Birth Details', desc: 'Enter date, time & place of birth for exact Lahiri D-1 & D-9 charts.' },
              { step: '03', title: 'Choose Chat, Call or Video', desc: 'Connect instantaneously or book an upcoming IST slot.' },
              { step: '04', title: 'Guidance & Remedies', desc: 'Receive written Mantras, chart PDFs & transparent ledger billing.' },
            ].map((item) => (
              <div
                key={item.step}
                className="rounded-2xl bg-[#191004] border border-[#3f301d] p-6 space-y-2"
              >
                <span className="font-display text-headline-lg text-[#f08a2c]">{item.step}</span>
                <h3 className="font-headline-md text-title text-white">{item.title}</h3>
                <p className="text-body-sm text-[#c5b49d]">{item.desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* 8. FAQ ACCORDION */}
        <section className="max-w-4xl mx-auto space-y-4">
          <h2 className="font-headline-lg text-headline-lg text-white text-center mb-4">
            Common Sanctuary Questions
          </h2>
          {FAQS.slice(offerTrial ? 0 : 1).map((faq, idx) => (
            <details
              key={faq.q}
              open={idx === 0}
              className="group rounded-2xl bg-[#191004] border border-[#3f301d] p-5"
            >
              <summary className="cursor-pointer list-none flex items-center justify-between gap-4 font-headline-md text-title text-[#f7ee7a]">
                <span>{faq.q}</span>
                <MaterialIcon name="expand_more" className="text-[#c5b49d] group-open:rotate-180 transition-transform" />
              </summary>
              <p className="text-body-md text-[#c5b49d] mt-3">{faq.a}</p>
            </details>
          ))}
        </section>
      </div>
    </PublicShell>
  );
}
