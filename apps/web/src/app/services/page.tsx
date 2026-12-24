'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Badge, Button, Card, MaterialIcon, Modal, Tabs } from '@astrodev/ui';
import { ServiceCategory } from '@astrodev/types';
import { formatInrFromPaise } from '@astrodev/utils';
import { PublicShell } from '@/components/layout/PublicShell';
import { FALLBACK_SERVICES, fetchCatalogServices } from '@/services/astrology.service';

const FREE_TOOLS = [
  { title: 'Free Janam Kundli', desc: 'Lahiri D-1 Lagna, D-9 Navamsha & 9-Graha coordinates.', href: '/free-kundli', icon: 'auto_awesome' },
  { title: 'Kundli Matching', desc: '36-Guna Ashtakoot Milan & Nadi/Manglik check.', href: '/kundli-matching', icon: 'diversity_1' },
  { title: 'Daily & Monthly Horoscope', desc: 'Sidereal Moon-sign Gochar forecasts.', href: '/horoscope', icon: 'brightness_5' },
  { title: 'Today’s Panchang', desc: 'Tithi, Nakshatra, Abhijit Muhurat & Choghadiya.', href: '/panchang', icon: 'sunny' },
  { title: 'Love Compatibility', desc: 'Vedic resonance & emotional synastry meter.', href: '/love-calculator', icon: 'favorite' },
  { title: 'Astrology Calculators', desc: 'Rashi, Nakshatra, Manglik, Sade Sati & Rudraksha.', href: '/calculators', icon: 'calculate' },
];

const DOSSIER_PREVIEWS: Record<string, { title: string; pages: string; contents: string[] }> = {
  'janam-kundli-dossier': {
    title: 'Comprehensive Janam Kundli Dossier',
    pages: '24 Pages • PDF',
    contents: ['Lagna (D-1) & Navamsha (D-9) Diagrams', 'Shadbala & Ashtakavarga Strength Tables', '120-Year Vimshottari Mahadasha & Antardasha', 'Personalized Mantra & Lifestyle Remedies'],
  },
  'yearly-2026-forecast': {
    title: 'Yearly 2026 Varshaphala Forecast',
    pages: '18 Pages • PDF',
    contents: ['Tajika Varshaphala & Muntha Placement', 'Month-by-Month Career & Finance Windows', 'Jupiter & Saturn Transit Impact Dates', 'Shubh Muhurat Dates for 2026'],
  },
  'gemstone-advisory': {
    title: 'Vedic Gemstone & Ratna Advisory',
    pages: '10 Pages • PDF',
    contents: ['Lagna-Benefic vs Functional Malefic Screening', 'Exact Ratti/Carat Weight & Metal Ring Choice', 'Prana Pratishtha Mantra & Muhurat', 'Safe Non-Gemstone Alternatives'],
  },
};

