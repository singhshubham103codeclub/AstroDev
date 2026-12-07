'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { Badge, Button, Card, EmptyState, Input, MaterialIcon, Tabs } from '@astrodev/ui';
import { CityCoordinatePicker } from '@/components/astrology/CityCoordinatePicker';
import { PublicShell } from '@/components/layout/PublicShell';
import { runAstrologyCalculator, type CalculatorResult } from '@/services/astrology.service';

const CALCULATORS = [
  { slug: 'rashi', category: 'birth', title: 'Moon Sign (Rashi) Finder', desc: 'Exact Sidereal Moon Rashi from Lahiri Ayanamsa', popular: true },
  { slug: 'nakshatra', category: 'birth', title: 'Janam Nakshatra & Pada', desc: 'Find your 27th lunar mansion & ruling Graha', popular: true },
  { slug: 'manglik', category: 'dosha', title: 'Mangal Dosha Screening', desc: 'Check Mars house placement (1, 2, 4, 7, 8, 12)', popular: true },
  { slug: 'sade-sati', category: 'dosha', title: 'Shani Sade Sati Status', desc: 'Live Saturn transit relative to natal Moon' },
  { slug: 'numerology', category: 'birth', title: 'Vedic Mulank & Bhagyank', desc: 'Life Path & Birth Number resonance' },
  { slug: 'rudraksha', category: 'dosha', title: 'Rudraksha Recommendation', desc: 'Traditional Mukhi guidance by birth coordinates' },
  { slug: 'lagna', category: 'birth', title: 'Ascendant (Lagna) Calculator', desc: 'Rising sign degree at exact birth time' },
  { slug: 'kaal-sarp', category: 'dosha', title: 'Kaal Sarp Yoga Checker', desc: 'Rahu-Ketu axis planetary confinement check' },
  { slug: 'gemstone', category: 'muhurat', title: 'Ratna & Gemstone Finder', desc: 'Lagna-friendly gemstone suitability' },
];

