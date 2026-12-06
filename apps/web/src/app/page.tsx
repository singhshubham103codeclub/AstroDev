'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { MaterialIcon } from '@astrodev/ui';
import { PublicShell } from '@/components/layout/PublicShell';

const TOPICS = [
  { icon: 'favorite', title: 'Love & Marriage', desc: 'Compatibility, Mangal Dosha & relationship timing', href: '/love-guidance' },
  { icon: 'work', title: 'Career & Finance', desc: 'Dasha job switches, business Muhurat & wealth yogas', href: '/book?topic=Career' },
  { icon: 'school', title: 'Education & Abroad', desc: '9th/12th house foreign settlement & exams', href: '/book?topic=Education' },
  { icon: 'spa', title: 'Vedic Remedies', desc: 'Authentic Mantras, Rudraksha & Anushthan Pooja', href: '/pooja' },
  { icon: 'home', title: 'Vastu & Property', desc: 'Griha Pravesh Muhurat & directional harmony', href: '/panchang' },
  { icon: 'auto_awesome', title: 'Kundli & Doshas', desc: 'Kaal Sarp, Sade Sati & Navamsha analysis', href: '/free-kundli' },
];

const SERVICES = [
  {
    badge: '₹21/min • First 5 Min FREE',
    title: '1-on-1 Live Vedic Chat',
    desc: 'Private encrypted sanctuary room with instant Lagna & Dasha reference.',
    href: '/book?format=CHAT',
    icon: 'chat',
  },
  {
    badge: '₹31/min • Direct Line',
    title: 'Sacred Audio Call',
    desc: 'Speak directly with Acharya Dev Sharma for urgent clarity and practical guidance.',
    href: '/book?format=AUDIO',
    icon: 'call',
  },
  {
    badge: '₹41/min • Chart Screen-Share',
    title: 'Live Video Consultation',
    desc: 'Face-to-face consultation with interactive D-1 & D-9 chart walkthrough.',
    href: '/book?format=VIDEO',
    icon: 'videocam',
  },
  {
    badge: '100% Free Ephemeris',
    title: 'Free Janam Kundli',
    desc: 'Lahiri Ayanamsa planetary coordinates, Vimshottari Dasha & downloadable PDF.',
    href: '/free-kundli',
    icon: 'description',
  },
  {
    badge: '36-Guna Ashtakoot',
    title: 'Kundli Matching',
    desc: 'Complete 8-Koota marriage compatibility, Nadi & Manglik screening.',
    href: '/kundli-matching',
    icon: 'diversity_1',
  },
  {
    badge: 'Varanasi Sankalp',
    title: 'Personal Vedic Pooja',
    desc: 'Maha Mrityunjaya Jaap, Navagraha Shanti & Rudrabhishek rituals.',
    href: '/pooja',
    icon: 'local_fire_department',
  },
];

const ZODIAC_QUICK = [
  { name: 'Aries', sanskrit: 'Mesha', summary: 'Mars energizes decisive initiatives before afternoon.' },
  { name: 'Taurus', sanskrit: 'Vrishabha', summary: 'Financial patience brings steady gains by evening.' },
  { name: 'Gemini', sanskrit: 'Mithuna', summary: 'Clear dialogue resolves lingering misunderstandings.' },
  { name: 'Cancer', sanskrit: 'Karka', summary: 'Focus on home harmony and quiet evening prayer.' },
  { name: 'Leo', sanskrit: 'Simha', summary: 'Leadership visibility rises; avoid ego friction.' },
  { name: 'Virgo', sanskrit: 'Kanya', summary: 'Precision in contracts and health routine pays off.' },
  { name: 'Libra', sanskrit: 'Tula', summary: 'Balanced partnerships and artistic clarity shine today.' },
  { name: 'Scorpio', sanskrit: 'Vrishchika', summary: 'Deep intuition uncovers hidden career opportunities.' },
  { name: 'Sagittarius', sanskrit: 'Dhanu', summary: 'Mentor advice opens doors for long-term study.' },
  { name: 'Capricorn', sanskrit: 'Makara', summary: 'Disciplined execution yields recognition from elders.' },
  { name: 'Aquarius', sanskrit: 'Kumbha', summary: 'Collaborative networks spark innovative breakthroughs.' },
  { name: 'Pisces', sanskrit: 'Meena', summary: 'Spiritual grounding protects peace during transitions.' },
];

