'use client';

import React, { useState } from 'react';
import { Badge, Button, Card, Input } from '@astrodev/ui';
import { calculateLoveCompatibility } from '@astrodev/utils';
import { PublicShell } from '@/components/layout/PublicShell';

export default function LoveCalculatorPage() {
  const [oneName, setOneName] = useState('Aarav');
  const [oneDate, setOneDate] = useState('1995-05-12');
  const [twoName, setTwoName] = useState('Ananya');
  const [twoDate, setTwoDate] = useState('1997-08-19');
  const [result, setResult] = useState(() =>
    calculateLoveCompatibility('Aarav', '1995-05-12', 'Ananya', '1997-08-19'),
  );

  function handleCompute(e: React.FormEvent) {
    e.preventDefault();
    setResult(calculateLoveCompatibility(oneName, oneDate, twoName, twoDate));
  }

  return (
    <PublicShell>
      <div className="max-w-5xl mx-auto px-4 md:px-8 py-8 space-y-8">
        <div>
          <Badge tone="saffron">Vedic & Numerology Resonance</Badge>
          <h1 className="font-display text-display-mobile md:text-display text-white mt-2">
            Love Calculator
          </h1>
          <p className="text-body-lg text-[#c5b49d]">
            Discover emotional, communicative, and long-term partnership resonance.
          </p>
        </div>

        <form onSubmit={handleCompute} className="grid grid-cols-1 md:grid-cols-2 gap-6">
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
          <div className="md:col-span-2 flex justify-center">
            <Button type="submit" shimmer>Calculate Compatibility</Button>
          </div>
        </form>

        <Card elevated className="space-y-5 text-center">
          <div className="text-label-sm uppercase text-[#c5b49d]">Overall Resonance</div>
          <div className="font-display text-5xl text-[#f7ee7a]">{result.overallScore}%</div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-left">
            <div className="rounded-xl bg-[#150d01] border border-[#3f301d] p-4">
              <div className="text-xs text-[#c5b49d]">Emotional Harmony</div>
              <div className="font-headline-md text-title text-white">{result.emotionalHarmony}%</div>
            </div>
            <div className="rounded-xl bg-[#150d01] border border-[#3f301d] p-4">
              <div className="text-xs text-[#c5b49d]">Communication</div>
              <div className="font-headline-md text-title text-white">{result.communicationScore}%</div>
            </div>
            <div className="rounded-xl bg-[#150d01] border border-[#3f301d] p-4">
              <div className="text-xs text-[#c5b49d]">Long-Term Stability</div>
              <div className="font-headline-md text-title text-[#5edf7e]">{result.longTermStability}%</div>
            </div>
          </div>
          <p className="text-xs text-[#7e6c55]">{result.methodologyNote}</p>
        </Card>
      </div>
    </PublicShell>
  );
}