export default function CalculatorsPage() {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<'all' | 'birth' | 'dosha' | 'muhurat'>('all');
  const [activeSlug, setActiveSlug] = useState('rashi');
  const [name, setName] = useState('Rahul Sharma');
  const [birthDate, setBirthDate] = useState('1994-08-14');
  const [birthTime, setBirthTime] = useState('16:25');
  const [location, setLocation] = useState({
    birthPlace: 'Varanasi, Uttar Pradesh, India',
    latitude: 25.3176,
    longitude: 82.9739,
    timezoneOffsetMinutes: 330,
  });
  const [calcResult, setCalcResult] = useState<CalculatorResult | null>(null);
  const [loading, setLoading] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return CALCULATORS.filter((c) => {
      const matchCat = category === 'all' || c.category === category;
      const matchQuery = !q || c.title.toLowerCase().includes(q) || c.desc.toLowerCase().includes(q);
      return matchCat && matchQuery;
    });
  }, [search, category]);

  async function handleRun(e?: React.FormEvent, slugOverride?: string) {
    if (e) e.preventDefault();
    const targetSlug = slugOverride ?? activeSlug;
    setLoading(true);
    try {
      const res = await runAstrologyCalculator(targetSlug, {
        label: 'Calculator Subject',
        fullName: name,
        gender: 'MALE',
        birthDate,
        birthTime,
        ...location,
      });
      setCalcResult(res);
    } finally {
      setLoading(false);
    }
  }

  return (
    <PublicShell>
      <div className="max-w-[1200px] mx-auto px-4 md:px-8 py-8 space-y-8">
        <div className="space-y-2">
          <Badge tone="gold">Vedic Astrological Engine Suite</Badge>
          <h1 className="font-display text-display-mobile md:text-display text-white">
            Free Astrology Calculators
          </h1>
          <p className="text-body-lg text-[#c5b49d]">
            Search and compute instant Lahiri Ayanamsa, Dosha, Numerology, and Rudraksha insights.
          </p>
        </div>

        {/* Search & Category Filter */}
        <Card className="space-y-4">
          <div className="flex flex-col md:flex-row md:items-center gap-4 justify-between">
            <div className="relative flex-1 max-w-md">
              <Input
                placeholder="Search calculators (e.g., Manglik, Nakshatra, Rudraksha)..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              {search ? (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="absolute right-3 top-3 text-xs text-[#f7ee7a]"
                >
                  Clear
                </button>
              ) : null}
            </div>
            <span className="text-xs text-[#c5b49d]">Showing {filtered.length} of {CALCULATORS.length} tools</span>
          </div>

          <Tabs
            value={category}
            onChange={setCategory}
            items={[
              { key: 'all', label: 'All Calculators', count: CALCULATORS.length },
              { key: 'birth', label: 'Birth & Lagna' },
              { key: 'dosha', label: 'Dosha & Remedies' },
              { key: 'muhurat', label: 'Ratna & Guidance' },
            ]}
          />
        </Card>

        {/* Calculators Grid */}
        {filtered.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {filtered.map((c) => {
              const active = activeSlug === c.slug;
              return (
                <button
                  key={c.slug}
                  type="button"
                  onClick={() => {
                    setActiveSlug(c.slug);
                    handleRun(undefined, c.slug);
                  }}
                  className={`text-left rounded-2xl p-5 border transition-all ${
                    active
                      ? 'bg-[#281b0a] border-[#f7ee7a] shadow-[0_0_16px_rgba(247,238,122,0.18)]'
                      : 'bg-[#191004] border-[#3f301d] hover:border-[#f08a2c]/60'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1.5">
                    <h2 className="font-headline-md text-title text-white">{c.title}</h2>
                    {c.popular ? <Badge tone="saffron">Popular</Badge> : null}
                  </div>
                  <p className="text-body-sm text-[#c5b49d]">{c.desc}</p>
                </button>
              );
            })}
          </div>
        ) : (
          <EmptyState
            icon="search_off"
            title="No matching calculators"
            description="Reset your search query or switch category tabs to view all tools."
            action={
              <Button
                size="sm"
                onClick={() => {
                  setSearch('');
                  setCategory('all');
                }}
              >
                Reset Filters
              </Button>
            }
          />
        )}

        {/* Active Calculation Console */}
        <Card elevated className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <form onSubmit={(e) => handleRun(e)} className="lg:col-span-5 space-y-4">
            <div className="flex items-center gap-2">
              <MaterialIcon name="calculate" className="text-[#f7ee7a]" />
              <h3 className="font-headline-md text-headline-md text-white">
                {CALCULATORS.find((c) => c.slug === activeSlug)?.title}
              </h3>
            </div>
            <Input label="Subject Name" value={name} onChange={(e) => setName(e.target.value)} required />
            <div className="grid grid-cols-2 gap-3">
              <Input label="Birth Date" type="date" value={birthDate} onChange={(e) => setBirthDate(e.target.value)} required />
              <Input label="Birth Time" type="time" value={birthTime} onChange={(e) => setBirthTime(e.target.value)} required />
            </div>
            <CityCoordinatePicker
              label="Place of Birth"
              city={location.birthPlace}
              latitude={location.latitude}
              longitude={location.longitude}
              timezoneOffsetMinutes={location.timezoneOffsetMinutes}
              onChange={setLocation}
            />
            <Button type="submit" shimmer isLoading={loading} className="w-full">
              Calculate {CALCULATORS.find((c) => c.slug === activeSlug)?.title}
            </Button>
          </form>

          <div className="lg:col-span-7 space-y-4">
            {calcResult ? (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="rounded-xl bg-[#150d01] border border-[#3f301d] p-4">
                    <div className="text-xs text-[#c5b49d]">Moon Sign (Rashi) & Lagna</div>
                    <div className="font-headline-md text-title text-[#f7ee7a] mt-1">
                      {calcResult.rashi}
                    </div>
                    <div className="text-xs text-[#c5b49d] mt-1">Lagna: {calcResult.lagna}</div>
                  </div>
                  <div className="rounded-xl bg-[#150d01] border border-[#3f301d] p-4">
                    <div className="text-xs text-[#c5b49d]">Janam Nakshatra</div>
                    <div className="font-headline-md text-title text-white mt-1">
                      {calcResult.nakshatra}
                    </div>
                  </div>
                  <div className="rounded-xl bg-[#150d01] border border-[#3f301d] p-4">
                    <div className="text-xs text-[#c5b49d]">Dosha Status</div>
                    <div className="font-headline-md text-title text-[#ffb780] mt-1">
                      Manglik: {calcResult.manglik.present ? calcResult.manglik.severity : 'Absent'}
                    </div>
                    <div className="text-xs text-[#c5b49d] mt-1">
                      Sade Sati: {calcResult.sadeSati.active ? calcResult.sadeSati.phase : 'Inactive'}
                    </div>
                  </div>
                  <div className="rounded-xl bg-[#150d01] border border-[#3f301d] p-4">
                    <div className="text-xs text-[#c5b49d]">Vedic Numerology & Rudraksha</div>
                    <div className="font-headline-md text-title text-[#5edf7e] mt-1">
                      Mulank {calcResult.mulank} • Bhagyank {calcResult.bhagyank}
                    </div>
                    <div className="text-xs text-[#f3e0c4] mt-1">{calcResult.recommendedRudraksha}</div>
                  </div>
                </div>
                <p className="text-xs text-[#7e6c55]">{calcResult.methodologyNote}</p>
              </>
            ) : (
              <div className="rounded-2xl bg-[#150d01] border border-[#3f301d] p-8 text-center space-y-3">
                <MaterialIcon name="auto_awesome" className="text-3xl text-[#f7ee7a]" />
                <div className="font-headline-md text-title text-white">
                  Enter Birth Coordinates & Run Calculator
                </div>
                <p className="text-body-sm text-[#c5b49d]">
                  Click any calculator card above or submit the form to compute exact Lahiri results.
                </p>
                <div className="pt-2 flex justify-center gap-3">
                  <Button type="button" size="sm" onClick={() => handleRun()}>
                    Compute Now
                  </Button>
                  <Link href="/love-calculator">
                    <Button type="button" size="sm" variant="outline">
                      Open Love Calculator →
                    </Button>
                  </Link>
                </div>
              </div>
            )}
          </div>
        </Card>
      </div>
    </PublicShell>
  );
}
