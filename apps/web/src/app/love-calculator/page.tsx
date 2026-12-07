'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { Badge, Button, Card, Input, MaterialIcon, ProgressBar, RingGauge, useToast } from '@astrodev/ui';
import { calculateLoveCompatibility } from '@astrodev/utils';
import { PublicShell } from '@/components/layout/PublicShell';
import { computeLoveCompatibility } from '@/services/astrology.service';

export default function LoveCalculatorPage() {
  const toast = useToast();
  const [oneName, setOneName] = useState('Aditya Sharma');
  const [oneDate, setOneDate] = useState('1996-05-18');
  const [twoName, setTwoName] = useState('Pooja Verma');
  const [twoDate, setTwoDate] = useState('1998-09-24');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(() => ({
    ...calculateLoveCompatibility('Aditya Sharma', '1996-05-18', 'Pooja Verma', '1998-09-24'),
    lifePathOne: 2,
    lifePathTwo: 9,
  }));

  async function handleCompute(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await computeLoveCompatibility({
        personOneName: oneName,
        personOneBirthDate: oneDate,
        personTwoName: twoName,
        personTwoBirthDate: twoDate,
      });
      setResult(res);
    } finally {
      setLoading(false);
    }
  }

  function handleShare() {
    const summary = `AstroDev Love Compatibility (${oneName} & ${twoName}): ${result.overallScore}% overall resonance!`;
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(summary).catch(() => undefined);
    }
    toast.success('Compatibility result copied to clipboard.');
  }

  return (
    <PublicShell>
      <div className="max-w-[1200px] mx-auto px-4 md:px-8 py-8 space-y-10">
        <div>
          <Badge tone="saffron">Vedic & Numerology Resonance</Badge>
          <h1 className="font-display text-display-mobile md:text-display text-white mt-2">
            Love Calculator
          </h1>
          <p className="text-body-lg text-[#c5b49d]">
            Discover emotional, communicative, and long-term partnership resonance.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <form onSubmit={handleCompute} className="lg:col-span-5 space-y-4">
            <Card className="space-y-4">
              <h2 className="font-headline-md text-title text-[#f7ee7a]">Partner 1</h2>
              <Input label="Name" value={oneName} onChange={(e) => setOneName(e.target.value)} required />
              <Input label="Date of Birth" type="date" value={oneDate} onChange={(e) => setOneDate(e.target.value)} required />
            </Card>
            <Card className="space-y-4">
              <h2 className="font-headline-md text-title text-[#ffb780]">Partner 2</h2>
              <Input label="Name" value={twoName} onChange={(e) => setTwoName(e.target.value)} required />
              <Input label="Date of Birth" type="date" value={twoDate} onChange={(e) => setTwoDate(e.target.value)} required />
            </Card>
            <Button type="submit" shimmer isLoading={loading} className="w-full">
              Calculate Compatibility →
            </Button>
          </form>

          <Card elevated className="lg:col-span-7 space-y-6">
            <div className="flex flex-col sm:flex-row items-center justify-between gap-6 border-b border-[#3f301d] pb-6">
              <RingGauge
                value={result.overallScore}
                max={100}
                label={`${result.overallScore}%`}
                sublabel="Resonance"
                size={140}
              />
              <div className="flex-1 space-y-2 text-center sm:text-left">
                <Badge tone="emerald">Vedic Verified Match</Badge>
                <h2 className="font-headline-lg text-headline-lg text-white">
                  {oneName} & {twoName}
                </h2>
                <p className="text-body-sm text-[#c5b49d]">
                  Life Path Numbers: <strong className="text-[#f7ee7a]">{result.lifePathOne}</strong> &{' '}
                  <strong className="text-[#ffb780]">{result.lifePathTwo}</strong>
                </p>
                <div className="flex flex-wrap justify-center sm:justify-start gap-2 pt-1">
                  <Button type="button" size="sm" variant="outline" onClick={handleShare}>
                    <MaterialIcon name="share" className="text-[16px]" />
                    Share Result
                  </Button>
                  <Link href="/kundli-matching">
                    <Button type="button" size="sm">
                      Check 36-Guna Ashtakoot →
                    </Button>
                  </Link>
                </div>
              </div>
            </div>

            <div className="space-y-4">
              <ProgressBar label="Emotional Harmony" value={result.emotionalHarmony} barClassName="bg-[#f08a2c]" />
              <ProgressBar label="Communication & Understanding" value={result.communicationScore} barClassName="bg-[#f7ee7a]" />
              <ProgressBar label="Long-Term Stability" value={result.longTermStability} barClassName="bg-[#5edf7e]" />
            </div>

            <p className="text-xs text-[#7e6c55]">{result.methodologyNote}</p>
          </Card>
        </div>
      </div>
    </PublicShell>
  );
}
