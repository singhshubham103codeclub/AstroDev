'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { Badge, Button, Card, Input, MaterialIcon, RingGauge } from '@astrodev/ui';
import type { KundliMatchingResult } from '@astrodev/types';
import { calculateKundliMatching } from '@astrodev/utils';
import { CityCoordinatePicker } from '@/components/astrology/CityCoordinatePicker';
import { PublicShell } from '@/components/layout/PublicShell';
import { calculateMatchingReport } from '@/services/astrology.service';

export default function KundliMatchingPage() {
  const [boy, setBoy] = useState({
    label: 'Var',
    fullName: 'Aditya Sharma',
    gender: 'MALE' as const,
    birthDate: '1996-05-18',
    birthTime: '08:45',
    birthPlace: 'New Delhi, India',
    latitude: 28.6139,
    longitude: 77.209,
    timezoneOffsetMinutes: 330,
  });
  const [girl, setGirl] = useState({
    label: 'Kanya',
    fullName: 'Pooja Verma',
    gender: 'FEMALE' as const,
    birthDate: '1998-09-24',
    birthTime: '14:15',
    birthPlace: 'Jaipur, Rajasthan, India',
    latitude: 26.9124,
    longitude: 75.7873,
    timezoneOffsetMinutes: 330,
  });
  const [result, setResult] = useState<KundliMatchingResult>(() =>
    calculateKundliMatching(
      { birthDate: '1996-05-18', birthTime: '08:45', latitude: 28.6139, longitude: 77.209, timezoneOffsetMinutes: 330 },
      { birthDate: '1998-09-24', birthTime: '14:15', latitude: 26.9124, longitude: 75.7873, timezoneOffsetMinutes: 330 },
    ),
  );
  const [loading, setLoading] = useState(false);

  async function handleMatch(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      const next = await calculateMatchingReport({ boy, girl });
      setResult(next);
    } finally {
      setLoading(false);
    }
  }

  return (
    <PublicShell>
      <div className="max-w-[1200px] mx-auto px-4 md:px-8 py-8 space-y-8">
        <div className="space-y-2">
          <Badge tone="gold">Vedic Synastry & 36-Guna Ashtakoot Milan</Badge>
          <h1 className="font-display text-display-mobile md:text-display text-white">
            Kundli Matching for Marriage
          </h1>
          <p className="text-body-lg text-[#c5b49d]">
            Calculate all 8 Kootas, Nadi Dosha, Bhakoot harmony, and Manglik compatibility.
          </p>
        </div>

        <form onSubmit={handleMatch} className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Card className="space-y-4">
            <h2 className="font-headline-md text-headline-md text-[#f7ee7a]">
              Boy’s Details (Var)
            </h2>
            <Input
              label="Full Name"
              value={boy.fullName}
              onChange={(e) => setBoy((p) => ({ ...p, fullName: e.target.value }))}
              required
            />
            <div className="grid grid-cols-2 gap-3">
              <Input
                label="Birth Date"
                type="date"
                value={boy.birthDate}
                onChange={(e) => setBoy((p) => ({ ...p, birthDate: e.target.value }))}
                required
              />
              <Input
                label="Birth Time"
                type="time"
                value={boy.birthTime}
                onChange={(e) => setBoy((p) => ({ ...p, birthTime: e.target.value }))}
                required
              />
            </div>
            <CityCoordinatePicker
              label="Birth Place"
              city={boy.birthPlace}
              latitude={boy.latitude}
              longitude={boy.longitude}
              timezoneOffsetMinutes={boy.timezoneOffsetMinutes}
              onChange={(c) => setBoy((p) => ({ ...p, ...c }))}
            />
          </Card>

          <Card className="space-y-4">
            <h2 className="font-headline-md text-headline-md text-[#ffb780]">
              Girl’s Details (Kanya)
            </h2>
            <Input
              label="Full Name"
              value={girl.fullName}
              onChange={(e) => setGirl((p) => ({ ...p, fullName: e.target.value }))}
              required
            />
            <div className="grid grid-cols-2 gap-3">
              <Input
                label="Birth Date"
                type="date"
                value={girl.birthDate}
                onChange={(e) => setGirl((p) => ({ ...p, birthDate: e.target.value }))}
                required
              />
              <Input
                label="Birth Time"
                type="time"
                value={girl.birthTime}
                onChange={(e) => setGirl((p) => ({ ...p, birthTime: e.target.value }))}
                required
              />
            </div>
            <CityCoordinatePicker
              label="Birth Place"
              city={girl.birthPlace}
              latitude={girl.latitude}
              longitude={girl.longitude}
              timezoneOffsetMinutes={girl.timezoneOffsetMinutes}
              onChange={(c) => setGirl((p) => ({ ...p, ...c }))}
            />
          </Card>

          <div className="lg:col-span-2 flex justify-center">
            <Button type="submit" shimmer isLoading={loading}>
              Match Kundli — It’s Free →
            </Button>
          </div>
        </form>

        {/* Calculated Match Report */}
        <Card elevated className="grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
          <div className="md:col-span-4 flex justify-center">
            <RingGauge
              value={result.totalPoints}
              max={36}
              label={`${result.totalPoints} / 36`}
              sublabel="Ashtakoot Score"
              size={156}
            />
          </div>
          <div className="md:col-span-8 space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={result.totalPoints >= 18 ? 'emerald' : 'saffron'}>
                {result.verdict}
              </Badge>
              <Badge tone={result.nadiDosha ? 'error' : 'emerald'}>
                Nadi Dosha: {result.nadiDosha ? 'Present' : 'Absent'}
              </Badge>
              <Badge tone={result.bhakootDosha ? 'saffron' : 'emerald'}>
                Bhakoot: {result.bhakootDosha ? 'Remedial' : 'Favorable'}
              </Badge>
              <Badge tone={result.manglikCompatible ? 'emerald' : 'saffron'}>
                Manglik: {result.manglikCompatible ? 'Compatible' : 'Check D-9'}
              </Badge>
            </div>
            <p className="text-body-md text-[#f3e0c4]">
              Synastry for <strong>{boy.fullName}</strong> & <strong>{girl.fullName}</strong>.{' '}
              {result.methodologyNote}
            </p>
            <div className="flex flex-wrap gap-3">
              <Link href="/book?topic=Marriage%20%26%20Compatibility">
                <Button size="sm">Discuss This Match with Acharya →</Button>
              </Link>
            </div>
          </div>
        </Card>

        <Card className="space-y-4">
          <h2 className="font-headline-md text-headline-md text-white">
            Ashtakoot 8-Row Breakdown
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-body-sm">
              <thead className="text-xs uppercase text-[#c5b49d] border-b border-[#3f301d]">
                <tr>
                  <th className="py-2 pr-4">Koota</th>
                  <th className="py-2 pr-4">Var (Boy)</th>
                  <th className="py-2 pr-4">Kanya (Girl)</th>
                  <th className="py-2 pr-4">Score</th>
                  <th className="py-2">Significance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#3f301d]/50">
                {result.breakdown.map((row) => (
                  <tr key={row.koot}>
                    <td className="py-3 pr-4 font-semibold text-[#f7ee7a]">{row.koot}</td>
                    <td className="py-3 pr-4 text-white">{row.boyValue}</td>
                    <td className="py-3 pr-4 text-white">{row.girlValue}</td>
                    <td className="py-3 pr-4 font-bold text-[#5edf7e]">
                      {row.obtainedPoints} / {row.maxPoints}
                    </td>
                    <td className="py-3 text-[#c5b49d]">{row.description}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        {(result.nadiDosha || result.bhakootDosha || !result.manglikCompatible) ? (
          <Card className="border-[#f08a2c]/60 bg-[#281b0a]/50 flex items-start gap-4">
            <MaterialIcon name="warning_amber" className="text-2xl text-[#ffb780] mt-0.5" />
            <div className="space-y-1">
              <h3 className="font-headline-md text-title text-[#ffb780]">
                Dosha Cancellation & Navamsha Verification Recommended
              </h3>
              <p className="text-body-sm text-[#f3e0c4]">
                Classical Parashari exceptions (Rashi-lord friendship, Nakshatra Pada cancellation,
                and D-9 Navamsha harmony) often neutralize raw Ashtakoot penalties. Review with
                Acharya Dev Sharma before finalizing.
              </p>
            </div>
          </Card>
        ) : null}
      </div>
    </PublicShell>
  );
}
