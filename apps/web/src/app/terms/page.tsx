import React from 'react';
import { Badge, Card } from '@astrodev/ui';
import { PublicShell } from '@/components/layout/PublicShell';

export default function TermsPage() {
  return (
    <PublicShell>
      <div className="max-w-4xl mx-auto px-4 md:px-8 py-8 space-y-6">
        <Badge tone="gold">Sansthan Governance</Badge>
        <h1 className="font-display text-display-mobile md:text-display text-white">
          Terms of Service & Shastric Policy
        </h1>
        {[
          {
            title: '1. Introduction & Acceptance of Vedic Terms',
            body: 'AstroDev provides authentic Vedic Jyotish consultations, algorithmic ephemeris charts, and traditional Varanasi Sankalp rituals strictly for spiritual and personal reflection.',
          },
          {
            title: '2. Shastric Disclaimer & Nature of Guidance',
            body: 'Astronomical calculations follow Lahiri Chitrapaksha ephemeris standards. Interpretive guidance does not replace licensed medical, legal, or financial counsel.',
          },
          {
            title: '3. Dakshina Wallet & Refund Assurance',
            body: 'All wallet credits and consultation debits are recorded in an immutable double-entry ledger. Confirmed payments are verified cryptographically on our backend servers.',
          },
        ].map((sec) => (
          <Card key={sec.title} className="space-y-2">
            <h2 className="font-headline-md text-title text-[#f7ee7a]">{sec.title}</h2>
            <p className="text-body-md text-[#c5b49d]">{sec.body}</p>
          </Card>
        ))}
      </div>
    </PublicShell>
  );
}