export default function LandingPage() {
  const [selectedSign, setSelectedSign] = useState(ZODIAC_QUICK[6]!);

  return (
    <PublicShell>
      <div className="max-w-[1440px] mx-auto px-4 md:px-8 py-6">
        {/* 1. HERO SECTION */}
        <section className="relative w-full rounded-3xl bg-gradient-to-b from-[#180f03] via-[#140c02] to-[#100901] border border-[#3f301d]/60 p-6 md:p-10 lg:p-14 mb-12 overflow-hidden shadow-[0_12px_48px_rgba(0,0,0,0.6)]">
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
                  Acharya Dev Sharma is Online Now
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
                    'First 5-minute chat with Acharya Dev Sharma is FREE',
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
                  Start Free Consultation
                </Link>
                <Link
                  href="/free-kundli"
                  className="h-12 px-7 rounded-full bg-[#241a09] border border-[#3f301d] text-[#f3e0c4] font-semibold text-label-md inline-flex items-center gap-2 hover:border-[#f08a2c]/60 transition-colors"
                >
                  <MaterialIcon name="auto_awesome" className="text-[20px] text-[#f08a2c]" />
                  Generate Free Kundli
                </Link>
              </div>
            </div>

            <div className="lg:col-span-5">
              <div className="rounded-2xl bg-[#1f1506]/95 border border-[#3f301d] p-6 shadow-2xl space-y-5">
                <div className="flex items-center gap-4">
                  <img
                    src="/images/acharya-meditation-thumb.png"
                    alt="Acharya Dev Sharma"
                    className="w-20 h-20 rounded-2xl object-cover ring-2 ring-[#f7ee7a]/40"
                  />
                  <div>
                    <div className="flex items-center gap-1.5">
                      <h2 className="font-headline-md text-headline-md text-white">
                        Acharya Dev Sharma
                      </h2>
                      <MaterialIcon name="verified" filled className="text-[#5edf7e] text-[18px]" />
                    </div>
                    <p className="text-body-sm text-[#c5b49d]">
                      Vedic Jyotish • Navamsha • Prashna
                    </p>
                    <p className="text-label-sm text-[#f7ee7a] mt-1">
                      18+ Years • 12,480+ Consultations • 4.9 ★
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-3 text-center">
                  {[
                    { label: 'Chat', rate: '₹21/min', href: '/book?format=CHAT' },
                    { label: 'Audio', rate: '₹31/min', href: '/book?format=AUDIO' },
                    { label: 'Video', rate: '₹41/min', href: '/book?format=VIDEO' },
                  ].map((tier) => (
                    <Link
                      key={tier.label}
                      href={tier.href}
                      className="rounded-xl bg-[#150d01] border border-[#3f301d] p-3 hover:border-[#f7ee7a]/60 transition-colors"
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

        {/* 2. TOPICS I CAN HELP YOU WITH */}
        <section className="mb-14">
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
                <div>
                  <h3 className="font-headline-md text-title text-white">{t.title}</h3>
                  <p className="text-body-sm text-[#c5b49d] mt-1">{t.desc}</p>
                </div>
              </Link>
            ))}
          </div>
        </section>

        {/* 3. COMPREHENSIVE SERVICES */}
        <section className="mb-14">
          <div className="mb-6">
            <span className="text-label-sm uppercase tracking-widest text-[#f08a2c]">
              Sacred Offerings
            </span>
            <h2 className="font-headline-lg text-headline-lg text-white mt-1">
              Our Comprehensive Services
            </h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {SERVICES.map((svc) => (
              <Link
                key={svc.title}
                href={svc.href}
                className="rounded-2xl bg-[#1f1506] border border-[#3f301d] p-6 card-lift flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="px-3 py-1 rounded-full bg-[#281b0a] border border-[#3f301d] text-label-sm text-[#f7ee7a]">
                      {svc.badge}
                    </span>
                    <MaterialIcon name={svc.icon} className="text-[#f08a2c] text-[22px]" />
                  </div>
                  <h3 className="font-headline-md text-headline-md text-white">{svc.title}</h3>
                  <p className="text-body-sm text-[#c5b49d]">{svc.desc}</p>
                </div>
                <span className="text-label-md text-[#f7ee7a] inline-flex items-center gap-1">
                  Proceed <MaterialIcon name="arrow_forward" className="text-[16px]" />
                </span>
              </Link>
            ))}
          </div>
        </section>

        {/* 4. DAILY HOROSCOPE PREVIEW */}
        <section className="mb-14 rounded-3xl bg-[#191004] border border-[#3f301d] p-6 md:p-10">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 mb-6">
            <div>
              <h2 className="font-headline-lg text-headline-lg text-white">
                Your Daily Horoscope Reading
              </h2>
              <p className="text-body-md text-[#c5b49d]">
                Select your Janam Rashi or Lagna sign for today’s Vedic planetary transit overview.
              </p>
            </div>
            <Link
              href={`/horoscope?sign=${selectedSign.name}`}
              className="px-5 py-2.5 rounded-full bg-[#f7ee7a] text-[#1c1304] font-bold text-label-md w-fit"
            >
              Read Full {selectedSign.name} Transit
            </Link>
          </div>
          <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-12 gap-2.5 mb-6">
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
          <div className="rounded-2xl bg-[#150d01] border border-[#3f301d] p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div>
              <span className="text-label-sm text-[#f08a2c] uppercase">
                {selectedSign.name} ({selectedSign.sanskrit}) • Today
              </span>
              <p className="text-body-lg text-white mt-1">{selectedSign.summary}</p>
            </div>
            <Link href="/panchang" className="text-label-md text-[#5edf7e] whitespace-nowrap hover:underline">
              Check Shubh Muhurat →
            </Link>
          </div>
        </section>

        {/* 5. HOW YOUR CONSULTATION WORKS */}
        <section className="mb-8">
          <h2 className="font-headline-lg text-headline-lg text-white mb-6 text-center">
            How Your Consultation Works
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {[
              {
                step: '01',
                title: 'Share Birth Details & Topic',
                desc: 'Enter date, time, and city of birth. Our engine computes exact Lahiri coordinates.',
              },
              {
                step: '02',
                title: 'Choose Format or Schedule',
                desc: 'Connect instantly on encrypted Chat, Audio, or Video — or book an upcoming IST slot.',
              },
              {
                step: '03',
                title: 'Receive Remedies & Archives',
                desc: 'Every session saves your chart insights, prescribed Mantras, and transparent billing.',
              },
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
      </div>
    </PublicShell>
  );
}
