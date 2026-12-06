import React from 'react';
import Link from 'next/link';
import { Badge, Button, Card, MaterialIcon } from '@astrodev/ui';
import { PublicShell } from '@/components/layout/PublicShell';

export default function AstrologerProfilePage() {
  return (
    <PublicShell>
      <div className="max-w-6xl mx-auto px-4 md:px-8 py-8 space-y-10">
        <Card elevated className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-4">
            <img
              src="/images/acharya-meditation-thumb.png"
              alt="Acharya Dev Sharma"
              className="w-full aspect-square rounded-2xl object-cover border border-[#f7ee7a]/30"
            />
          </div>
          <div className="lg:col-span-8 space-y-4">
            <Badge tone="emerald">Online Now • Verified Sanctuary Acharya</Badge>
            <h1 className="font-display text-display-mobile md:text-display text-white">
              Talk to Acharya Dev Sharma
            </h1>
            <p className="text-body-lg text-[#c5b49d]">
              18+ Years Experience • Kashi Vidvat Parishad Lineage • English, Hindi & Sanskrit
            </p>
            <p className="text-body-md text-[#f3e0c4]">
              Acharya Dev Sharma specializes in Parashari Jyotish, Ashtakoot marriage compatibility,
              Navamsha (D-9) timing, and non-superstitious Vedic remedies focused on clarity and
              karmic alignment.
            </p>
            <div className="flex flex-wrap gap-3 pt-2">
              <Link href="/book?format=CHAT"><Button shimmer>Chat • ₹21/min</Button></Link>
              <Link href="/book?format=AUDIO"><Button variant="secondary">Audio • ₹31/min</Button></Link>
              <Link href="/book?format=VIDEO"><Button variant="outline">Video • ₹41/min</Button></Link>
            </div>
          </div>
        </Card>

        <section className="space-y-4">
          <h2 className="font-headline-lg text-headline-lg text-white">Three Ways to Consult</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {[
              { icon: 'chat', title: 'Encrypted Chat', rate: '₹21/min', desc: 'Ideal for quick questions & written remedies.' },
              { icon: 'call', title: 'Private Audio Call', rate: '₹31/min', desc: 'Deep conversation from anywhere in the world.' },
              { icon: 'videocam', title: 'Video Kundli Suite', rate: '₹41/min', desc: 'Live screen-shared D-1 & D-9 divisional walkthrough.' },
            ].map((m) => (
              <Card key={m.title} className="space-y-2">
                <MaterialIcon name={m.icon} className="text-3xl text-[#f7ee7a]" />
                <h3 className="font-headline-md text-title text-white">{m.title}</h3>
                <div className="text-label-md text-[#f08a2c]">{m.rate}</div>
                <p className="text-body-sm text-[#c5b49d]">{m.desc}</p>
              </Card>
            ))}
          </div>
        </section>
      </div>
    </PublicShell>
  );
}
