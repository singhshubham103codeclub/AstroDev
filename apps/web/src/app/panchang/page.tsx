'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Badge, Button, Card, Input, LoadingState, MaterialIcon } from '@astrodev/ui';
import { calculateDailyPanchang } from '@astrodev/utils';
import { PublicShell } from '@/components/layout/PublicShell';
import { fetchPanchang } from '@/services/astrology.service';
import { CITY_PRESETS } from '@/services/cities';

const UPCOMING_FESTIVALS = [
  { date: '15 Oct', name: 'Maha Navami', note: 'Shukla Navami • Durga Puja & Ayudha Pooja' },
  { date: '16 Oct', name: 'Vijayadashami (Dussehra)', note: 'Shubh Muhurat for new ventures & Vidyarambha' },
  { date: '20 Oct', name: 'Sharad Purnima', note: 'Kojagari Lakshmi Puja & full lunar radiance' },
  { date: '28 Oct', name: 'Karwa Chauth', note: 'Chandrodaya fasting & marital harmony Sankalp' },
];

export default function PanchangPage() {
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [location, setLocation] = useState('Varanasi, Uttar Pradesh, India');
  const [nightMode, setNightMode] = useState(false);

  const panchangQuery = useQuery({
    queryKey: ['panchang', date, location],
    queryFn: () => fetchPanchang(date, location),
  });

  const panchang = panchangQuery.data ?? calculateDailyPanchang(date, location);

  function shiftDate(days: number) {
    const d = new Date(`${date}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + days);
    setDate(d.toISOString().slice(0, 10));
  }

  return (
    <PublicShell>
      <div className="max-w-[1240px] mx-auto px-4 md:px-8 py-8 space-y-8">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div>
            <Badge tone="gold">Kashi Vedic Ephemeris</Badge>
            <h1 className="font-display text-display-mobile md:text-display text-white mt-2">
              Today’s Panchang & Shubh Muhurat
            </h1>
          </div>
          <div className="flex flex-wrap items-end gap-3 w-full md:w-auto">
            <div className="flex flex-wrap items-center gap-1.5">
              <Button type="button" variant="outline" size="sm" onClick={() => shiftDate(-1)} aria-label="Previous day">
                <MaterialIcon name="chevron_left" className="text-[18px]" />
              </Button>
              <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="w-36 sm:w-40" />
              <Button type="button" variant="outline" size="sm" onClick={() => shiftDate(1)} aria-label="Next day">
                <MaterialIcon name="chevron_right" className="text-[18px]" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setDate(new Date().toISOString().slice(0, 10))}
              >
                Today
              </Button>
            </div>
            <div className="w-full sm:w-60">
              <Input value={location} onChange={(e) => setLocation(e.target.value)} />
            </div>
          </div>
        </div>

        {/* City presets */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-[#c5b49d]">Quick Locations:</span>
          {CITY_PRESETS.slice(0, 5).map((c) => (
            <button
              key={c.name}
              type="button"
              onClick={() => setLocation(c.label)}
              className={`px-3 py-1 rounded-full border ${
                location.toLowerCase().includes(c.name.toLowerCase())
                  ? 'bg-[#f7ee7a] text-[#1c1304] border-[#f7ee7a] font-bold'
                  : 'bg-[#191004] border-[#3f301d] text-[#c5b49d]'
              }`}
            >
              {c.name}
            </button>
          ))}
        </div>

        {panchangQuery.isLoading && !panchangQuery.data ? (
          <LoadingState label="Calculating sunrise & Tithi coordinates..." />
        ) : null}

        {/* Dual Auspicious vs Inauspicious Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <Card>
            <div className="text-xs text-[#c5b49d]">Sunrise / Sunset</div>
            <div className="font-headline-md text-title text-[#f7ee7a] mt-1">
              {panchang.sunrise} / {panchang.sunset}
            </div>
            <div className="text-xs text-[#c5b49d] mt-1">Moonrise: {panchang.moonrise}</div>
          </Card>
          <Card>
            <div className="text-xs text-[#c5b49d]">Abhijit Muhurat (Auspicious)</div>
            <div className="font-headline-md text-title text-[#5edf7e] mt-1">
              {panchang.abhijitMuhurat.start} — {panchang.abhijitMuhurat.end}
            </div>
            <div className="text-xs text-[#c5b49d] mt-1">Best window for Sankalp & new starts</div>
          </Card>
          <Card>
            <div className="text-xs text-[#c5b49d]">Rahu Kaal (Avoid New Starts)</div>
            <div className="font-headline-md text-title text-[#ffb4ab] mt-1">
              {panchang.rahuKaal.start} — {panchang.rahuKaal.end}
            </div>
            <div className="text-xs text-[#c5b49d] mt-1">
              Yamaganda: {panchang.yamaganda.start} — {panchang.yamaganda.end}
            </div>
          </Card>
        </div>

        {/* Pancha-Anga Master Grid */}
        <Card elevated className="space-y-4">
          <h2 className="font-headline-md text-headline-md text-white">
            Daily Panchang Elements (Pancha-Anga)
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-xl bg-[#150d01] border border-[#3f301d] p-4">
              <div className="text-xs text-[#c5b49d]">Tithi</div>
              <div className="font-headline-md text-title text-white mt-1">
                {panchang.tithi.paksha} {panchang.tithi.name}
              </div>
              <div className="text-xs text-[#f7ee7a] mt-1">
                {panchang.tithi.percentRemaining}% remaining
              </div>
            </div>
            <div className="rounded-xl bg-[#150d01] border border-[#3f301d] p-4">
              <div className="text-xs text-[#c5b49d]">Nakshatra</div>
              <div className="font-headline-md text-title text-white mt-1">
                {panchang.nakshatra.name}
              </div>
              <div className="text-xs text-[#f08a2c] mt-1">
                Lord: {panchang.nakshatra.lord} • Pada {panchang.nakshatra.pada}
              </div>
            </div>
            <div className="rounded-xl bg-[#150d01] border border-[#3f301d] p-4">
              <div className="text-xs text-[#c5b49d]">Yoga</div>
              <div className="font-headline-md text-title text-white mt-1">
                {panchang.yoga.name}
              </div>
            </div>
            <div className="rounded-xl bg-[#150d01] border border-[#3f301d] p-4">
              <div className="text-xs text-[#c5b49d]">Karana</div>
              <div className="font-headline-md text-title text-white mt-1">
                {panchang.karana.name}
              </div>
            </div>
          </div>
        </Card>

        {/* Day / Night Choghadiya */}
        <Card className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-headline-md text-headline-md text-white flex items-center gap-2">
              <MaterialIcon name={nightMode ? 'dark_mode' : 'schedule'} className="text-[#f7ee7a]" />
              {nightMode ? 'Night Choghadiya Windows' : 'Day Choghadiya Windows'}
            </h2>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setNightMode((v) => !v)}
            >
              Switch to {nightMode ? 'Day' : 'Night'} Choghadiya
            </Button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {panchang.shubhChoghadiya.map((c, idx) => (
              <div
                key={`${c.name}-${idx}`}
                className="rounded-xl bg-[#150d01] border border-[#3f301d] p-4 flex items-center justify-between"
              >
                <div>
                  <div className="font-semibold text-white">{c.name}</div>
                  <div className="text-xs text-[#c5b49d]">
                    {nightMode ? `Night Window ${idx + 1}` : `${c.start} — ${c.end}`}
                  </div>
                </div>
                <Badge tone={c.quality === 'Best' ? 'emerald' : 'gold'}>{c.quality}</Badge>
              </div>
            ))}
          </div>
        </Card>

        {/* Upcoming Festivals */}
        <section className="space-y-4">
          <h2 className="font-headline-md text-headline-md text-white">Upcoming Sacred Festivals</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {UPCOMING_FESTIVALS.map((f) => (
              <Card key={f.name} className="space-y-1.5">
                <span className="text-label-sm text-[#f08a2c] font-bold">{f.date}</span>
                <div className="font-headline-md text-title text-white">{f.name}</div>
                <p className="text-xs text-[#c5b49d]">{f.note}</p>
              </Card>
            ))}
          </div>
        </section>

        <Card elevated className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <h2 className="font-headline-md text-title text-white">
              Need an auspicious Muhurat for Marriage, Griha Pravesh, or Business Launch?
            </h2>
            <p className="text-body-sm text-[#c5b49d]">
              Acharya Dev Sharma selects Lagna-aligned Tarabala & Chandrabala windows for your family.
            </p>
          </div>
          <Link href="/book?format=CHAT&topic=Business%20%26%20Finance">
            <Button size="sm" shimmer>Consult for Muhurat →</Button>
          </Link>
        </Card>
      </div>
    </PublicShell>
  );
}
