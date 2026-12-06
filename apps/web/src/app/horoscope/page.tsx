'use client';

import React, { useState } from 'react';
import { Badge, Card } from '@astrodev/ui';
import { ZODIAC_SIGNS } from '@astrodev/utils';
import { PublicShell } from '@/components/layout/PublicShell';

export default function HoroscopePage() {
  const [selectedSign, setSelectedSign] = useState<string>(ZODIAC_SIGNS[6]!);
  const [period, setPeriod] = useState<'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY'>('DAILY');

  const signIdx = ZODIAC_SIGNS.indexOf(selectedSign as (typeof ZODIAC_SIGNS)[number]);
  const love = 76 + ((signIdx * 3) % 21);
  const career = 79 + ((signIdx * 5) % 19);
  const health = 80 + ((signIdx * 7) % 18);

  return (
    <PublicShell>
      <div className="max-w-6xl mx-auto px-4 md:px-8 py-8 space-y-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <Badge tone="gold">Moon-Sign Gochar Transit</Badge>
            <h1 className="font-display text-display-mobile md:text-display text-white mt-2">
              Daily Horoscope Reading
            </h1>
          </div>
          <div className="flex gap-2 bg-[#191004] p-1 rounded-full border border-[#3f301d]">
            {(['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'] as const).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setPeriod(p)}
                className={`px-4 py-1.5 rounded-full text-xs font-bold ${
                  period === p ? 'bg-[#f7ee7a] text-[#1c1304]' : 'text-[#c5b49d]'
                }`}
              >
                {p}
              </button>
            ))}
          </div>
        </div>

        <Card elevated className="space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h2 className="font-headline-lg text-headline-lg text-[#f7ee7a]">
              {selectedSign} • {period} Transit
            </h2>
            <span className="text-xs text-[#c5b49d]">Updated for Today’s Sidereal Moon Transit</span>
          </div>
          <p className="text-body-lg text-[#f3e0c4]">
            For {selectedSign} natives, today’s Moon transit harmonizes practical decision-making with
            steady emotional clarity. Prioritize unfinished commitments before dusk and cultivate
            gratitude in family conversations.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="rounded-xl bg-[#150d01] border border-[#3f301d] p-4">
              <div className="text-xs text-[#c5b49d]">Love & Harmony</div>
              <div className="font-headline-lg text-[#ffb780]">{love}%</div>
            </div>
            <div className="rounded-xl bg-[#150d01] border border-[#3f301d] p-4">
              <div className="text-xs text-[#c5b49d]">Career & Wealth</div>
              <div className="font-headline-lg text-[#f7ee7a]">{career}%</div>
            </div>
            <div className="rounded-xl bg-[#150d01] border border-[#3f301d] p-4">
              <div className="text-xs text-[#c5b49d]">Vitality & Peace</div>
              <div className="font-headline-lg text-[#5edf7e]">{health}%</div>
            </div>
          </div>
        </Card>

        <section className="space-y-4">
          <h2 className="font-headline-md text-headline-md text-white">Explore All 12 Signs Today</h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
            {ZODIAC_SIGNS.map((sign) => (
              <button
                key={sign}
                type="button"
                onClick={() => setSelectedSign(sign)}
                className={`text-left rounded-2xl p-4 border transition-all ${
                  selectedSign === sign
                    ? 'bg-[#281b0a] border-[#f7ee7a] text-white'
                    : 'bg-[#191004] border-[#3f301d] text-[#c5b49d] hover:border-[#f08a2c]/60'
                }`}
              >
                <div className="font-headline-md text-title text-white">{sign}</div>
                <div className="text-xs text-[#f08a2c] mt-1">View {period.toLowerCase()} insight →</div>
              </button>
            ))}
          </div>
        </section>
      </div>
    </PublicShell>
  );
}
