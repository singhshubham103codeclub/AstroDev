'use client';

import React, { useState } from 'react';
import { Badge, Button, Card, Input } from '@astrodev/ui';
import { PublicShell } from '@/components/layout/PublicShell';
import { apiRequest } from '@/lib/api';
import { useAuthStore } from '@/store/auth.store';

const POOJAS = [
  {
    slug: 'maha-mrityunjaya-jaap',
    name: 'Maha Mrityunjaya Jaap & Hawan',
    price: '₹5,100',
    desc: '1,25,000 Vedic mantra recitations in Kashi for health protection & longevity.',
  },
  {
    slug: 'navagraha-shanti-pooja',
    name: 'Navagraha Shanti Anushthan',
    price: '₹3,100',
    desc: 'Nine-planet pacification ritual tailored to afflicted Dashas & Doshas.',
  },
];

export default function PoojaPage() {
  const { accessToken } = useAuthStore();
  const [selectedSlug, setSelectedSlug] = useState(POOJAS[0]!.slug);
  const [sankalpName, setSankalpName] = useState('Rahul Verma');
  const [gotra, setGotra] = useState('Kashyap');
  const [preferredDate, setPreferredDate] = useState(new Date().toISOString().slice(0, 10));
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleBookPooja(e: React.FormEvent) {
    e.preventDefault();
    setMessage(null);
    setError(null);
    if (!accessToken) {
      setError('Please sign in and ensure sufficient wallet balance to book a personal Sankalp.');
      return;
    }
    setLoading(true);
    try {
      const order = await apiRequest<{ id: string }>('/astrology/pooja', {
        method: 'POST',
        token: accessToken,
        body: JSON.stringify({
          serviceId: selectedSlug,
          sankalpName,
          gotra,
          preferredDate,
        }),
      });
      setMessage(`Sacred Sankalp confirmed! Order ID: ${order.id}`);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <PublicShell>
      <div className="max-w-6xl mx-auto px-4 md:px-8 py-8 space-y-8">
        <div>
          <Badge tone="gold">Kashi Vedic Rituals</Badge>
          <h1 className="font-display text-display-mobile md:text-display text-white mt-2">
            Book a Personal Vedic Pooja
          </h1>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {POOJAS.map((p) => (
            <button
              key={p.slug}
              type="button"
              onClick={() => setSelectedSlug(p.slug)}
              className={`text-left rounded-2xl p-6 border transition-all ${
                selectedSlug === p.slug
                  ? 'bg-[#281b0a] border-[#f7ee7a]'
                  : 'bg-[#191004] border-[#3f301d]'
              }`}
            >
              <div className="flex justify-between items-center">
                <h2 className="font-headline-md text-headline-md text-white">{p.name}</h2>
                <span className="font-bold text-[#f7ee7a]">{p.price}</span>
              </div>
              <p className="text-body-sm text-[#c5b49d] mt-2">{p.desc}</p>
            </button>
          ))}
        </div>

        <Card elevated>
          <h2 className="font-headline-md text-headline-md text-white mb-4">
            Sacred Booking Console
          </h2>
          <form onSubmit={handleBookPooja} className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
            <Input label="Sankalp Name" value={sankalpName} onChange={(e) => setSankalpName(e.target.value)} required />
            <Input label="Gotra" value={gotra} onChange={(e) => setGotra(e.target.value)} />
            <Input label="Preferred Date" type="date" value={preferredDate} onChange={(e) => setPreferredDate(e.target.value)} required />
            <div className="sm:col-span-3 space-y-3">
              {error ? <p className="text-body-sm text-error">{error}</p> : null}
              {message ? <p className="text-body-sm text-tertiary">{message}</p> : null}
              <Button type="submit" shimmer isLoading={loading}>
                Confirm Vedic Pooja Sankalp
              </Button>
            </div>
          </form>
        </Card>
      </div>
    </PublicShell>
  );
}
