import React from 'react';
import Link from 'next/link';
import { Badge, Button, Card } from '@astrodev/ui';
import { PublicShell } from '@/components/layout/PublicShell';

export default function LoveGuidancePage() {
  return (
    <PublicShell>
      <div className="max-w-5xl mx-auto px-4 md:px-8 py-8 space-y-8">
        <div>
          <Badge tone="saffron">Venus (Shukra) & 7th House Synastry</Badge>
          <h1 className="font-display text-display-mobile md:text-display text-white mt-2">
            Love & Relationship Guidance
          </h1>
          <p className="text-body-lg text-[#c5b49d]">
            Compassionate Vedic counseling for relationship clarity, reconciliation timing, and marriage readiness.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <Card className="space-y-3">
            <h2 className="font-headline-md text-title text-white">Common Questions Querents Ask About Love</h2>
            <ul className="space-y-2 text-body-sm text-[#c5b49d]">
              <li>• When will my marriage Yog activate in Vimshottari Dasha?</li>
              <li>• Is Mangal Dosha causing delays or misunderstandings?</li>
              <li>• How compatible are our Moon Nakshatras & Navamsha charts?</li>
            </ul>
          </Card>
          <Card elevated className="space-y-4">
            <h2 className="font-headline-md text-title text-[#f7ee7a]">How Acharya Dev Approaches Love Guidance</h2>
            <p className="text-body-sm text-[#f3e0c4]">
              Rather than fear-based predictions, Acharya Dev Sharma compares both D-1 and D-9 charts,
              7th lord dignity, and upcoming Venus/Jupiter transits.
            </p>
            <div className="flex gap-3">
              <Link href="/book?topic=Love%20%26%20Relationship"><Button size="sm">Consult Now</Button></Link>
              <Link href="/love-calculator"><Button size="sm" variant="outline">Try Love Calculator</Button></Link>
            </div>
          </Card>
        </div>
      </div>
    </PublicShell>
  );
}
