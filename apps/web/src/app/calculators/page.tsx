'use client';

import React, { useState } from 'react';
import { Badge, Button, Card, Input } from '@astrodev/ui';
import { calculateJanamKundli } from '@astrodev/utils';
import { PublicShell } from '@/components/layout/PublicShell';

const CALCULATORS = [
  { slug: 'rashi', title: 'Moon Sign (Rashi) Finder', desc: 'Exact Sidereal Moon Rashi from Lahiri Ayanamsa' },
  { slug: 'nakshatra', title: 'Janam Nakshatra & Pada', desc: 'Find your 27th lunar mansion & ruling Graha' },
  { slug: 'manglik', title: 'Mangal Dosha Screening', desc: 'Check Mars house placement (1, 2, 4, 7, 8, 12)' },
  { slug: 'sade-sati', title: 'Shani Sade Sati Status', desc: 'Live Saturn transit relative to natal Moon' },
  { slug: 'numerology', title: 'Vedic Mulank & Bhagyank', desc: 'Life Path & Birth Number resonance' },
  { slug: 'rudraksha', title: 'Rudraksha Recommendation', desc: 'Traditional Mukhi guidance by birth coordinates' },
];

export default function CalculatorsPage() {
  const [activeSlug, setActiveSlug] = useState('rashi');
  const [birthDate, setBirthDate] = useState('1994-08-14');
  const [birthTime, setBirthTime] = useState('16:25');
  const [name, setName] = useState('Rahul Sharma');

  const chart = calculateJanamKundli({
    birthDate,
    birthTime,
    latitude: 25.3176,
    longitude: 82.9739,
    timezoneOffsetMinutes: 330,
  });

  const mulank = ((Number(birthDate.slice(8, 10)) - 1) % 9) + 1;

  return (
    <PublicShell>
      <div className="max-w-6xl mx-auto px-4 md:px-8 py-8 space-y-8">
        <div>
          <Badge tone="gold">Vedic Astrological Engine Suite</Badge>
          <h1 className="font-display text-display-mobile md:text-display text-white mt-2">
            Free Astrology Calculators
          </h1>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {CALCULATORS.map((c) => (
            <button
              key={c.slug}
              type="button"
              onClick={() => setActiveSlug(c.slug)}
              className={`text-left rounded-2xl p-5 border transition-all ${
                activeSlug === c.slug
                  ? 'bg-[#281b0a] border-[#f7ee7a]'
                  : 'bg-[#191004] border-[#3f301d] hover:border-[#f08a2c]/60'
              }`}
            >
              <h2 className="font-headline-md text-title text-white">{c.title}</h2>
              <p className="text-body-sm text-[#c5b49d] mt-1">{c.desc}</p>
            </button>
          ))}
        </div>

        <Card elevated className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          <div className="lg:col-span-5 space-y-4">
            <h3 className="font-headline-md text-headline-md text-white">
              {CALCULATORS.find((c) => c.slug === activeSlug)?.title}
            </h3>
            <Input label="Name" value={name} onChange={(e) => setName(e.target.value)} />
            <div className="grid grid-cols-2 gap-3">
              <Input label="Birth Date" type="date" value={birthDate} onChange={(e) => setBirthDate(e.target.value)} />
              <Input label="Birth Time" type="time" value={birthTime} onChange={(e) => setBirthTime(e.target.value)} />
            </div>
            <Button type="button" size="sm">Calculated Live Below</Button>
          </div>
          <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="rounded-xl bg-[#150d01] border border-[#3f301d] p-4">
              <div className="text-xs text-[#c5b49d]">Moon Sign (Rashi)</div>
              <div className="font-headline-md text-title text-[#f7ee7a]">{chart.moonSign}</div>
            </div>
            <div className="rounded-xl bg-[#150d01] border border-[#3f301d] p-4">
              <div className="text-xs text-[#c5b49d]">Janam Nakshatra</div>
              <div className="font-headline-md text-title text-white">
                {chart.nakshatra} (Pada {chart.nakshatraPada})
              </div>
            </div>
            <div className="rounded-xl bg-[#150d01] border border-[#3f301d] p-4">
              <div className="text-xs text-[#c5b49d]">Mangal Dosha</div>
              <div className="font-headline-md text-title text-white">
                {chart.doshas.manglik.present ? chart.doshas.manglik.severity : 'Not Present'}
              </div>
            </div>
            <div className="rounded-xl bg-[#150d01] border border-[#3f301d] p-4">
              <div className="text-xs text-[#c5b49d]">Mulank & Sade Sati</div>
              <div className="font-headline-md text-title text-[#5edf7e]">
                Mulank {mulank} • {chart.doshas.sadeSati.active ? chart.doshas.sadeSati.phase : 'No Sade Sati'}
              </div>
            </div>
          </div>
        </Card>
      </div>
    </PublicShell>
  );
}
