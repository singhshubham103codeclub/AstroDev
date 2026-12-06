'use client';

import React, { useState } from 'react';
import { Badge, Button, Card, Input } from '@astrodev/ui';
import { PublicShell } from '@/components/layout/PublicShell';
import { apiRequest } from '@/lib/api';
import { useAuthStore } from '@/store/auth.store';

const SEEDED_REVIEWS = [
  {
    id: 'rev_1',
    author: 'Rahul V.',
    topic: 'Career & Finance',
    rating: 5,
    comment: 'Acharya Dev Sharma identified my Saturn Antardasha transition to the exact week and gave practical remedies.',
  },
  {
    id: 'rev_2',
    author: 'Priya S.',
    topic: 'Kundli Matching',
    rating: 5,
    comment: 'Clear, calm explanation of Nadi and Bhakoot nuances without fear-mongering.',
  },
];

export default function ReviewsPage() {
  const { accessToken } = useAuthStore();
  const [topic, setTopic] = useState('Career & Finance');
  const [comment, setComment] = useState('');
  const [rating, setRating] = useState(5);
  const [reviews, setReviews] = useState(SEEDED_REVIEWS);
  const [notice, setNotice] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setNotice(null);
    if (!accessToken) {
      setNotice('Please sign in to publish a verified sanctuary review.');
      return;
    }
    try {
      await apiRequest('/reviews', {
        method: 'POST',
        token: accessToken,
        body: JSON.stringify({ rating, topic, comment }),
      });
      setReviews((prev) => [
        { id: `rev_${Date.now()}`, author: 'Verified Seeker', topic, rating, comment },
        ...prev,
      ]);
      setComment('');
      setNotice('Thank you! Your experience has been published.');
    } catch (err) {
      setNotice((err as Error).message);
    }
  }

  return (
    <PublicShell>
      <div className="max-w-6xl mx-auto px-4 md:px-8 py-8 space-y-8">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <Badge tone="emerald">100% Unedited & Audited Feedback</Badge>
            <h1 className="font-display text-display-mobile md:text-display text-white mt-2">
              Sanctuary Audit Rating 4.9 ★
            </h1>
            <p className="text-body-md text-[#c5b49d]">Based on 2,340+ verified consultations</p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {reviews.map((r) => (
            <Card key={r.id} className="space-y-3">
              <div className="flex items-center justify-between">
                <Badge tone="gold">{r.topic}</Badge>
                <span className="text-[#f7ee7a] font-bold">{'★'.repeat(r.rating)}</span>
              </div>
              <p className="text-body-md text-[#f3e0c4]">“{r.comment}”</p>
              <div className="text-xs text-[#c5b49d]">— {r.author}</div>
            </Card>
          ))}
        </div>

        <Card elevated>
          <h2 className="font-headline-md text-headline-md text-white mb-4">
            Share Your Sacred Experience
          </h2>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input label="Consultation Topic" value={topic} onChange={(e) => setTopic(e.target.value)} required />
              <Input
                label="Rating (1-5)"
                type="number"
                min={1}
                max={5}
                value={rating}
                onChange={(e) => setRating(Number(e.target.value))}
              />
            </div>
            <Input
              label="Your Experience"
              placeholder="Share how Acharya Dev Sharma guided you..."
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              required
            />
            {notice ? <p className="text-body-sm text-[#f7ee7a]">{notice}</p> : null}
            <Button type="submit" size="sm">Publish Review</Button>
          </form>
        </Card>
      </div>
    </PublicShell>
  );
}
