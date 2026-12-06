'use client';

import React, { useState } from 'react';
import { Badge, Button, Card, Input } from '@astrodev/ui';
import { PublicShell } from '@/components/layout/PublicShell';
import { apiRequest } from '@/lib/api';
import { useAuthStore } from '@/store/auth.store';

const FALLBACK_CARDS = [
  { position: 'Past / Root', name: 'The Hermit (Shani)', upright: 'Inner wisdom and disciplined solitude shaped your path.' },
  { position: 'Present Energy', name: 'The Sun (Surya)', upright: 'Clarity and authentic confidence illuminate your choice.' },
  { position: 'Guidance', name: 'The Star (Nakshatra)', upright: 'Steady hope and spiritual alignment bring resolution.' },
];

export default function TarotPage() {
  const { accessToken } = useAuthStore();
  const [spreadType, setSpreadType] = useState<'THREE_CARD' | 'CELTIC_CROSS'>('THREE_CARD');
  const [question, setQuestion] = useState('What should I focus on in my career over the next 3 months?');
  const [drawnCards, setDrawnCards] = useState(FALLBACK_CARDS);
  const [loading, setLoading] = useState(false);

  async function handleDraw(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      if (accessToken) {
        const res = await apiRequest<{ cardsJson: typeof FALLBACK_CARDS }>('/astrology/tarot', {
          method: 'POST',
          token: accessToken,
          body: JSON.stringify({ spreadType, question }),
        });
        setDrawnCards(res.cardsJson);
      } else {
        setDrawnCards(spreadType === 'CELTIC_CROSS' ? [...FALLBACK_CARDS, { position: 'Challenge', name: 'Wheel of Fortune', upright: 'A karmic turning point favors adaptability.' }, { position: 'Outcome', name: 'Ten of Pentacles', upright: 'Stable long-term foundation.' }] : FALLBACK_CARDS);
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <PublicShell>
      <div className="max-w-5xl mx-auto px-4 md:px-8 py-8 space-y-8">
        <div>
          <Badge tone="gold">Sacred Intuitive Spreads</Badge>
          <h1 className="font-display text-display-mobile md:text-display text-white mt-2">
            Tarot Reading — 3-Card & Celtic Cross Spreads
          </h1>
        </div>

        <Card>
          <form onSubmit={handleDraw} className="space-y-4">
            <div className="flex gap-3">
              {(['THREE_CARD', 'CELTIC_CROSS'] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setSpreadType(s)}
                  className={`px-4 py-2 rounded-full text-xs font-bold border ${
                    spreadType === s
                      ? 'bg-[#f7ee7a] text-[#1c1304] border-[#f7ee7a]'
                      : 'bg-[#150d01] text-[#c5b49d] border-[#3f301d]'
                  }`}
                >
                  {s === 'THREE_CARD' ? '3-Card Spread' : 'Celtic Cross Spread'}
                </button>
              ))}
            </div>
            <Input
              label="Your Intention / Question"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              required
            />
            <Button type="submit" shimmer isLoading={loading}>
              Draw Sacred Cards
            </Button>
          </form>
        </Card>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {drawnCards.map((c) => (
            <Card key={c.position} elevated className="space-y-2 border-[#f7ee7a]/30">
              <div className="text-label-sm text-[#f08a2c] uppercase">{c.position}</div>
              <h2 className="font-headline-md text-headline-md text-[#f7ee7a]">{c.name}</h2>
              <p className="text-body-sm text-[#f3e0c4]">{c.upright}</p>
            </Card>
          ))}
        </div>
      </div>
    </PublicShell>
  );
}
