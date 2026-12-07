'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Badge, Button, Card, Input, MaterialIcon, useToast } from '@astrodev/ui';
import { tarotOrderSchema, type TarotOrderInput } from '@astrodev/validations';
import { PublicShell } from '@/components/layout/PublicShell';
import {
  createTarotReading,
  getMockTarotHistory,
  type TarotCardResult,
  type TarotOrderRecord,
} from '@/services/astrology.service';
import { useAuthStore } from '@/store/auth.store';

const SPREADS: Array<{ value: TarotOrderInput['spreadType']; label: string; desc: string }> = [
  { value: 'THREE_CARD', label: '3-Card Spread', desc: 'Root, Present & Near Guidance' },
  { value: 'CELTIC_CROSS', label: 'Celtic Cross (6 Cards)', desc: 'Deep karmic cross-examination' },
  { value: 'LOVE_INSIGHT', label: 'Love Insight', desc: 'Heart alignment & synastry energy' },
  { value: 'CAREER_CLARITY', label: 'Career Clarity', desc: 'Next 90-day professional inflection' },
];

const COMMON_QUESTIONS = [
  'What should I focus on in my career over the next 3 months?',
  'Is reconciliation or a fresh beginning aligned for my relationship?',
  'What hidden obstacle is delaying my financial stability?',
  'Which mindset shift brings peace to my family decisions?',
];

const INITIAL_CARDS: TarotCardResult[] = [
  { position: 'Root / Past', name: 'The Hermit (Shani)', upright: 'Disciplined reflection and inner mastery shaped your current readiness.' },
  { position: 'Present Energy', name: 'The Sun (Surya)', upright: 'Warm clarity, authentic confidence, and visible recognition illuminate your path.' },
  { position: 'Guidance & Outcome', name: 'The Star (Nakshatra)', upright: 'Quiet faith and aligned action bring steady healing and fulfillment.' },
];

