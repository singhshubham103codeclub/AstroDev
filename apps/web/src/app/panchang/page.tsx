'use client';

import React, { useState } from 'react';
import { Badge, Card, Input, MaterialIcon } from '@astrodev/ui';
import { calculateDailyPanchang } from '@astrodev/utils';
import { PublicShell } from '@/components/layout/PublicShell';

export default function PanchangPage() {
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [location, setLocation] = useState('Varanasi, India');
  const panchang = calculateDailyPanchang(date, location);

  return (
    <PublicShell>
      <div className="max-w-6xl mx-auto px-4 md:px-8 py-8 space-y-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <Badge tone="gold">Kashi Vedic Ephemeris</Badge>
            <h1 className="font-display text-display-mobile md:text-display text-white mt-2">
              Today’s Panchang & Shubh Muhurat
            </h1>
          </div>
          <div className="flex gap-3">
            <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            <Input value={location} onChange={(e) => setLocation(e.target.value)} />
          </div>
        </div>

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
            <div className="text-xs text-[#c5b49d] mt-1">Best window for Sankalp & starts</div>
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

        <Card className="space-y-4">
          <h2 className="font-headline-md text-headline-md text-white flex items-center gap-2">
            <MaterialIcon name="schedule" className="text-[#f7ee7a]" />
            Shubh Choghadiya Windows
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {panchang.shubhChoghadiya.map((c) => (
              <div
                key={c.name}
                className="rounded-xl bg-[#150d01] border border-[#3f301d] p-4 flex items-center justify-between"
              >
                <div>
                  <div className="font-bold text-white">{c.name}</div>
                  <div className="text-xs text-[#c5b49d]">
                    {c.start} — {c.end}
                  </div>
                </div>
                <Badge tone="emerald">{c.quality}</Badge>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </PublicShell>
  );
}
