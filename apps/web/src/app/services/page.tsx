import React from 'react';
import Link from 'next/link';
import { Badge, Card, MaterialIcon } from '@astrodev/ui';
import { PublicShell } from '@/components/layout/PublicShell';

export default function ServicesPage() {
  return (
    <PublicShell>
      <div className="max-w-6xl mx-auto px-4 md:px-8 py-8 space-y-10">
        <div>
          <Badge tone="gold">Direct 1-on-1 Guidance — No Marketplace Middlemen</Badge>
          <h1 className="font-display text-display-mobile md:text-display text-white mt-2">
            Our Services & Sacred Offerings
          </h1>
          <p className="text-body-lg text-[#c5b49d] max-w-2xl">
            Every offering is conducted directly under Acharya Dev Sharma’s Kashi Jyotish lineage.
          </p>
        </div>

        <section className="space-y-4">
          <h2 className="font-headline-lg text-headline-lg text-white">Free Algorithmic Vedic Tools</h2>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            {[
              { title: 'Free Janam Kundli', href: '/free-kundli', icon: 'auto_awesome' },
              { title: 'Kundli Matching', href: '/kundli-matching', icon: 'diversity_1' },
              { title: 'Today’s Panchang', href: '/panchang', icon: 'sunny' },
              { title: 'Astrology Calculators', href: '/calculators', icon: 'calculate' },
            ].map((item) => (
              <Link key={item.title} href={item.href}>
                <Card interactive className="h-full flex items-center gap-3">
                  <MaterialIcon name={item.icon} className="text-[#f7ee7a] text-[24px]" />
                  <span className="font-headline-md text-title text-white">{item.title}</span>
                </Card>
              </Link>
            ))}
          </div>
        </section>

        <section className="space-y-4">
          <h2 className="font-headline-lg text-headline-lg text-white">
            Direct 1-on-1 Consultations & Rituals
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {[
              { title: 'Chat / Audio / Video Consultations', desc: 'Starting ₹21/min • First 5 min FREE', href: '/book' },
              { title: 'Tarot Reading Spreads', desc: '3-Card & Celtic Cross intuitive guidance', href: '/tarot' },
              { title: 'Vedic Pooja & Hawan', desc: 'Maha Mrityunjaya & Navagraha Shanti in Kashi', href: '/pooja' },
            ].map((s) => (
              <Link key={s.title} href={s.href}>
                <Card interactive className="h-full space-y-2">
                  <h3 className="font-headline-md text-headline-md text-white">{s.title}</h3>
                  <p className="text-body-sm text-[#c5b49d]">{s.desc}</p>
                  <span className="text-label-md text-[#f7ee7a] inline-block pt-2">Explore →</span>
                </Card>
              </Link>
            ))}
          </div>
        </section>
      </div>
    </PublicShell>
  );
}
