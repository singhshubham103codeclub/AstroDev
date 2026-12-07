'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { Badge, Button, Card, Tabs } from '@astrodev/ui';
import { PublicShell } from '@/components/layout/PublicShell';

const POLICY_SECTIONS = {
  terms: [
    {
      id: 'sec-1',
      title: '1. Introduction & Acceptance of Vedic Terms',
      body: 'AstroDev provides authentic Vedic Jyotish consultations, algorithmic ephemeris charts, and traditional Varanasi Sankalp rituals strictly for spiritual and personal reflection.',
    },
    {
      id: 'sec-2',
      title: '2. Shastric Disclaimer & Nature of Guidance',
      body: 'Astronomical coordinates follow Lahiri Chitrapaksha ephemeris standards. Interpretive remedies and spiritual counsel do not substitute licensed medical, legal, psychiatric, or financial advice.',
    },
    {
      id: 'sec-3',
      title: '3. Single-Acharya Authenticity & Conduct',
      body: 'All consultations are delivered directly within Acharya Dev Sharma’s Sanctuary. Respectful dialogue is required in chat, audio, and video sessions.',
    },
    {
      id: 'sec-4',
      title: '4. Birth Data Privacy & Encryption',
      body: 'Your birth dates, times, coordinates, and consultation transcripts are encrypted and stored solely for your Kundli Sanctuary Vault and never sold to brokers.',
    },
    {
      id: 'sec-5',
      title: '5. Governing Law & Varanasi Jurisdiction',
      body: 'These terms are governed by the laws of India, with exclusive jurisdiction in the courts of Varanasi, Uttar Pradesh.',
    },
  ],
  privacy: [
    {
      id: 'sec-1',
      title: '1. Data Collected for Ephemeris Calculations',
      body: 'We collect only essential identity fields (name, verified phone/email) and birth parameters needed to calculate Lahiri coordinates and deliver booked services.',
    },
    {
      id: 'sec-2',
      title: '2. Session Confidentiality & Transcript Vault',
      body: 'Consultation chat histories and prescribed remedies are encrypted at rest and accessible only to you and the assigned Acharya.',
    },
    {
      id: 'sec-3',
      title: '3. Account Deletion & Data Export',
      body: 'You may manage or soft-delete family birth profiles anytime from your Customer Dashboard or request complete export via our Grievance Officer.',
    },
  ],
  refunds: [
    {
      id: 'sec-1',
      title: '1. Double-Entry Dakshina Wallet Assurance',
      body: 'Every wallet credit, booking hold, consultation debit, and refund is recorded atomically inside PostgreSQL ledger transactions.',
    },
    {
      id: 'sec-2',
      title: '2. Disconnections & Unused Hold Releases',
      body: 'Per-minute billing stops automatically on disconnection. Any unused booking hold is released instantly back to your available wallet balance.',
    },
    {
      id: 'sec-3',
      title: '3. Cancellation & Satisfaction Audit',
      body: 'Scheduled bookings cancelled prior to session start release locked funds immediately. 1–2★ consultation reviews trigger an automatic audit for fair Dakshina refund.',
    },
  ],
};

export default function TermsPage() {
  const [policyTab, setPolicyTab] = useState<'terms' | 'privacy' | 'refunds'>('terms');
  const sections = POLICY_SECTIONS[policyTab];

  return (
    <PublicShell>
      <div className="max-w-[1200px] mx-auto px-4 md:px-8 py-8 space-y-8">
        <div className="space-y-3">
          <Badge tone="gold">Sansthan Governance • Ref #ASTRO-LEGAL-2026-V4</Badge>
          <h1 className="font-display text-display-mobile md:text-display text-white">
            Terms of Service & Shastric Policy
          </h1>
          <p className="text-body-sm text-[#c5b49d]">
            Last updated: October 14, 2026 • Effective Date: January 1, 2026
          </p>
        </div>

        <Tabs
          value={policyTab}
          onChange={setPolicyTab}
          items={[
            { key: 'terms', label: 'Terms of Service' },
            { key: 'privacy', label: 'Privacy Policy' },
            { key: 'refunds', label: 'Dakshina & Refunds' },
          ]}
        />

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left Sticky TOC */}
          <Card className="lg:col-span-4 lg:sticky lg:top-32 space-y-4">
            <h2 className="font-headline-md text-title text-white">Table of Contents</h2>
            <nav className="space-y-2 text-body-sm">
              {sections.map((s) => (
                <a
                  key={s.id}
                  href={`#${s.id}`}
                  className="block text-[#c5b49d] hover:text-[#f7ee7a] transition-colors"
                >
                  {s.title}
                </a>
              ))}
            </nav>
            <div className="pt-4 border-t border-[#3f301d] space-y-1 text-xs text-[#c5b49d]">
              <div className="font-semibold text-white">Grievance Officer</div>
              <div>Pt. Raghavendra Shastri</div>
              <div className="text-[#f7ee7a]">grievance@astrodev.com</div>
            </div>
          </Card>

          {/* Right Reader */}
          <div className="lg:col-span-8 space-y-5">
            <Card elevated className="border-[#f7ee7a]/30 space-y-2">
              <div className="text-label-sm text-[#f7ee7a] uppercase">
                Sacred Summary: Key Principles at a Glance
              </div>
              <ul className="text-body-sm text-[#f3e0c4] space-y-1">
                <li>• Transparent per-minute billing with automatic disconnect protection.</li>
                <li>• 100% birth chart privacy — zero third-party data resale.</li>
                <li>• Authentic Lahiri calculations strictly separated from spiritual remedies.</li>
              </ul>
            </Card>

            {sections.map((sec) => (
              <Card key={sec.id} id={sec.id} className="space-y-2 scroll-mt-32">
                <h2 className="font-headline-md text-title text-[#f7ee7a]">{sec.title}</h2>
                <p className="text-body-md text-[#c5b49d] leading-relaxed">{sec.body}</p>
              </Card>
            ))}

            <div className="flex justify-between items-center pt-2">
              <Link href="/help">
                <Button variant="outline" size="sm">Need Legal Clarification? →</Button>
              </Link>
              <a href="#top" className="text-xs text-[#f7ee7a] hover:underline">
                Back to Top ↑
              </a>
            </div>
          </div>
        </div>
      </div>
    </PublicShell>
  );
}
