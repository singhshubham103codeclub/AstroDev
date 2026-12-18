'use client';

import { usePlatform } from '@/components/PlatformConfig';
import React from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Badge, Button, Card, MaterialIcon } from '@astrodev/ui';
import { formatInrFromPaise } from '@astrodev/utils';
import { PublicShell } from '@/components/layout/PublicShell';
import {
  FALLBACK_ASTROLOGER,
  fetchPrimaryAstrologer,
  fetchReviewsPage,
} from '@/services/astrology.service';

export default function AstrologerProfilePage() {
  const { offerTrial } = usePlatform();
  const astroQuery = useQuery({
    queryKey: ['primary-astrologer'],
    queryFn: fetchPrimaryAstrologer,
  });

  const astrologerId = astroQuery.data === FALLBACK_ASTROLOGER ? undefined : astroQuery.data?.id;
  const reviewsQuery = useQuery({
    staleTime: 0,
    refetchOnWindowFocus: true,
    enabled: Boolean(astrologerId),
    queryKey: ['public-reviews', 'profile', { page: 1, limit: 3, astrologerId }],
    queryFn: () => fetchReviewsPage({ page: 1, limit: 3, astrologerId }),
  });

  const astro = astroQuery.data ?? FALLBACK_ASTROLOGER;
  const reviews = reviewsQuery.data?.items ?? [];
  const summary = reviewsQuery.data?.summary;

  return (
    <PublicShell>
      <div className="max-w-[1240px] mx-auto px-4 md:px-8 py-8 space-y-12">
        {/* Compact Hero */}
        <div className="text-center max-w-[760px] mx-auto space-y-3">
          <Badge tone={astro.isOnline ? 'emerald' : 'gold'}>
            {astro.isOnline ? 'Online Now • Replies in ~12 seconds' : 'Available for Scheduled IST Slots'}
          </Badge>
          <h1 className="font-display text-display-mobile md:text-display text-white">
            Talk to {astro.displayName}
          </h1>
          <p className="text-body-lg text-[#c5b49d]">{astro.title}</p>
        </div>

        {/* Full-Width Featured Astrologer Card */}
        <Card elevated className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-4 space-y-4">
            <img
              src="/images/acharya-meditation-thumb.png"
              alt={astro.displayName}
              className="w-full aspect-square rounded-2xl object-cover border-2 border-[#f7ee7a]/40 shadow-xl"
            />
            <div className="grid grid-cols-2 gap-2.5 text-center text-xs">
              <div className="rounded-xl bg-[#150d01] border border-[#3f301d] p-2.5">
                <div className="font-bold text-[#f7ee7a]">{astro.experienceYears}+ Years</div>
                <div className="text-[#c5b49d]">Experience</div>
              </div>
              <div className="rounded-xl bg-[#150d01] border border-[#3f301d] p-2.5">
                <div className="font-bold text-[#5edf7e]">{summary?.averageRating ? `${summary.averageRating.toFixed(1)} ★` : summary ? 'Unrated' : '—'}</div>
                <div className="text-[#c5b49d]">{summary?.totalCount ?? '—'} Reviews</div>
              </div>
              <div className="rounded-xl bg-[#150d01] border border-[#3f301d] p-2.5">
                <div className="font-bold text-white">
                  {astro.totalConsultations.toLocaleString('en-IN')}+
                </div>
                <div className="text-[#c5b49d]">Consultations</div>
              </div>
              <div className="rounded-xl bg-[#150d01] border border-[#3f301d] p-2.5">
                <div className="font-bold text-white">{astro.languages.join(', ')}</div>
                <div className="text-[#c5b49d]">Languages</div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-8 space-y-5">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="gold">{astro.lineage}</Badge>
              {astro.specializations.map((sp) => (
                <span
                  key={sp}
                  className="px-3 py-1 rounded-full bg-[#150d01] border border-[#3f301d] text-xs text-[#c5b49d]"
                >
                  {sp}
                </span>
              ))}
            </div>
            <p className="text-body-lg text-[#f3e0c4] leading-relaxed">{astro.bio}</p>

            {/* 3-Column Rate Cards matching index.html_20 */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {[
                {
                  format: 'CHAT',
                  label: 'Chat Now',
                  rate: astro.chatRatePaisePerMin,
                  mrp: 4000,
                  tag: 'SAVE 48%',
                  icon: 'chat',
                },
                {
                  format: 'AUDIO',
                  label: 'Voice Call',
                  rate: astro.audioRatePaisePerMin,
                  mrp: 6000,
                  tag: 'POPULAR',
                  icon: 'call',
                },
                {
                  format: 'VIDEO',
                  label: 'Video Kundli',
                  rate: astro.videoRatePaisePerMin,
                  mrp: 8000,
                  tag: 'ON-SCREEN',
                  icon: 'videocam',
                },
              ].map((tier) => (
                <div
                  key={tier.format}
                  className="rounded-2xl bg-[#150d01] border border-[#3f301d] p-4 space-y-2"
                >
                  <div className="flex items-center justify-between">
                    <MaterialIcon name={tier.icon} className="text-[#f7ee7a]" />
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#f08a2c]/20 text-[#ffb780]">
                      {tier.tag}
                    </span>
                  </div>
                  <div className="font-headline-md text-title text-white">{tier.label}</div>
                  <div className="flex items-baseline gap-2">
                    <span className="font-display text-headline-md text-[#f7ee7a]">
                      {formatInrFromPaise(tier.rate)}/min
                    </span>
                    <span className="text-xs text-[#7e6c55] line-through">
                      {formatInrFromPaise(tier.mrp)}
                    </span>
                  </div>
                </div>
              ))}
            </div>

            <div className="rounded-xl bg-[#f7ee7a]/10 border border-[#f7ee7a]/35 px-4 py-3 text-body-sm text-[#f7ee7a] flex items-center justify-between gap-3">
              <span>
                {offerTrial ? 'First instant chat • 5 minutes FREE' : 'Private one-on-one chat'}
              </span>
            </div>

            <div className="flex flex-wrap gap-3">
              <Link href="/book?format=CHAT&instant=true">
                <Button shimmer>{offerTrial ? 'Chat Now (5 Min Free)' : 'Chat Now'}</Button>
              </Link>
              <Link href="/book?format=AUDIO">
                <Button variant="secondary">
                  Call Now @ {formatInrFromPaise(astro.audioRatePaisePerMin)}/m
                </Button>
              </Link>
              <Link href="/book?format=VIDEO">
                <Button variant="outline">Book Video Slot</Button>
              </Link>
            </div>
          </div>
        </Card>

        {/* Three Ways to Consult */}
        <section className="space-y-5">
          <h2 className="font-headline-lg text-headline-lg text-white">Three Ways to Consult</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {[
              {
                icon: 'chat',
                title: 'Encrypted Live Chat',
                rate: `${formatInrFromPaise(astro.chatRatePaisePerMin)}/min`,
                desc: 'Ideal for rapid follow-ups, written mantras, and saved remedies.',
                bullets: ['Real-time Lagna D-1 chart overlay', 'Permanent transcript in Vault', offerTrial ? 'First 5 minutes free for new seekers' : 'Per-minute billing'],
              },
              {
                icon: 'call',
                title: 'Private Audio Call',
                rate: `${formatInrFromPaise(astro.audioRatePaisePerMin)}/min`,
                desc: 'Deep voice guidance with crystal-clear Opus 48kHz audio.',
                bullets: ['Nuanced emotional & family clarity', 'Low-bandwidth fallback support', 'No phone number exposed'],
              },
              {
                icon: 'videocam',
                title: 'Video Kundli Suite',
                rate: `${formatInrFromPaise(astro.videoRatePaisePerMin)}/min`,
                desc: 'Face-to-face screen-shared D-1, D-9 & Ashtakoot walkthrough.',
                bullets: ['Live planetary degree inspection', 'Couple or family joint session', '1080p HD encrypted sanctuary'],
              },
            ].map((m) => (
              <Card key={m.title} className="space-y-3">
                <div className="flex items-center justify-between">
                  <MaterialIcon name={m.icon} className="text-3xl text-[#f7ee7a]" />
                  <span className="text-label-md text-[#f08a2c] font-bold">{m.rate}</span>
                </div>
                <h3 className="font-headline-md text-title text-white">{m.title}</h3>
                <p className="text-body-sm text-[#c5b49d]">{m.desc}</p>
                <ul className="space-y-1.5 text-xs text-[#f3e0c4] pt-2">
                  {m.bullets.map((b) => (
                    <li key={b}>• {b}</li>
                  ))}
                </ul>
              </Card>
            ))}
          </div>
        </section>

        {/* 3 Trust Cards */}
        <section className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {[
            { icon: 'lock', title: '100% Private', desc: 'Your birth chart and questions remain strictly confidential inside AstroDev.' },
            { icon: 'verified', title: '100% Genuine', desc: 'Audited Dakshina ledger and verified post-consultation reviews.' },
            { icon: 'auto_awesome', title: 'Vedic Authentic', desc: 'Parashari Jyotish and Kashi traditions without fear-mongering.' },
          ].map((t) => (
            <Card key={t.title} className="space-y-2">
              <MaterialIcon name={t.icon} className="text-2xl text-[#5edf7e]" />
              <h3 className="font-headline-md text-title text-white">{t.title}</h3>
              <p className="text-body-sm text-[#c5b49d]">{t.desc}</p>
            </Card>
          ))}
        </section>

        {/* Recent Customer Reviews */}
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-headline-lg text-headline-lg text-white">
              Recent Customer Reviews
            </h2>
            <Link href="/reviews" className="text-label-md text-[#f7ee7a] hover:underline">
              All Reviews →
            </Link>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {reviewsQuery.isError || (!astroQuery.isLoading && !astrologerId) ? <p>Reviews are unavailable.</p> : astroQuery.isLoading || reviewsQuery.isLoading ? <p>Loading reviews…</p> : !reviews.length ? <p>No published reviews yet.</p> : null}
              {reviews.map((r) => (
              <Card key={r.id} className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <Badge tone="gold">{r.topic}</Badge>
                  <span className="text-[#f7ee7a] font-bold">{'★'.repeat(r.rating)}</span>
                </div>
                <p className="text-body-sm text-[#f3e0c4]">“{r.comment}”</p>
                <div className="text-xs text-[#c5b49d]">— {r.isVerified ? 'Verified consultation' : 'Customer feedback'}</div>
              </Card>
            ))}
          </div>
        </section>
      </div>
    </PublicShell>
  );
}
