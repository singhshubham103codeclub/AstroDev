'use client';

import React, { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { Badge, Button, Card, Input, LoadingState, MaterialIcon, Select, useToast } from '@astrodev/ui';
import type { KundliCalculationResult } from '@astrodev/types';
import { calculateJanamKundli } from '@astrodev/utils';
import { CityCoordinatePicker } from '@/components/astrology/CityCoordinatePicker';
import { NorthIndianChart } from '@/components/astrology/NorthIndianChart';
import { PublicShell } from '@/components/layout/PublicShell';
import { apiRequest } from '@/lib/api';
import { calculateKundliReport } from '@/services/astrology.service';
import { useAuthStore } from '@/store/auth.store';

interface BirthProfileItem {
  id: string;
  label: string;
  fullName: string;
  gender: 'MALE' | 'FEMALE' | 'OTHER';
  birthDate: string;
  birthTime: string;
  birthPlace: string;
  latitude: number;
  longitude: number;
  timezoneOffsetMinutes: number;
}

function FreeKundliContent({ isResultView = false }: { isResultView?: boolean }) {
  const searchParams = useSearchParams();
  const toast = useToast();
  const { user, accessToken } = useAuthStore();

  const [form, setForm] = useState({
    label: 'Self',
    fullName: 'Rahul Sharma',
    gender: 'MALE' as 'MALE' | 'FEMALE' | 'OTHER',
    birthDate: '1994-08-14',
    birthTime: '16:25',
    birthPlace: 'Varanasi, Uttar Pradesh, India',
    latitude: 25.3176,
    longitude: 82.9739,
    timezoneOffsetMinutes: 330,
  });
  const [unknownTime, setUnknownTime] = useState(false);
  const [saveToProfile, setSaveToProfile] = useState(false);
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
  const [insightsUnlocked, setInsightsUnlocked] = useState(false);

  const profilesQuery = useQuery({
    queryKey: ['kundli-birth-profiles'],
    queryFn: () =>
      apiRequest<BirthProfileItem[]>('/users/me/birth-profiles', { token: accessToken }),
    enabled: Boolean(user && accessToken),
  });

  useEffect(() => {
    const qName = searchParams.get('name');
    const qDate = searchParams.get('date');
    const qTime = searchParams.get('time');
    if (qName || qDate || qTime) {
      setForm((prev) => ({
        ...prev,
        ...(qName ? { fullName: qName } : {}),
        ...(qDate ? { birthDate: qDate } : {}),
        ...(qTime ? { birthTime: qTime } : {}),
      }));
    }
  }, [searchParams]);

  useEffect(() => {
    const savedId = searchParams.get('report');
    if (!savedId || !accessToken) return;
    apiRequest<{input: typeof form; calculation: KundliCalculationResult}>(`/users/me/kundli-reports/${savedId}`, {token:accessToken})
      .then((saved) => {setForm(saved.input);setResult(saved.calculation);})
      .catch((err) => toast.error((err as Error).message));
  }, [searchParams, accessToken, toast]);

  async function handleGenerate(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      const payload = {
        ...form,
        birthTime: unknownTime ? '12:00' : form.birthTime,
      };
      const res = await calculateKundliReport(payload, {
        saveToProfile: saveToProfile && Boolean(accessToken),
        token: accessToken,
      });
      setResult(res.calculation);
      if (saveToProfile && res.fromApi && res.reportId) {
        toast.success('Kundli saved to your Consultation Sanctuary.');
      } else {
        toast.info('Sidereal Lagna & Dasha chart updated.');
      }
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      {/* Slim Action Bar matching index.html_7 */}
      <div className="w-full bg-[#160e02] border-b border-[#382813] px-4 md:px-8 py-3.5">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-surface-container border border-outline-variant">
              <MaterialIcon name="person" className="text-sm text-[#ffba49]" />
              <span className="font-semibold text-white text-body-sm">{form.fullName}</span>
              <span className="text-xs text-[#c5b49d]">
                {form.birthDate} • {unknownTime ? '12:00 (Prashna)' : form.birthTime} •{' '}
                {form.birthPlace}
              </span>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {result ? (
              <button type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-surface-container-low border border-[#ffba49] text-[#ffba49] text-label-md font-semibold hover:bg-surface-container"
              >
                <MaterialIcon name="download" className="text-base" />
                Print / Save PDF Report
              </button>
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
        <div className="space-y-2">
          <Badge tone="gold">Lahiri Chitrapaksha Ephemeris</Badge>
          <h1 className="font-display text-display-mobile md:text-display text-white">
            {isResultView ? 'Janam Kundli Analysis' : 'Get Your Free Kundli'}
          </h1>
          <p className="text-body-lg text-[#c5b49d]">
            Accurate Astronomical Coordinates, Lagna D-1 & Navamsha D-9 Charts, Planetary
            Longitudes & Vimshottari Dasha.
          </p>
        </div>

        {/* Birth Coordinate Form */}
        <Card className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-headline-md text-headline-md text-white">
              Accurate Astronomical Coordinates
            </h2>
            {profilesQuery.data && profilesQuery.data.length > 0 ? (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="text-[#c5b49d]">Saved Profiles:</span>
                {profilesQuery.data.map((bp) => (
                  <button
                    key={bp.id}
                    type="button"
                    onClick={() =>
                      setForm({
                        label: bp.label,
                        fullName: bp.fullName,
                        gender: bp.gender,
                        birthDate: bp.birthDate,
                        birthTime: bp.birthTime,
                        birthPlace: bp.birthPlace,
                        latitude: bp.latitude,
                        longitude: bp.longitude,
                        timezoneOffsetMinutes: bp.timezoneOffsetMinutes,
                      })
                    }
                    className="px-3 py-1 rounded-full bg-[#150d01] border border-[#3f301d] text-[#f7ee7a] hover:border-[#f7ee7a]"
                  >
                    {bp.fullName} ({bp.label})
                  </button>
                ))}
              </div>
            ) : null}
          </div>

          <form onSubmit={handleGenerate} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
              <div className="lg:col-span-2">
                <Input
                  label="Full Name"
                  value={form.fullName}
                  onChange={(e) => setForm((p) => ({ ...p, fullName: e.target.value }))}
                  required
                />
              </div>
              <Select
                label="Gender"
                value={form.gender}
                onChange={(e) =>
                  setForm((p) => ({
                    ...p,
                    gender: e.target.value as 'MALE' | 'FEMALE' | 'OTHER',
                  }))
                }
              >
                <option value="MALE">Male</option>
                <option value="FEMALE">Female</option>
                <option value="OTHER">Other</option>
              </Select>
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
                disabled={unknownTime}
                value={unknownTime ? '12:00' : form.birthTime}
                onChange={(e) => setForm((p) => ({ ...p, birthTime: e.target.value }))}
                required
              />
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-end">
              <div className="lg:col-span-8">
                <CityCoordinatePicker
                  label="City of Birth"
                  city={form.birthPlace}
                  latitude={form.latitude}
                  longitude={form.longitude}
                  timezoneOffsetMinutes={form.timezoneOffsetMinutes}
                  onChange={(coords) => setForm((p) => ({ ...p, ...coords }))}
                />
              </div>
              <div className="lg:col-span-4 flex flex-col gap-2">
                <div className="flex flex-wrap items-center gap-4 text-xs text-[#c5b49d]">
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={unknownTime}
                      onChange={(e) => setUnknownTime(e.target.checked)}
                      className="rounded border-[#3f301d]"
                    />
                    <span>Time unknown (noon Prashna)</span>
                  </label>
                  {user ? (
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={saveToProfile}
                        onChange={(e) => setSaveToProfile(e.target.checked)}
                        className="rounded border-[#3f301d]"
                      />
                      <span>Save report</span>
                    </label>
                  ) : null}
                </div>
                <Button type="submit" isLoading={loading} shimmer className="w-full">
                  Calculate Kundli
                </Button>
              </div>
            </div>
          </form>
        </Card>

        {/* Chart + Planetary Details */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-5 space-y-6 lg:sticky lg:top-32">
            <Card elevated>
              <div className="mb-4">
                <h2 className="font-headline-md text-headline-md text-white">
                  Lagna Kundli <span className="text-sm text-[#ffb780]">(D-1 / D-9)</span>
                </h2>
                <p className="text-xs text-[#c5b49d]">
                  Ayanamsa: {result.ayanamsaName} ({result.ayanamsaDegrees}°)
                </p>
              </div>
              <NorthIndianChart
                planets={result.planets}
                ascendantSignIndex={result.ascendant.signIndex}
                ascendantLongitude={result.ascendant.longitude}
                showControls
              />
              <div className="grid grid-cols-2 gap-3 mt-5 text-body-sm">
                <div className="rounded-lg bg-[#150d01] border border-[#3f301d] p-3">
                  <div className="text-xs text-[#c5b49d]">Ascendant (Lagna)</div>
                  <div className="font-semibold text-[#f7ee7a]">
                    {result.ascendant.sign} ({result.ascendant.degreeInSign}°)
                  </div>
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
                Planetary Positions (Sidereal Nirayana — 9 Grahas)
              </h2>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-body-sm">
                  <thead className="text-xs uppercase text-[#c5b49d] border-b border-[#3f301d]">
                    <tr>
                      <th className="py-2 pr-3">Graha</th>
                      <th className="py-2 pr-3">Sanskrit</th>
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
                          {p.isRetrograde ? (
                            <span className="text-[#ffb780] text-xs">(R)</span>
                          ) : null}
                        </td>
                        <td className="py-2.5 pr-3 text-[#c5b49d]">{p.sanskritName}</td>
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
                    {result.doshas.kaalSarp.present ? result.doshas.kaalSarp.type ?? 'Present' : 'Not Present'}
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

            {/* Three Vedic Life Insights matching index.html_7 */}
            <Card className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-headline-md text-headline-md text-white">
                  Three Vedic Life Insights
                </h2>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setInsightsUnlocked((v) => !v)}
                >
                  {insightsUnlocked ? 'Hide Insights Preview' : 'Unlock Detailed Insights'}
                </Button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {[
                  {
                    title: 'Career & Dharma',
                    summary: `With ${result.ascendant.sign} rising and active ${result.dashas.find((d) => d.isCurrent)?.planet ?? 'Vedic'} Mahadasha, steady skill mastery outweighs hasty pivots.`,
                  },
                  {
                    title: 'Marriage & Synastry',
                    summary: `Moon in ${result.moonSign} (${result.nakshatra}) emphasizes emotional resonance and transparent communication.`,
                  },
                  {
                    title: 'Health & Vitality',
                    summary: 'Daily Surya Arghya and consistent sleep timing protect Lagna vitality through transit shifts.',
                  },
                ].map((ins) => (
                  <div
                    key={ins.title}
                    className="rounded-xl bg-[#150d01] border border-[#3f301d] p-4 space-y-2"
                  >
                    <h3 className="font-headline-md text-title text-[#f7ee7a]">{ins.title}</h3>
                    <p
                      className={`text-body-sm text-[#c5b49d] transition-all ${
                        insightsUnlocked ? '' : 'blur-[3px] select-none'
                      }`}
                    >
                      {ins.summary}
                    </p>
                  </div>
                ))}
              </div>
            </Card>
          </div>
        </div>
      </div>
    </>
  );
}

export default function FreeKundliPage() {
  return (
    <PublicShell>
      <Suspense fallback={<LoadingState label="Aligning Lagna coordinates..." />}>
        <FreeKundliContent />
      </Suspense>
    </PublicShell>
  );
}
