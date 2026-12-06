'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { Badge, Button, Card, Input, MaterialIcon, Select } from '@astrodev/ui';
import type { KundliCalculationResult } from '@astrodev/types';
import { calculateJanamKundli } from '@astrodev/utils';
import { PublicShell } from '@/components/layout/PublicShell';
import { NorthIndianChart } from '@/components/astrology/NorthIndianChart';
import { API_BASE_URL, apiRequest } from '@/lib/api';

export default function FreeKundliPage() {
  const [form, setForm] = useState({
    fullName: 'Rahul Sharma',
    gender: 'MALE' as 'MALE' | 'FEMALE' | 'OTHER',
    birthDate: '1994-08-14',
    birthTime: '16:25',
    birthPlace: 'Varanasi, India',
    latitude: 25.3176,
    longitude: 82.9739,
    timezoneOffsetMinutes: 330,
  });

  const [reportId, setReportId] = useState<string | null>(null);
  const [result, setResult] = useState<KundliCalculationResult>(() =>
    calculateJanamKundli({
      birthDate: '1994-08-14',
      birthTime: '16:25',
      latitude: 25.3176,
      longitude: 82.9739,
      timezoneOffsetMinutes: 330,
    }),
  );
  const [loading, setLoading] = useState(false);

  async function handleGenerate(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      const apiRes = await apiRequest<{ reportId: string; calculation: KundliCalculationResult }>(
        '/astrology/kundli',
        {
          method: 'POST',
          body: JSON.stringify(form),
        },
      );
      setReportId(apiRes.reportId);
      setResult(apiRes.calculation);
    } catch {
      // Fallback to local deterministic astronomy-engine if API server is offline
      const local = calculateJanamKundli({
        birthDate: form.birthDate,
        birthTime: form.birthTime,
        latitude: Number(form.latitude),
        longitude: Number(form.longitude),
        timezoneOffsetMinutes: Number(form.timezoneOffsetMinutes),
      });
      setReportId(null);
      setResult(local);
    } finally {
      setLoading(false);
    }
  }

  return (
    <PublicShell>
      {/* Slim Action Bar matching index.html_7 */}
      <div className="w-full bg-[#160e02] border-b border-[#382813] px-4 md:px-8 py-3.5">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-surface-container border border-outline-variant">
              <MaterialIcon name="person" className="text-sm text-[#ffba49]" />
              <span className="font-semibold text-white text-body-sm">{form.fullName}</span>
              <span className="text-xs text-[#c5b49d]">
                {form.birthDate} • {form.birthTime} • {form.birthPlace}
              </span>
            </div>
          </div>
          <div className="flex items-center gap-3">
            {reportId ? (
              <a
                href={`${API_BASE_URL}/astrology/kundli/${reportId}/pdf`}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-surface-container-low border border-[#ffba49] text-[#ffba49] text-label-md font-semibold hover:bg-surface-container"
              >
                <MaterialIcon name="download" className="text-base" />
                Download PDF Report
              </a>
            ) : null}
            <Link href="/book?instant=true">
              <Button size="sm" shimmer>
                <MaterialIcon name="chat" className="text-base" />
                Discuss on Chat (First 5m Free) →
              </Button>
            </Link>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 md:px-8 py-8 space-y-8">
        <div>
          <Badge tone="gold">Lahiri Chitrapaksha Ephemeris</Badge>
          <h1 className="font-display text-display-mobile md:text-display text-white mt-2">
            Get Your Free Kundli
          </h1>
          <p className="text-body-lg text-[#c5b49d]">
            Accurate Astronomical Coordinates, Lagna D-1 Chart, Planetary Longitudes & Vimshottari Dasha.
          </p>
        </div>

        {/* Birth Coordinate Form */}
        <Card>
          <h2 className="font-headline-md text-headline-md text-white mb-4">
            Accurate Astronomical Coordinates
          </h2>
          <form onSubmit={handleGenerate} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-4 items-end">
            <div className="lg:col-span-2">
              <Input
                label="Full Name"
                value={form.fullName}
                onChange={(e) => setForm((p) => ({ ...p, fullName: e.target.value }))}
                required
              />
            </div>
            <Input
              label="Birth Date"
              type="date"
              value={form.birthDate}
              onChange={(e) => setForm((p) => ({ ...p, birthDate: e.target.value }))}
              required
            />
            <Input
              label="Birth Time"
              type="time"
              value={form.birthTime}
              onChange={(e) => setForm((p) => ({ ...p, birthTime: e.target.value }))}
              required
            />
            <Input
              label="City of Birth"
              value={form.birthPlace}
              onChange={(e) => setForm((p) => ({ ...p, birthPlace: e.target.value }))}
              required
            />
            <Button type="submit" isLoading={loading} className="w-full">
              Calculate Kundli
            </Button>
          </form>
        </Card>

        {/* Chart + Planetary Details */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-5 space-y-6">
            <Card elevated>
              <div className="mb-4">
                <h2 className="font-headline-md text-headline-md text-white">
                  Lagna Kundli <span className="text-sm text-[#ffb780]">(D-1 Rashi)</span>
                </h2>
                <p className="text-xs text-[#c5b49d]">
                  Ayanamsa: {result.ayanamsaName} ({result.ayanamsaDegrees}°)
                </p>
              </div>
              <NorthIndianChart
                planets={result.planets}
                ascendantSignIndex={result.ascendant.signIndex}
              />
              <div className="grid grid-cols-2 gap-3 mt-5 text-body-sm">
                <div className="rounded-lg bg-[#150d01] border border-[#3f301d] p-3">
                  <div className="text-xs text-[#c5b49d]">Ascendant (Lagna)</div>
                  <div className="font-semibold text-[#f7ee7a]">{result.ascendant.sign}</div>
                </div>
                <div className="rounded-lg bg-[#150d01] border border-[#3f301d] p-3">
                  <div className="text-xs text-[#c5b49d]">Moon Sign (Rashi)</div>
                  <div className="font-semibold text-white">{result.moonSign}</div>
                </div>
                <div className="rounded-lg bg-[#150d01] border border-[#3f301d] p-3">
                  <div className="text-xs text-[#c5b49d]">Janam Nakshatra</div>
                  <div className="font-semibold text-white">
                    {result.nakshatra} (P{result.nakshatraPada})
                  </div>
                </div>
                <div className="rounded-lg bg-[#150d01] border border-[#3f301d] p-3">
                  <div className="text-xs text-[#c5b49d]">Sun Sign</div>
                  <div className="font-semibold text-white">{result.sunSign}</div>
                </div>
              </div>
            </Card>
          </div>

          <div className="lg:col-span-7 space-y-6">
            <Card>
              <h2 className="font-headline-md text-headline-md text-white mb-4">
                Planetary Positions (Sidereal Nirayana)
              </h2>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-body-sm">
                  <thead className="text-xs uppercase text-[#c5b49d] border-b border-[#3f301d]">
                    <tr>
                      <th className="py-2 pr-3">Graha</th>
                      <th className="py-2 pr-3">Rashi</th>
                      <th className="py-2 pr-3">Deg</th>
                      <th className="py-2 pr-3">House</th>
                      <th className="py-2 pr-3">Nakshatra</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#3f301d]/50">
                    {result.planets.map((p) => (
                      <tr key={p.planet}>
                        <td className="py-2.5 pr-3 font-semibold text-white">
                          {p.planet}{' '}
                          {p.isRetrograde ? <span className="text-[#ffb780] text-xs">(R)</span> : null}
                        </td>
                        <td className="py-2.5 pr-3 text-[#f3e0c4]">{p.sign}</td>
                        <td className="py-2.5 pr-3 text-[#f7ee7a]">{p.degreeInSign}°</td>
                        <td className="py-2.5 pr-3">H{p.house}</td>
                        <td className="py-2.5 pr-3 text-[#c5b49d]">
                          {p.nakshatra} (P{p.pada})
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>

            <Card>
              <h2 className="font-headline-md text-headline-md text-white mb-4">
                Dosha Screening & Vimshottari Mahadasha
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mb-5">
                <div className="rounded-xl bg-[#150d01] border border-[#3f301d] p-3">
                  <div className="text-xs text-[#c5b49d]">Manglik Dosha</div>
                  <div className="font-semibold text-[#f7ee7a] mt-0.5">
                    {result.doshas.manglik.present ? result.doshas.manglik.severity : 'Absent'}
                  </div>
                  <p className="text-xs text-[#c5b49d] mt-1">{result.doshas.manglik.reason}</p>
                </div>
                <div className="rounded-xl bg-[#150d01] border border-[#3f301d] p-3">
                  <div className="text-xs text-[#c5b49d]">Kaal Sarp</div>
                  <div className="font-semibold text-white mt-0.5">
                    {result.doshas.kaalSarp.present ? 'Present' : 'Not Present'}
                  </div>
                  <p className="text-xs text-[#c5b49d] mt-1">{result.doshas.kaalSarp.reason}</p>
                </div>
                <div className="rounded-xl bg-[#150d01] border border-[#3f301d] p-3">
                  <div className="text-xs text-[#c5b49d]">Shani Sade Sati</div>
                  <div className="font-semibold text-[#5edf7e] mt-0.5">
                    {result.doshas.sadeSati.active ? result.doshas.sadeSati.phase : 'Inactive'}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {result.dashas.map((d) => (
                  <div
                    key={`${d.planet}-${d.startDate}`}
                    className={`rounded-xl p-3 border text-xs ${
                      d.isCurrent
                        ? 'bg-[#281b0a] border-[#f7ee7a] text-white'
                        : 'bg-[#150d01] border-[#3f301d] text-[#c5b49d]'
                    }`}
                  >
                    <div className="font-bold text-sm text-[#f7ee7a]">
                      {d.planet} {d.isCurrent ? '• Active' : ''}
                    </div>
                    <div className="mt-1">
                      {d.startDate} → {d.endDate}
                    </div>
                  </div>
                ))}
              </div>
              <p className="text-xs text-[#7e6c55] mt-4">{result.methodologyNote}</p>
            </Card>
          </div>
        </div>
      </div>
    </PublicShell>
  );
}