export default function TarotPage() {
  const toast = useToast();
  const { accessToken } = useAuthStore();
  const [spreadType, setSpreadType] = useState<TarotOrderInput['spreadType']>('THREE_CARD');
  const [question, setQuestion] = useState(COMMON_QUESTIONS[0]!);
  const [drawnCards, setDrawnCards] = useState<TarotCardResult[]>(INITIAL_CARDS);
  const [history, setHistory] = useState<TarotOrderRecord[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setHistory(getMockTarotHistory());
  }, []);

  async function handleDraw(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const parsed = tarotOrderSchema.safeParse({ spreadType, question });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Please enter your question.');
      return;
    }

    setLoading(true);
    try {
      const res = await createTarotReading(parsed.data, accessToken);
      setDrawnCards(res.record.cardsJson);
      setHistory(getMockTarotHistory());
      toast.success(
        res.usedMock
          ? 'Cards drawn using offline Tarot spread synthesizer (sign in to persist to Sanctuary DB).'
          : 'Sacred Tarot spread saved to your Sanctuary Vault.',
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <PublicShell>
      <div className="max-w-[1280px] mx-auto px-4 md:px-8 py-8 space-y-10">
        {/* 2-Col Hero matching index.html_6 */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-7 space-y-4">
            <Badge tone="gold">Divination & Intuitive Guidance</Badge>
            <h1 className="font-display text-display-mobile md:text-display text-white">
              Tarot Reading — 3-Card & Celtic Cross Spreads
            </h1>
            <p className="text-body-lg text-[#c5b49d]">
              Combine intuitive Arcana symbolism with Acharya Dev Sharma’s Vedic Jyotish context
              for clear, non-superstitious next steps.
            </p>
            <div className="flex flex-wrap gap-3 pt-1">
              <Link href="/book?topic=Love%20%26%20Relationship">
                <Button size="sm" shimmer>Discuss Reading with Acharya (₹21/min)</Button>
              </Link>
              <Link href="/services">
                <Button size="sm" variant="outline">View All Offerings</Button>
              </Link>
            </div>
          </div>

          <div className="lg:col-span-5 flex items-center justify-center py-4 overflow-hidden">
            <div className="relative flex items-center justify-center gap-2 max-w-full">
              {[
                { num: 'X', title: 'The Wheel', rot: '-rotate-6' },
                { num: 'XVII', title: 'The Star', rot: '-translate-y-3 border-[#f7ee7a]' },
                { num: 'VII', title: 'The Chariot', rot: 'rotate-6' },
              ].map((card) => (
                <div
                  key={card.num}
                  className={`w-24 sm:w-32 h-36 sm:h-44 rounded-2xl bg-gradient-to-b from-[#281b0a] to-[#150d01] border border-[#f08a2c]/60 p-2.5 sm:p-3 flex flex-col justify-between shadow-2xl ${card.rot}`}
                >
                  <span className="text-xs font-bold text-[#f08a2c]">{card.num}</span>
                  <MaterialIcon name="auto_awesome" className="text-3xl text-[#f7ee7a] mx-auto" />
                  <span className="text-xs font-headline-md text-white text-center">{card.title}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Common Question Pills */}
        <section className="space-y-3">
          <h2 className="font-headline-md text-title text-white">
            Common Questions Explored in a Reading
          </h2>
          <div className="flex flex-wrap gap-2">
            {COMMON_QUESTIONS.map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => setQuestion(q)}
                className={`px-3.5 py-2 rounded-full text-xs border transition-colors ${
                  question === q
                    ? 'bg-[#f7ee7a] text-[#1c1304] border-[#f7ee7a] font-bold'
                    : 'bg-[#191004] border-[#3f301d] text-[#c5b49d] hover:text-white'
                }`}
              >
                {q}
              </button>
            ))}
          </div>
        </section>

        {/* Interactive Spread Console */}
        <Card elevated>
          <form onSubmit={handleDraw} className="space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {SPREADS.map((s) => (
                <button
                  key={s.value}
                  type="button"
                  onClick={() => setSpreadType(s.value)}
                  className={`text-left rounded-xl p-3.5 border transition-all ${
                    spreadType === s.value
                      ? 'bg-[#281b0a] border-[#f7ee7a] text-white'
                      : 'bg-[#150d01] border-[#3f301d] text-[#c5b49d]'
                  }`}
                >
                  <div className="font-semibold text-sm text-[#f7ee7a]">{s.label}</div>
                  <div className="text-xs text-[#c5b49d] mt-0.5">{s.desc}</div>
                </button>
              ))}
            </div>

            <Input
              label="Your Intention / Question"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              error={error ?? undefined}
              required
            />
            <Button type="submit" shimmer isLoading={loading}>
              Draw Sacred Cards
            </Button>
          </form>
        </Card>

        {/* Drawn Cards Grid */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {drawnCards.map((c, idx) => (
            <Card key={`${c.position}-${idx}`} elevated className="space-y-2 border-[#f7ee7a]/30">
              <div className="text-label-sm text-[#f08a2c] uppercase">{c.position}</div>
              <h2 className="font-headline-md text-headline-md text-[#f7ee7a]">{c.name}</h2>
              <p className="text-body-sm text-[#f3e0c4]">{c.upright}</p>
            </Card>
          ))}
        </div>

        {/* Recent Draws History */}
        {history.length > 0 ? (
          <Card className="space-y-3">
            <h2 className="font-headline-md text-title text-white">Recent Tarot Spreads</h2>
            <div className="space-y-2">
              {history.slice(0, 4).map((item) => (
                <div
                  key={item.id}
                  className="rounded-xl bg-[#150d01] border border-[#3f301d] p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div>
                    <div className="text-xs text-[#f08a2c] font-semibold">{item.spreadType}</div>
                    <div className="text-body-sm text-white">{item.question}</div>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setQuestion(item.question);
                      setSpreadType(item.spreadType);
                      setDrawnCards(item.cardsJson);
                    }}
                  >
                    Reopen Cards
                  </Button>
                </div>
              ))}
            </div>
          </Card>
        ) : null}
      </div>
    </PublicShell>
  );
}
