'use client';

import React, { Suspense, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { Badge, Button, Card, MaterialIcon, Textarea, useToast } from '@astrodev/ui';
import { formatDurationClock, formatInrFromPaise } from '@astrodev/utils';
import { PublicShell } from '@/components/layout/PublicShell';
import { apiRequest } from '@/lib/api';
import { useAuthStore } from '@/store/auth.store';

interface CompletedSessionDetails {
  id: string;
  billedSeconds: number;
  totalChargedPaise: number;
  remediesJson: string[] | null;
  summaryNote: string | null;
  booking: {
    id: string;
    bookingCode: string;
    topic: string;
    format: string;
    service: { name: string };
  };
}

const FEEDBACK_TAGS = ['Deep Accuracy', 'Compassionate', 'Clear Remedies', 'Prompt & Punctual'];

function SessionCompletedPageContent() {
  const params = { id: useSearchParams().get('id') ?? '' };
  const toast = useToast();
  const { accessToken } = useAuthStore();
  const [rating, setRating] = useState(5);
  const [hoverRating, setHoverRating] = useState<number | null>(null);
  const [selectedTags, setSelectedTags] = useState<string[]>(['Deep Accuracy', 'Compassionate']);
  const [comment, setComment] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const sessionQuery = useQuery({
    queryKey: ['completed-session', params.id],
    queryFn: () =>
      apiRequest<CompletedSessionDetails>(`/consultations/${params.id}`, {
        token: accessToken,
      }),
    enabled: Boolean(accessToken),
  });

  const session = sessionQuery.data;

  async function handleSubmitRating(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const fullComment = `${selectedTags.length ? `[${selectedTags.join(', ')}] ` : ''}${
      comment.trim() || 'Deeply insightful session with Acharya Dev Sharma.'
    }`;

    if (!accessToken) {
      setError('Please sign in to record your verified consultation review.');
      return;
    }

    setLoading(true);
    try {
      await apiRequest('/reviews', {
        method: 'POST',
        token: accessToken,
        body: JSON.stringify({
          ...(session?.booking.id ? { bookingId: session.booking.id } : {}),
          rating,
          topic: session?.booking.topic ?? 'Live Consultation',
          comment: fullComment,
        }),
      });
      setSubmitted(true);
      toast.success('Dhanyavaad! Review saved to the Sanctuary audit log.');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <PublicShell>
      <div className="max-w-[740px] mx-auto px-4 md:px-8 py-12 space-y-8">
        <Card elevated className="text-center space-y-5">
          <div className="w-16 h-16 rounded-full bg-[#34ba5e]/20 text-[#5edf7e] flex items-center justify-center mx-auto">
            <MaterialIcon name="check_circle" className="text-4xl" />
          </div>
          <Badge tone="emerald">
            {session ? `Order #${session.booking.bookingCode}` : `Session ID: ${params.id}`}
          </Badge>
          <h1 className="font-display text-display-mobile text-white">Session Completed</h1>
          <p className="text-body-md text-[#c5b49d]">
            Your Vedic consultation notes, remedies, and Dakshina billing receipt are saved in your
            Consultation Sanctuary.
          </p>

          {session ? (
            <div className="rounded-2xl bg-[#150d01] border border-[#3f301d] p-4 text-left space-y-2 text-body-sm">
              <div className="flex justify-between">
                <span className="text-[#c5b49d]">Service Type</span>
                <span className="text-white font-semibold">{session.booking.service.name}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#c5b49d]">Verified Duration</span>
                <span className="text-white font-semibold">
                  {formatDurationClock(session.billedSeconds)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#c5b49d]">Total Dakshina Charged</span>
                <span className="text-[#f7ee7a] font-bold">
                  {formatInrFromPaise(session.totalChargedPaise)}
                </span>
              </div>
            </div>
          ) : null}
        </Card>

        {session?.remediesJson && session.remediesJson.length > 0 ? (
          <Card className="space-y-3">
            <h2 className="font-headline-md text-title text-white">
              Remedies Prescribed in This Session
            </h2>
            {session.summaryNote ? (
              <p className="text-body-sm text-[#c5b49d]">{session.summaryNote}</p>
            ) : null}
            <ul className="space-y-2">
              {session.remediesJson.map((rem, i) => (
                <li
                  key={i}
                  className="rounded-xl bg-[#150d01] border border-[#3f301d] p-3 text-body-sm text-[#f7ee7a]"
                >
                  • {rem}
                </li>
              ))}
            </ul>
          </Card>
        ) : null}

        <Card className="space-y-4">
          <h2 className="font-headline-md text-headline-md text-white flex items-center gap-2">
            <MaterialIcon name="hotel_class" className="text-[#f7ee7a]" />
            Rate Your Experience
          </h2>
          {submitted ? (
            <div className="rounded-xl bg-[#34ba5e]/15 border border-[#5edf7e]/40 p-4 text-[#5edf7e]">
              Dhanyavaad! Your feedback has been recorded in our audited sanctuary reviews.
            </div>
          ) : (
            <form onSubmit={handleSubmitRating} className="space-y-4">
              <div className="flex gap-2">
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    onMouseEnter={() => setHoverRating(star)}
                    onMouseLeave={() => setHoverRating(null)}
                    onClick={() => setRating(star)}
                    className={`px-3 py-1.5 rounded-lg border text-lg ${
                      star <= (hoverRating ?? rating)
                        ? 'bg-[#f7ee7a] text-[#1c1304] border-[#f7ee7a]'
                        : 'bg-[#150d01] text-[#7e6c55] border-[#3f301d]'
                    }`}
                  >
                    ★
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap gap-2">
                {FEEDBACK_TAGS.map((tag) => {
                  const active = selectedTags.includes(tag);
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() =>
                        setSelectedTags((prev) =>
                          active ? prev.filter((t) => t !== tag) : [...prev, tag],
                        )
                      }
                      className={`px-3 py-1 rounded-full text-xs border ${
                        active
                          ? 'bg-[#f7ee7a]/20 border-[#f7ee7a] text-[#f7ee7a] font-semibold'
                          : 'bg-[#150d01] border-[#3f301d] text-[#c5b49d]'
                      }`}
                    >
                      {tag}
                    </button>
                  );
                })}
              </div>
              <Textarea
                label="Feedback for Acharya Dev Sharma"
                placeholder="Share what brought you clarity..."
                value={comment}
                maxLength={500}
                showCount
                onChange={(e) => setComment(e.target.value)}
                required
              />
              {error ? <p className="text-body-sm text-error">{error}</p> : null}
              <Button type="submit" isLoading={loading}>
                Submit Review & Save to Vault
              </Button>
            </form>
          )}
        </Card>

        <div className="flex flex-wrap justify-center gap-4">
          <Link href="/dashboard">
            <Button variant="outline">Back to Dashboard</Button>
          </Link>
          <Link href="/book">
            <Button>Book Follow-Up</Button>
          </Link>
        </div>
      </div>
    </PublicShell>
  );
}

export default function SessionCompletedPage() {
  return <Suspense fallback={<div className="p-6">Loading session…</div>}><SessionCompletedPageContent /></Suspense>;
}
