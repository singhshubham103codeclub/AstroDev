'use client';

import { usePlatform } from '@/components/PlatformConfig';
import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Badge, Button, Card, Input, MaterialIcon, Tabs, Textarea, useToast } from '@astrodev/ui';
import { ServiceCategory } from '@astrodev/types';
import { formatInrFromPaise, formatIstDateTime } from '@astrodev/utils';
import { poojaOrderSchema } from '@astrodev/validations';
import { PublicShell } from '@/components/layout/PublicShell';
import {
  FALLBACK_SERVICES,
  createPoojaBooking,
  fetchCatalogServices,
  getMockPoojaOrders,
  type PoojaOrderRecord,
} from '@/services/astrology.service';
import { useAuthStore } from '@/store/auth.store';

const MUHURAT_WINDOWS = [
  { key: 'Brahmamuhurta (05:30 AM)', label: 'Brahmamuhurta • 05:30 AM IST' },
  { key: 'Abhijit (11:50 AM)', label: 'Abhijit Muhurat • 11:50 AM IST' },
  { key: 'Godhuli (06:00 PM)', label: 'Godhuli Vela • 06:00 PM IST' },
];

export default function PoojaPage() {
  const { paused, notice, explainError } = usePlatform();
  const toast = useToast();
  const { user, accessToken } = useAuthStore();
  const [categoryFilter, setCategoryFilter] = useState<'all' | 'health' | 'dosha' | 'prosperity'>('all');
  const [selectedSlug, setSelectedSlug] = useState('maha-mrityunjaya-jaap');
  const [sankalpName, setSankalpName] = useState('Rahul Verma');
  const [gotra, setGotra] = useState('Kashyap');
  const [preferredDate, setPreferredDate] = useState(new Date().toISOString().slice(0, 10));
  const [muhuratWindow, setMuhuratWindow] = useState(MUHURAT_WINDOWS[0]!.key);
  const [specialIntention, setSpecialIntention] = useState('');
  const [orders, setOrders] = useState<PoojaOrderRecord[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const attemptIdempotencyKeyRef = useRef<string | null>(null);

  useEffect(() => {
    attemptIdempotencyKeyRef.current = null;
  }, [selectedSlug, sankalpName, gotra, preferredDate, muhuratWindow, specialIntention]);

  const servicesQuery = useQuery({
    queryKey: ['pooja-services'],
    queryFn: () => fetchCatalogServices(ServiceCategory.POOJA),
  });

  useEffect(() => {
    setOrders(getMockPoojaOrders());
    if (user?.fullName) setSankalpName(user.fullName);
  }, [user?.fullName]);

  const allPoojas = (servicesQuery.data ?? FALLBACK_SERVICES).filter(
    (s) => s.category === ServiceCategory.POOJA,
  );

  const filteredPoojas = allPoojas.filter((p) => {
    if (categoryFilter === 'all') return true;
    if (categoryFilter === 'health') return p.slug.includes('mrityunjaya') || p.slug.includes('rudra');
    if (categoryFilter === 'dosha') return p.slug.includes('navagraha') || p.slug.includes('kaal') || p.slug.includes('vivah');
    return p.slug.includes('lakshmi') || p.slug.includes('sukta');
  });

  const selectedPooja = allPoojas.find((p) => p.slug === selectedSlug) ?? allPoojas[0];

  async function handleBookPooja(e: React.FormEvent) {
    e.preventDefault();
    setMessage(null);
    setError(null);
    if (!selectedPooja || paused || loading) return;

    if (!attemptIdempotencyKeyRef.current) {
      attemptIdempotencyKeyRef.current = `pooja_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    }
    const combinedIntention = `${muhuratWindow}${specialIntention ? ` — ${specialIntention}` : ''}`;
    const parsed = poojaOrderSchema.safeParse({
      serviceId: selectedPooja.id || selectedPooja.slug,
      sankalpName,
      gotra: gotra || undefined,
      preferredDate,
      specialIntention: combinedIntention,
      idempotencyKey: attemptIdempotencyKeyRef.current,
    });

    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Please check your Sankalp details.');
      return;
    }

    if (!accessToken) {
      setError('Please sign in and ensure sufficient wallet balance to book a personal Sankalp.');
      return;
    }

    setLoading(true);
    try {
      const order = await createPoojaBooking(parsed.data, accessToken);
      attemptIdempotencyKeyRef.current = null;
      setOrders(getMockPoojaOrders());
      setMessage(`Sacred Sankalp confirmed! Order ID: ${order.id}`);
      toast.success('Vedic Pooja Sankalp booked & Dakshina settled.');
    } catch (err) {
      const msg = explainError(err);
      setError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }

  return (
    <PublicShell>
      <div className="max-w-[1440px] mx-auto px-4 md:px-8 py-8 space-y-10">
        <div className="space-y-3">
          <Badge tone="gold">Kashi Vidyapeeth Sanctum Rituals</Badge>
          <h1 className="font-display text-display-mobile md:text-display text-white">
            Book a Personal Vedic Pooja
          </h1>
          <div className="flex flex-wrap gap-3 text-xs text-[#c5b49d]">
            {['100% Vedic Vidhi', 'Live 1080p Sankalp Stream', 'Couriered Prasad & Bhasma', 'Varanasi Acharyas'].map(
              (tag) => (
                <span
                  key={tag}
                  className="px-3 py-1 rounded-full bg-[#191004] border border-[#3f301d] text-[#f3e0c4]"
                >
                  ✓ {tag}
                </span>
              ),
            )}
          </div>
        </div>

        <Tabs
          value={categoryFilter}
          onChange={setCategoryFilter}
          items={[
            { key: 'all', label: 'All Poojas', count: allPoojas.length },
            { key: 'health', label: 'Health & Shiva' },
            { key: 'dosha', label: 'Dosha & Marriage' },
            { key: 'prosperity', label: 'Wealth & Prosperity' },
          ]}
        />

        {/* Pooja Catalog Grid */}
        {filteredPoojas.length === 0 ? (
          <Card>
            <p className="text-body-sm text-[#c5b49d]">
              {allPoojas.length === 0
                ? 'No Vedic Pooja offerings are currently available. Please check back soon.'
                : 'No Pooja ceremonies match this filter. Select All Poojas to view available rituals.'}
            </p>
          </Card>
        ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredPoojas.map((p) => {
            const active = selectedPooja?.slug === p.slug;
            return (
              <button
                key={p.slug}
                type="button"
                onClick={() => setSelectedSlug(p.slug)}
                className={`text-left rounded-2xl p-6 border transition-all ${
                  active
                    ? 'bg-[#281b0a] border-[#f7ee7a] shadow-[0_0_20px_rgba(247,238,122,0.18)]'
                    : 'bg-[#191004] border-[#3f301d] hover:border-[#f08a2c]/60'
                }`}
              >
                <div className="flex justify-between items-start gap-2">
                  <h2 className="font-headline-md text-headline-md text-white">{p.name}</h2>
                  <span className="font-bold text-[#f7ee7a] whitespace-nowrap">
                    {formatInrFromPaise(p.pricePaise)}
                  </span>
                </div>
                <p className="text-body-sm text-[#c5b49d] mt-2">{p.description}</p>
                <div className="text-xs text-[#5edf7e] mt-3 font-semibold">
                  Duration: ~{p.durationMinutes} mins • Live Stream Included
                </div>
              </button>
            );
          })}
        </div>
        )}

        {/* 12-Col Sacred Booking Console */}
        {selectedPooja ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <Card className="lg:col-span-7 space-y-5">
              <Badge tone="saffron">Selected Anushthan</Badge>
              <h2 className="font-headline-lg text-headline-lg text-white">
                {selectedPooja.name}
              </h2>
              <p className="text-body-md text-[#f3e0c4]">{selectedPooja.description}</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-body-sm">
                {[
                  { icon: 'videocam', text: 'Private 1080p HD Sankalp Livestream + Archive' },
                  { icon: 'local_shipping', text: 'Sanctified Rudraksha, Raksha Sutra & Bhasma Courier' },
                  { icon: 'verified', text: 'Performed with your Name & Gotra in Kashi' },
                  { icon: 'account_balance_wallet', text: 'Atomic wallet settlement with receipt' },
                ].map((d) => (
                  <div
                    key={d.text}
                    className="rounded-xl bg-[#150d01] border border-[#3f301d] p-3.5 flex items-center gap-3"
                  >
                    <MaterialIcon name={d.icon} className="text-[#f7ee7a] text-[20px]" />
                    <span className="text-xs text-[#f3e0c4]">{d.text}</span>
                  </div>
                ))}
              </div>
            </Card>

            <Card elevated className="lg:col-span-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-headline-md text-headline-md text-white">
                  Configure Your Sankalp
                </h2>
                <Badge tone="emerald">2 Slots Today</Badge>
              </div>
              <form onSubmit={handleBookPooja} className="space-y-4">
                <Input
                  label="Sankalp Name (Yajman)"
                  value={sankalpName}
                  onChange={(e) => setSankalpName(e.target.value)}
                  required
                />
                <div className="grid grid-cols-2 gap-3">
                  <Input label="Gotra" value={gotra} onChange={(e) => setGotra(e.target.value)} />
                  <Input
                    label="Preferred Date"
                    type="date"
                    value={preferredDate}
                    onChange={(e) => setPreferredDate(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <span className="text-label-md text-on-surface font-semibold">
                    Muhurat Time Window
                  </span>
                  <div className="space-y-2">
                    {MUHURAT_WINDOWS.map((w) => (
                      <button
                        key={w.key}
                        type="button"
                        onClick={() => setMuhuratWindow(w.key)}
                        className={`w-full text-left px-3.5 py-2.5 rounded-xl border text-xs ${
                          muhuratWindow === w.key
                            ? 'bg-[#281b0a] border-[#f7ee7a] text-[#f7ee7a] font-bold'
                            : 'bg-[#150d01] border-[#3f301d] text-[#c5b49d]'
                        }`}
                      >
                        {w.label}
                      </button>
                    ))}
                  </div>
                </div>
                <Textarea
                  label="Special Intention & Prasad Delivery Address"
                  placeholder="Optional family prayers or courier address..."
                  value={specialIntention}
                  onChange={(e) => setSpecialIntention(e.target.value)}
                />

                {error ? (
                  <div className="rounded-xl bg-error-container/60 border border-error/40 p-3 text-body-sm text-on-error-container">
                    {error}
                  </div>
                ) : null}
                {message ? (
                  <div className="rounded-xl bg-tertiary/15 border border-tertiary/40 p-3 text-body-sm text-tertiary">
                    {message}
                  </div>
                ) : null}

                {paused && <p role="status">{notice}</p>}
                <Button type="submit" disabled={paused} shimmer isLoading={loading} className="w-full">
                  Confirm & Pay {formatInrFromPaise(selectedPooja.pricePaise)} →
                </Button>
                {!user ? (
                  <Link href="/login" className="block text-center text-xs text-[#f7ee7a] hover:underline">
                    Sign in to confirm Sankalp from your Dakshina wallet →
                  </Link>
                ) : null}
              </form>
            </Card>
          </div>
        ) : null}

        {orders.length > 0 ? (
          <Card className="space-y-3">
            <h2 className="font-headline-md text-title text-white">Recent Pooja Sankalp Orders</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {orders.slice(0, 4).map((o) => (
                <div
                  key={o.id}
                  className="rounded-xl bg-[#150d01] border border-[#3f301d] p-4 flex items-center justify-between gap-3"
                >
                  <div>
                    <div className="font-semibold text-white">{o.service?.name ?? o.sankalpName}</div>
                    <div className="text-xs text-[#c5b49d]">
                      Date: {o.preferredDate} • {formatIstDateTime(o.createdAt)}
                    </div>
                  </div>
                  <Badge tone="emerald">{o.status}</Badge>
                </div>
              ))}
            </div>
          </Card>
        ) : null}
      </div>
    </PublicShell>
  );
}
