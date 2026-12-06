'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { Badge, Button, Card, Input } from '@astrodev/ui';
import type { KundliMatchingResult } from '@astrodev/types';
import { calculateKundliMatching } from '@astrodev/utils';
import { PublicShell } from '@/components/layout/PublicShell';
import { apiRequest } from '@/lib/api';

export default function KundliMatchingPage() {
  const [boy, setBoy] = useState({
    fullName: 'Aarav Sharma',
    birthDate: '1993-07-18',
    birthTime: '10:30',
    birthPlace: 'Varanasi, India',
  });
  const [girl, setGirl] = useState({
    fullName: 'Ananya Verma',
    birthDate: '1995-11-24',
    birthTime: '14:45',
    birthPlace: 'Lucknow, India',
  });
  const [result, setResult] = useState<KundliMatchingResult>(() =>
    calculateKundliMatching(
      { birthDate: '1993-07-18', birthTime: '10:30', latitude: 25.3176, longitude: 82.9739, timezoneOffsetMinutes: 330 },
      { birthDate: '1995-11-24', birthTime: '14:45', latitude: 26.8467, longitude: 80.9462, timezoneOffsetMinutes: 330 },
    ),
  );
  const [loading, setLoading] = useState(false);

  async function handleMatch(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      const apiRes = await apiRequest<KundliMatchingResult>('/astrology/kundli-matching', {
        method: 'POST',
        body: JSON.stringify({
          boy: { ...boy, gender: 'MALE', latitude: 25.3176, longitude: 82.9739, timezoneOffsetMinutes: 330 },
          girl: { ...girl, gender: 'FEMALE', latitude: 26.8467, longitude: 80.9462, timezoneOffsetMinutes: 330 },
        }),
      });
      setResult(apiRes);
    } catch {
      setResult(
        calculateKundliMatching(
          { birthDate: boy.birthDate, birthTime: boy.birthTime, latitude: 25.3176, longitude: 82.9739, timezoneOffsetMinutes: 330 },
          { birthDate: girl.birthDate, birthTime: girl.birthTime, latitude: 26.8467, longitude: 80.9462, timezoneOffsetMinutes: 330 },
        ),
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <PublicShell>
      <div className="max-w-6xl mx-auto px-4 md:px-8 py-8 space-y-8">
        <div>
          <Badge tone="gold">36-Guna Ashtakoot Milan</Badge>
          <h1 className="font-display text-display-mobile md:text-display text-white mt-2">
            Kundli Matching for Marriage
          </h1>
          <p className="text-body-lg text-[#c5b49d]">
            Complete 8-Koota compatibility scoring with Nadi, Bhakoot & Manglik Dosha verification.
          </p>
        </div>

        <form onSubmit={handleMatch} className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Card className="space-y-4">
            <h2 className="font-headline-md text-headline-md text-[#f7ee7a]">Boy’s Details</h2>
            <Input label="Full Name" value={boy.fullName} onChange={(e) => setBoy((p) => ({ ...p, fullName: e.target.value }))} required />
            <div className="grid grid-cols-2 gap-3">
              <Input label="Birth Date" type="date" value={boy.birthDate} onChange={(e) => setBoy((p) => ({ ...p, birthDate: e.target.value }))} required />
              <Input label="Birth Time" type="time" value={boy.birthTime} onChange={(e) => setBoy((p) => ({ ...p, birthTime: e.target.value }))} required />
            </div>
            <Input label="Birth Place" value={boy.birthPlace} onChange={(e) => setBoy((p) => ({ ...p, birthPlace: e.target.value }))} required />
          </Card>

          <Card className="space-y-4">
            <h2 className="font-headline-md text-headline-md text-[#ffb780]">Girl’s Details</h2>
            <Input label="Full Name" value={girl.fullName} onChange={(e) => setGirl((p) => ({ ...p, fullName: e.target.value }))} required />
            <div className="grid grid-cols-2 gap-3">
              <Input label="Birth Date" type="date" value={girl.birthDate} onChange={(e) => setGirl((p) => ({ ...p, birthDate: e.target.value }))} required />
              <Input label="Birth Time" type="time" value={girl.birthTime} onChange={(e) => setGirl((p) => ({ ...p, birthTime: e.target.value }))} required />
            </div>
            <Input label="Birth Place" value={girl.birthPlace} onChange={(e) => setGirl((p) => ({ ...p, birthPlace: e.target.value }))} required />
          </Card>

          <div className="lg:col-span-2 flex justify-center">
            <Button type="submit" shimmer isLoading={loading}>
              Compute 36-Guna Ashtakoot Match
            </Button>
          </div>
        </form>

        <Card elevated className="space-y-6">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-[#3f301d] pb-5">
            <div>
              <span className="text-label-sm text-[#c5b49d]">COMPATIBILITY SCORE</span>
              <h2 className="font-display text-display-mobile text-[#f7ee7a]">
                {result.totalPoints} / {result.maxPoints} Gunas
              </h2>
              <p className="text-body-md text-white mt-1">{result.verdict}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Badge tone={result.nadiDosha ? 'error' : 'emerald'}>
                Nadi Dosha: {result.nadiDosha ? 'Present' : 'Clear'}
              </Badge>
              <Badge tone={result.bhakootDosha ? 'error' : 'emerald'}>
                Bhakoot: {result.bhakootDosha ? 'Afflicted' : 'Clear'}
              </Badge>
              <Badge tone={result.manglikCompatible ? 'emerald' : 'saffron'}>
                Manglik: {result.manglikCompatible ? 'Balanced' : 'Review Recommended'}
              </Badge>
            </div>
          </div>

          <h3 className="font-headline-md text-title text-white">Ashtakoot 8-Row Breakdown</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-body-sm">
              <thead className="text-xs uppercase text-[#c5b49d] border-b border-[#3f301d]">
                <tr>
                  <th className="py-2 pr-3">Koota</th>
                  <th className="py-2 pr-3">Boy</th>
                  <th className="py-2 pr-3">Girl</th>
                  <th className="py-2 pr-3">Score</th>
                  <th className="py-2">Meaning</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#3f301d]/50">
                {result.breakdown.map((row) => (
                  <tr key={row.koot}>
                    <td className="py-2.5 pr-3 font-semibold text-white">{row.koot}</td>
                    <td className="py-2.5 pr-3 text-[#c5b49d]">{row.boyValue}</td>
                    <td className="py-2.5 pr-3 text-[#c5b49d]">{row.girlValue}</td>
                    <td className="py-2.5 pr-3 font-bold text-[#f7ee7a]">
                      {row.obtainedPoints} / {row.maxPoints}
                    </td>
                    <td className="py-2.5 text-[#c5b49d]">{row.description}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="pt-4 border-t border-[#3f301d] flex flex-col sm:flex-row items-center justify-between gap-4">
            <p className="text-body-sm text-[#c5b49d]">
              Want Navamsha (D-9) and Dashakoot verification before finalizing marriage?
            </p>
            <Link href="/book?topic=Marriage%20%26%20Compatibility">
              <Button size="sm">Discuss This Kundli Match Personally</Button>
            </Link>
          </div>
        </Card>
      </div>
    </PublicShell>
  );
}