export default function ServicesPage() {
  const [filter, setFilter] = useState<'ALL' | 'FREE' | 'CONSULTATION' | 'DOSSIER' | 'POOJA'>('ALL');
  const [sampleSlug, setSampleSlug] = useState<string | null>(null);

  const servicesQuery = useQuery({
    queryKey: ['catalog-services'],
    queryFn: () => fetchCatalogServices(),
  });

  const services = servicesQuery.data ?? FALLBACK_SERVICES;
  const consultations = services.filter((s) => s.category === ServiceCategory.CONSULTATION);
  const dossiers = services.filter((s) => s.category === ServiceCategory.DOSSIER);
  const poojas = services.filter((s) => s.category === ServiceCategory.POOJA);
  const sampleInfo = sampleSlug ? DOSSIER_PREVIEWS[sampleSlug] ?? DOSSIER_PREVIEWS['janam-kundli-dossier'] : null;

  return (
    <PublicShell>
      <div className="max-w-[1280px] mx-auto px-4 md:px-8 py-8 space-y-10">
        <div className="space-y-3">
          <Badge tone="gold">Direct 1-on-1 Guidance — No Marketplace Middlemen</Badge>
          <h1 className="font-display text-display-mobile md:text-display text-white">
            Our Services & Sacred Offerings
          </h1>
          <p className="text-body-lg text-[#c5b49d] max-w-2xl">
            Every consultation, dossier, and Kashi ritual is overseen directly by Acharya Dev Sharma.
          </p>
        </div>

        {/* Sticky Category Filter Bar */}
        <div className="sticky top-[112px] z-20 bg-[#110b02]/95 backdrop-blur-md py-3 border-y border-[#3f301d]/60">
          <Tabs
            value={filter}
            onChange={setFilter}
            items={[
              { key: 'ALL', label: 'All Services', count: 6 + services.length },
              { key: 'FREE', label: 'Free Tools', count: FREE_TOOLS.length },
              { key: 'CONSULTATION', label: 'Consultations', count: consultations.length },
              { key: 'DOSSIER', label: 'Reports & Dossiers', count: dossiers.length },
              { key: 'POOJA', label: 'Pooja & Remedies', count: poojas.length },
            ]}
          />
        </div>

        {/* Free Algorithmic Vedic Tools */}
        {filter === 'ALL' || filter === 'FREE' ? (
          <section className="space-y-4">
            <h2 className="font-headline-lg text-headline-lg text-white">
              Free Algorithmic Vedic Tools
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {FREE_TOOLS.map((item) => (
                <Link key={item.title} href={item.href}>
                  <Card interactive className="h-full space-y-3">
                    <div className="flex items-center justify-between">
                      <MaterialIcon name={item.icon} className="text-[#f7ee7a] text-[26px]" />
                      <Badge tone="emerald">FREE</Badge>
                    </div>
                    <h3 className="font-headline-md text-title text-white">{item.title}</h3>
                    <p className="text-body-sm text-[#c5b49d]">{item.desc}</p>
                  </Card>
                </Link>
              ))}
            </div>
          </section>
        ) : null}

        {/* Personal Consultations */}
        {filter === 'ALL' || filter === 'CONSULTATION' ? (
          <section className="space-y-4">
            <h2 className="font-headline-lg text-headline-lg text-white">
              Personal 1-on-1 Consultations
            </h2>
            {consultations.length === 0 ? (
              <Card>
                <p className="text-body-sm text-[#c5b49d]">
                  No active consultation services are currently available. Please check back soon.
                </p>
              </Card>
            ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {consultations.map((s) => {
                const format = s.slug.includes('video')
                  ? 'VIDEO'
                  : s.slug.includes('audio')
                    ? 'AUDIO'
                    : 'CHAT';
                return (
                  <Card
                    key={s.id}
                    elevated={format === 'AUDIO'}
                    interactive
                    className="flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <Badge tone={format === 'AUDIO' ? 'saffron' : 'gold'}>
                          {format === 'AUDIO' ? 'Most Popular' : format}
                        </Badge>
                        <span className="font-headline-md text-title text-[#f7ee7a]">
                          {s.ratePerMinPaise
                            ? `${formatInrFromPaise(s.ratePerMinPaise)}/min`
                            : formatInrFromPaise(s.pricePaise)}
                        </span>
                      </div>
                      <h3 className="font-headline-md text-headline-md text-white">{s.name}</h3>
                      <p className="text-body-sm text-[#c5b49d]">{s.description}</p>
                    </div>
                    <Link href={`/book?format=${format}`}>
                      <Button size="sm" shimmer={format === 'CHAT'} className="w-full">
                        Book {format} Session →
                      </Button>
                    </Link>
                  </Card>
                );
              })}
            </div>
            )}
          </section>
        ) : null}

        {/* Dossiers & Reports */}
        {filter === 'ALL' || filter === 'DOSSIER' ? (
          <section className="space-y-4">
            <h2 className="font-headline-lg text-headline-lg text-white">
              Written Dossiers & Vedic Reports
            </h2>
            {dossiers.length === 0 ? (
              <Card>
                <p className="text-body-sm text-[#c5b49d]">
                  No written dossiers are currently available. Please check back soon.
                </p>
              </Card>
            ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {dossiers.map((d) => (
                <Card key={d.id} className="flex flex-col justify-between gap-4">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <Badge tone="neutral">PDF Report</Badge>
                      <span className="font-bold text-[#f7ee7a]">
                        {formatInrFromPaise(d.pricePaise)}
                      </span>
                    </div>
                    <h3 className="font-headline-md text-title text-white">{d.name}</h3>
                    <p className="text-body-sm text-[#c5b49d]">{d.description}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setSampleSlug(d.slug)}
                    >
                      Sample PDF
                    </Button>
                    <Link href="/free-kundli" className="flex-1">
                      <Button size="sm" className="w-full">
                        Order Report
                      </Button>
                    </Link>
                  </div>
                </Card>
              ))}
            </div>
            )}
          </section>
        ) : null}

        {/* Sacred Pooja Banner */}
        {filter === 'ALL' || filter === 'POOJA' ? (
          <section className="rounded-3xl bg-gradient-to-r from-[#281b0a] via-[#1f1506] to-[#150d01] border border-[#f08a2c]/50 p-6 md:p-8 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6">
            <div className="space-y-3 max-w-2xl">
              <Badge tone="saffron">Kashi Vidyapeeth Rituals ({poojas.length} Offerings)</Badge>
              <h2 className="font-headline-lg text-headline-lg text-white">
                Sacred Vedic Pooja & Anushthan in Varanasi
              </h2>
              <p className="text-body-md text-[#c5b49d]">
                Personal Sankalp rituals with 1080p HD live streaming and sanctified Prasad couriered
                to your doorstep.
              </p>
              <div className="flex flex-wrap gap-2">
                {poojas.slice(0, 5).map((p) => (
                  <span
                    key={p.id}
                    className="px-3 py-1 rounded-full bg-[#150d01] border border-[#3f301d] text-xs text-[#f3e0c4]"
                  >
                    {p.name} • {formatInrFromPaise(p.pricePaise)}
                  </span>
                ))}
              </div>
            </div>
            <div className="flex flex-wrap gap-3">
              <Link href="/pooja">
                <Button shimmer>Explore Vedic Poojas →</Button>
              </Link>
              <Link href="/book?topic=Health%20%26%20Dosha%20Remedies">
                <Button variant="outline">Speak with Acharya</Button>
              </Link>
            </div>
          </section>
        ) : null}

        {/* Sample Report Preview Modal */}
        <Modal
          open={Boolean(sampleSlug)}
          onClose={() => setSampleSlug(null)}
          title={sampleInfo?.title ?? 'Sample Report'}
        >
          {sampleInfo ? (
            <div className="space-y-4">
              <Badge tone="gold">{sampleInfo.pages}</Badge>
              <ul className="space-y-2 text-body-sm text-on-surface-variant">
                {sampleInfo.contents.map((item) => (
                  <li key={item} className="flex items-center gap-2">
                    <MaterialIcon name="check_circle" className="text-tertiary text-[18px]" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
              <div className="flex justify-end gap-3 pt-2">
                <Button variant="outline" size="sm" onClick={() => setSampleSlug(null)}>
                  Close
                </Button>
                <Link href="/free-kundli">
                  <Button size="sm">Generate Free Kundli Now</Button>
                </Link>
              </div>
            </div>
          ) : null}
        </Modal>
      </div>
    </PublicShell>
  );
}
