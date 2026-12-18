'use client';

import { TrialText } from '@/components/PlatformConfig';
import React, { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { Badge, Button, Card, LoadingState, ProgressBar } from '@astrodev/ui';
import { ZODIAC_SIGNS } from '@astrodev/utils';
import { PublicShell } from '@/components/layout/PublicShell';
import { fetchHoroscope } from '@/services/astrology.service';

type PeriodKey = 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY';

function HoroscopeContent() {
  const searchParams = useSearchParams();
  const initialSignParam = searchParams.get('sign');
  const initialPeriodParam = searchParams.get('period')?.toUpperCase();

  const [selectedSign, setSelectedSign] = useState<string>(ZODIAC_SIGNS[6]!);
  const [period, setPeriod] = useState<PeriodKey>('DAILY');

  useEffect(() => {
    if (initialSignParam) {
      const match = ZODIAC_SIGNS.find((s) =>
        s.toLowerCase().includes(initialSignParam.toLowerCase()),
      );
      if (match) setSelectedSign(match);
    }
    if (
      initialPeriodParam === 'DAILY' ||
      initialPeriodParam === 'WEEKLY' ||
      initialPeriodParam === 'MONTHLY' ||
      initialPeriodParam === 'YEARLY'
    ) {
      setPeriod(initialPeriodParam);
    }
  }, [initialSignParam, initialPeriodParam]);

  const horoscopeQuery = useQuery({
    queryKey: ['horoscope', selectedSign, period],
    queryFn: () => fetchHoroscope(selectedSign, period),
  });

  const data = horoscopeQuery.data;
  const overall = data
    ? Math.round((data.loveScore + data.careerScore + data.healthScore) / 3)
    : 84;

  return (
    <div className="max-w-6xl mx-auto px-4 md:px-8 py-8 space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <Badge tone="gold">Moon-Sign Gochar Transit</Badge>
          <h1 className="font-display text-display-mobile md:text-display text-white mt-2">
            Daily Horoscope Reading
          </h1>
          <p className="text-body-md text-[#c5b49d] mt-1">
            Sidereal Lahiri predictions updated for today’s planetary transits.
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5 bg-[#191004] p-1 rounded-full border border-[#3f301d]">
          {(['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'] as const).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setPeriod(p)}
              className={`px-4 py-1.5 rounded-full text-xs font-bold transition-colors ${
                period === p ? 'bg-[#f7ee7a] text-[#1c1304]' : 'text-[#c5b49d] hover:text-white'
              }`}
            >
              {p}
            </button>
          ))}
        </div>
      </div>

      {/* 12 Raashi Selector Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
        {ZODIAC_SIGNS.map((sign) => {
          const active = selectedSign === sign;
          return (
            <button
              key={sign}
              type="button"
              onClick={() => setSelectedSign(sign)}
              className={`text-left rounded-2xl p-3.5 border transition-all ${
                active
                  ? 'bg-[#f7ee7a] border-[#f7ee7a] text-[#1c1304] font-bold shadow-[0_0_14px_rgba(247,238,122,0.25)]'
                  : 'bg-[#191004] border-[#3f301d] text-[#c5b49d] hover:border-[#f08a2c]/60 hover:text-white'
              }`}
            >
              <div className="text-sm font-bold">{sign.split(' ')[0]}</div>
              <div className={`text-[11px] ${active ? 'text-[#1c1304]/80' : 'text-[#7e6c55]'}`}>
                {sign.match(/\(([^)]+)\)/)?.[1] ?? ''}
              </div>
            </button>
          );
        })}
      </div>

      {/* Featured Reading Split Card */}
      {horoscopeQuery.isLoading && !data ? (
        <LoadingState label="Computing sidereal Moon transit..." />
      ) : data ? (
        <Card elevated className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-7 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-headline-lg text-headline-lg text-[#f7ee7a]">
                {selectedSign} • {period} Transit
              </h2>
              <Badge tone="emerald">{overall}% Auspicious</Badge>
            </div>
            <p className="text-body-lg text-[#f3e0c4] leading-relaxed">{data.prediction}</p>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-2 text-xs">
              <div className="rounded-xl bg-[#150d01] border border-[#3f301d] p-3">
                <div className="text-[#c5b49d]">Lucky Color</div>
                <div className="font-bold text-white mt-0.5">{data.luckyColor}</div>
              </div>
              <div className="rounded-xl bg-[#150d01] border border-[#3f301d] p-3">
                <div className="text-[#c5b49d]">Lucky Number</div>
                <div className="font-bold text-[#f7ee7a] mt-0.5">{data.luckyNumber}</div>
              </div>
              <div className="rounded-xl bg-[#150d01] border border-[#3f301d] p-3 col-span-2 sm:col-span-1">
                <div className="text-[#c5b49d]">Valid Date</div>
                <div className="font-bold text-white mt-0.5">{data.validDate}</div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-5 rounded-2xl bg-[#150d01] border border-[#3f301d] p-5 space-y-4">
            <h3 className="font-headline-md text-title text-white">Pillars of the {period.toLowerCase()}</h3>
            <ProgressBar label="Love & Relationships" value={data.loveScore} barClassName="bg-[#f08a2c]" />
            <ProgressBar label="Career & Wealth" value={data.careerScore} barClassName="bg-[#f7ee7a]" />
            <ProgressBar label="Vitality & Peace" value={data.healthScore} barClassName="bg-[#5edf7e]" />
            <div className="pt-2 border-t border-[#3f301d] flex items-center justify-between text-xs text-[#c5b49d]">
              <span>Abhijit Muhurat: 11:44 AM – 12:30 PM</span>
              <Link href="/panchang" className="text-[#f7ee7a] hover:underline">
                Panchang →
              </Link>
            </div>
          </div>
        </Card>
      ) : null}

      {/* Consultation CTA */}
      <Card className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div>
          <h2 className="font-headline-md text-headline-md text-white">
            Want a personalized Dasha & Transit reading for your exact birth chart?
          </h2>
          <p className="text-body-sm text-[#c5b49d]">
            Sun/Moon signs cover general Gochar; Acharya Dev Sharma decodes your personal Bhava placements.
          </p>
        </div>
        <div className="flex gap-3">
          <Link href="/book?format=CHAT&instant=true">
            <Button size="sm" shimmer><TrialText fallback="Chat Now">Chat @ ₹21/m (First 5m FREE)</TrialText></Button>
          </Link>
          <Link href="/free-kundli">
            <Button size="sm" variant="outline">Check Free Kundli</Button>
          </Link>
        </div>
      </Card>
    </div>
  );
}

export default function HoroscopePage() {
  return (
    <PublicShell>
      <Suspense fallback={<LoadingState label="Loading sidereal horoscope..." />}>
        <HoroscopeContent />
      </Suspense>
    </PublicShell>
  );
}
