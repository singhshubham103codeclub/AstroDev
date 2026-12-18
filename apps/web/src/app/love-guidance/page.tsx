import { TrialText } from '@/components/PlatformConfig';
import React from 'react';
import Link from 'next/link';
import { Badge, Button, Card, MaterialIcon } from '@astrodev/ui';
import { PublicShell } from '@/components/layout/PublicShell';

const LOVE_QUESTIONS = [
  'When will my marriage Yog activate in Vimshottari Dasha?',
  'Is Mangal Dosha causing delays or repeated misunderstandings?',
  'How compatible are our Moon Nakshatras & D-9 Navamsha charts?',
  'Is a reconciliation likely during upcoming Venus (Shukra) transit?',
  'Should we proceed with a love marriage or family introduction now?',
  'What spiritual remedies harmonize 7th house Rahu-Ketu tension?',
];

export default function LoveGuidancePage() {
  return (
    <PublicShell>
      <div className="max-w-[1280px] mx-auto px-4 md:px-8 py-8 pb-24 lg:pb-12 space-y-10">
        {/* 2-Col Hero Card matching index.html_16 */}
        <Card elevated className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-7 space-y-4">
            <Badge tone="saffron">Venus (Shukra) & 7th House Synastry</Badge>
            <h1 className="font-display text-display-mobile md:text-display text-white">
              Love & Relationship Guidance
            </h1>
            <p className="text-body-lg text-[#c5b49d]">
              Compassionate Vedic counseling for relationship clarity, reconciliation timing,
              and marriage readiness directly with Acharya Dev Sharma.
            </p>
            <div className="flex items-center gap-2 text-xs text-[#5edf7e]">
              <span className="w-2 h-2 rounded-full bg-[#5edf7e] animate-pulse" />
              <span>Online Now • 4,280+ Love & Relationship Sessions Resolved</span>
            </div>
            <div className="flex flex-wrap gap-3 pt-2">
              <Link href="/book?format=CHAT&topic=Love%20%26%20Relationship&instant=true">
                <Button shimmer><TrialText fallback="Chat on This Topic →">Start Free Chat on This Topic →</TrialText></Button>
              </Link>
              <Link href="/book?format=AUDIO&topic=Love%20%26%20Relationship">
                <Button variant="secondary">Book Voice Call @ ₹31/m</Button>
              </Link>
            </div>
          </div>

          <div className="lg:col-span-5 rounded-2xl bg-[#150d01] border border-[#3f301d] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-label-sm text-[#f7ee7a] uppercase">
                Planetary Synastry Matrix (D-9)
              </span>
              <Badge tone="emerald">96.8% Clarity</Badge>
            </div>
            <div className="grid grid-cols-2 gap-3 text-center">
              <div className="rounded-xl bg-[#191004] border border-[#3f301d] p-3">
                <div className="text-xs text-[#c5b49d]">Shukra (Venus)</div>
                <div className="font-headline-md text-title text-[#f7ee7a]">Swakshetra</div>
                <div className="text-[11px] text-[#5edf7e]">7th Lord Alignment</div>
              </div>
              <div className="rounded-xl bg-[#191004] border border-[#3f301d] p-3">
                <div className="text-xs text-[#c5b49d]">Mangal (Mars)</div>
                <div className="font-headline-md text-title text-[#ffb780]">Balanced</div>
                <div className="text-[11px] text-[#c5b49d]">D-9 Cancellation Checked</div>
              </div>
            </div>
            <Link href="/love-calculator" className="block">
              <Button variant="outline" size="sm" className="w-full">
                Try Free Love Calculator →
              </Button>
            </Link>
          </div>
        </Card>

        {/* Common Questions */}
        <section className="space-y-4">
          <h2 className="font-headline-lg text-headline-lg text-white">
            Common Questions Querents Ask About Love
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {LOVE_QUESTIONS.map((q) => (
              <Link key={q} href={`/book?topic=Love%20%26%20Relationship`}>
                <Card interactive className="h-full flex items-start gap-3">
                  <MaterialIcon name="favorite" className="text-[#f08a2c] text-[20px] mt-0.5" />
                  <span className="text-body-md text-[#f3e0c4]">{q}</span>
                </Card>
              </Link>
            ))}
          </div>
        </section>

        {/* 3-Step Approach */}
        <section className="space-y-4">
          <h2 className="font-headline-lg text-headline-lg text-white">
            How Acharya Dev Approaches Love Guidance
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {[
              { step: '01', title: 'D-1 & D-9 Navamsha Comparison', desc: 'Evaluates both Lagna attraction and deeper Navamsha marital longevity.' },
              { step: '02', title: 'Antardasha Timing', desc: 'Pinpoints exact Venus, Jupiter, and 7th-lord periods activating commitment.' },
              { step: '03', title: 'Practical Vedic Upaya', desc: 'Non-superstitious Mantras and Friday discipline — zero fear tactics.' },
            ].map((item) => (
              <Card key={item.step} className="space-y-2">
                <span className="font-display text-headline-md text-[#f7ee7a]">{item.step}</span>
                <h3 className="font-headline-md text-title text-white">{item.title}</h3>
                <p className="text-body-sm text-[#c5b49d]">{item.desc}</p>
              </Card>
            ))}
          </div>
        </section>

        {/* Mobile Sticky CTA */}
        <div className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#150d01]/95 border-t border-[#3f301d] p-3 flex items-center gap-3">
          <Link href="/book?format=CHAT&topic=Love%20%26%20Relationship&instant=true" className="flex-1">
            <Button size="sm" shimmer className="w-full"><TrialText fallback="Start Chat">First Chat FREE</TrialText></Button>
          </Link>
          <Link href="/kundli-matching" className="flex-1">
            <Button size="sm" variant="outline" className="w-full">Match Kundli</Button>
          </Link>
        </div>
      </div>
    </PublicShell>
  );
}
