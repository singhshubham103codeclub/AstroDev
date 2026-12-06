import React from 'react';
import Link from 'next/link';
import { Badge, Card } from '@astrodev/ui';
import { PublicShell } from '@/components/layout/PublicShell';

const FAQS = [
  {
    q: 'How does the First Chat FREE work?',
    a: 'Every newly verified seeker receives up to 5 minutes of complimentary 1-on-1 chat guidance with Acharya Dev Sharma before per-minute Dakshina billing begins.',
  },
  {
    q: 'How are Kundli calculations performed?',
    a: 'All charts use Lahiri (Chitrapaksha) Ayanamsa with VSOP87/ELP2000 planetary ephemeris coordinates. Calculated planetary positions are strictly separated from interpretive remedies.',
  },
  {
    q: 'What if my audio or video call disconnects?',
    a: 'Our consultation workspace tracks heartbeats and bills only verified active minutes. Unconsumed wallet balance remains safely in your ledger.',
  },
];

export default function HelpPage() {
  return (
    <PublicShell>
      <div className="max-w-5xl mx-auto px-4 md:px-8 py-8 space-y-8">
        <div>
          <Badge tone="gold">Support & Guidance</Badge>
          <h1 className="font-display text-display-mobile md:text-display text-white mt-2">
            How can we guide you today?
          </h1>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {[
            { title: 'Booking & Slots', href: '/book' },
            { title: 'Wallet & Refunds', href: '/wallet' },
            { title: 'Terms & Privacy', href: '/terms' },
          ].map((c) => (
            <Link key={c.title} href={c.href}>
              <Card interactive className="font-headline-md text-title text-white">{c.title} →</Card>
            </Link>
          ))}
        </div>

        <div className="space-y-4">
          <h2 className="font-headline-lg text-headline-lg text-white">Frequently Asked Questions</h2>
          {FAQS.map((f) => (
            <Card key={f.q} className="space-y-2">
              <h3 className="font-headline-md text-title text-[#f7ee7a]">{f.q}</h3>
              <p className="text-body-md text-[#c5b49d]">{f.a}</p>
            </Card>
          ))}
        </div>
      </div>
    </PublicShell>
  );
}
