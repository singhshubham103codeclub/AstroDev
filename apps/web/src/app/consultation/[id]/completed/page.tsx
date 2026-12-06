'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { Badge, Button, Card, Input, MaterialIcon } from '@astrodev/ui';
import { PublicShell } from '@/components/layout/PublicShell';
import { apiRequest } from '@/lib/api';
import { useAuthStore } from '@/store/auth.store';

export default function SessionCompletedPage() {
  const params = useParams<{ id: string }>();
  const { accessToken } = useAuthStore();
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [submitted, setSubmitted] = useState(false);

  async function handleSubmitRating(e: React.FormEvent) {
    e.preventDefault();
    if (accessToken) {
      await apiRequest('/reviews', {
        method: 'POST',
        token: accessToken,
        body: JSON.stringify({
          rating,
          topic: 'Live Consultation',
          comment: comment || 'Deeply insightful session with Acharya Dev Sharma.',
        }),
      }).catch(() => undefined);
    }
    setSubmitted(true);
  }

  return (
    <PublicShell>
      <div className="max-w-3xl mx-auto px-4 md:px-8 py-12 space-y-8">
        <Card elevated className="text-center space-y-4">
          <div className="w-16 h-16 rounded-full bg-[#34ba5e]/20 text-[#5edf7e] flex items-center justify-center mx-auto">
            <MaterialIcon name="check_circle" className="text-4xl" />
          </div>
          <Badge tone="emerald">Session ID: {params.id}</Badge>
          <h1 className="font-display text-display-mobile text-white">Session Completed</h1>
          <p className="text-body-md text-[#c5b49d]">
            Your Vedic consultation notes, remedies, and Dakshina billing receipt are saved in your
            Consultation Sanctuary.
          </p>
        </Card>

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
                    onClick={() => setRating(star)}
                    className={`px-3 py-1.5 rounded-lg border text-lg ${
                      star <= rating
                        ? 'bg-[#f7ee7a] text-[#1c1304] border-[#f7ee7a]'
                        : 'bg-[#150d01] text-[#7e6c55] border-[#3f301d]'
                    }`}
                  >
                    ★
                  </button>
                ))}
              </div>
              <Input
                label="Feedback for Acharya Dev Sharma"
                placeholder="Share what brought you clarity..."
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                required
              />
              <Button type="submit">Submit Feedback</Button>
            </form>
          )}
        </Card>

        <div className="flex justify-center gap-4">
          <Link href="/dashboard"><Button variant="outline">Back to Dashboard</Button></Link>
          <Link href="/book"><Button>Book Follow-Up</Button></Link>
        </div>
      </div>
    </PublicShell>
  );
}
