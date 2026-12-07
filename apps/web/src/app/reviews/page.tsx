'use client';

import React, { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Badge,
  Button,
  Card,
  Input,
  Modal,
  Pagination,
  ProgressBar,
  Select,
  Textarea,
  useToast,
} from '@astrodev/ui';
import { formatIstDateTime } from '@astrodev/utils';
import { createReviewSchema } from '@astrodev/validations';
import { PublicShell } from '@/components/layout/PublicShell';
import { fetchReviewsPage, submitReview, type ReviewRecord } from '@/services/astrology.service';
import { useAuthStore } from '@/store/auth.store';

const RATING_HISTOGRAM = [
  { stars: '5 Star', pct: 82, count: '1,919' },
  { stars: '4 Star', pct: 12, count: '281' },
  { stars: '3 Star', pct: 4, count: '94' },
  { stars: '2 Star', pct: 1, count: '23' },
  { stars: '1 Star', pct: 1, count: '23' },
];

export default function ReviewsPage() {
  const toast = useToast();
  const queryClient = useQueryClient();
  const { accessToken } = useAuthStore();

  const [page, setPage] = useState(1);
  const [filter, setFilter] = useState<string>('ALL');
  const [sortBy, setSortBy] = useState<'recent' | 'highest'>('recent');
  const [topic, setTopic] = useState('Career & Job Progression');
  const [comment, setComment] = useState('');
  const [rating, setRating] = useState(5);
  const [hoverRating, setHoverRating] = useState<number | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [videoPreview, setVideoPreview] = useState<ReviewRecord | null>(null);

  const reviewsQuery = useQuery({
    queryKey: ['public-reviews', page],
    queryFn: () => fetchReviewsPage(page, 9),
  });

  const allReviews = useMemo(() => reviewsQuery.data?.items ?? [], [reviewsQuery.data?.items]);

  const visibleReviews = useMemo(() => {
    const filtered = allReviews.filter((r) => {
      if (filter === 'ALL') return true;
      if (filter === 'FIVE_STAR') return r.rating === 5;
      if (filter === 'CHAT' || filter === 'AUDIO' || filter === 'VIDEO') {
        return (r.format ?? 'CHAT') === filter;
      }
      return r.topic.toLowerCase().includes(filter.toLowerCase());
    });
    return [...filtered].sort((a, b) =>
      sortBy === 'highest'
        ? b.rating - a.rating
        : new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );
  }, [allReviews, filter, sortBy]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setNotice(null);
    setError(null);

    const parsed = createReviewSchema.safeParse({ rating, topic, comment });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Please check review inputs.');
      return;
    }

    if (!accessToken) {
      setError('Please sign in to publish a verified sanctuary review.');
      return;
    }

    setSubmitting(true);
    try {
      await submitReview(parsed.data, accessToken);
      setComment('');
      setNotice('Thank you! Your experience has been published to the Sanctuary ledger.');
      toast.success('Review published!');
      queryClient.invalidateQueries({ queryKey: ['public-reviews'] });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <PublicShell>
      <div className="max-w-[1200px] mx-auto px-4 md:px-8 py-8 space-y-8">
        {/* Audit Summary Card matching index.html_12 */}
        <Card elevated className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-5 space-y-3">
            <Badge tone="emerald">100% Unedited & Audited Feedback</Badge>
            <div className="font-display text-5xl text-[#f7ee7a]">4.9 ★</div>
            <h1 className="font-headline-lg text-headline-lg text-white">
              Client Experiences & Verified Reviews
            </h1>
            <p className="text-body-sm text-[#c5b49d]">
              Based on 2,340+ post-session logs. Every 1–2★ review automatically triggers a
              100% Dakshina refund audit.
            </p>
          </div>
          <div className="lg:col-span-7 space-y-2.5">
            {RATING_HISTOGRAM.map((row) => (
              <ProgressBar
                key={row.stars}
                label={row.stars}
                value={row.pct}
                valueLabel={`${row.pct}% (${row.count})`}
                barClassName="bg-[#f7ee7a]"
              />
            ))}
          </div>
        </Card>

        {/* Filter Chips & Sort */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex flex-wrap gap-2">
            {[
              { key: 'ALL', label: 'All Reviews' },
              { key: 'FIVE_STAR', label: '5 Star Only' },
              { key: 'CHAT', label: 'Chat' },
              { key: 'AUDIO', label: 'Voice Calls' },
              { key: 'VIDEO', label: 'Video' },
              { key: 'Marriage', label: 'Marriage & Kundli' },
              { key: 'Career', label: 'Career' },
            ].map((chip) => (
              <button
                key={chip.key}
                type="button"
                onClick={() => setFilter(chip.key)}
                className={`px-3.5 py-1.5 rounded-full text-xs border transition-colors ${
                  filter === chip.key
                    ? 'bg-[#f7ee7a] text-[#1c1304] border-[#f7ee7a] font-bold'
                    : 'bg-[#191004] border-[#3f301d] text-[#c5b49d] hover:text-white'
                }`}
              >
                {chip.label}
              </button>
            ))}
          </div>
          <div className="w-48">
            <Select value={sortBy} onChange={(e) => setSortBy(e.target.value as 'recent' | 'highest')}>
              <option value="recent">Sort: Most Recent</option>
              <option value="highest">Sort: Highest Rating</option>
            </Select>
          </div>
        </div>

        {/* Review Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {visibleReviews.map((r, idx) => (
            <Card key={r.id} className="flex flex-col justify-between gap-4">
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <Badge tone="gold">{r.topic}</Badge>
                  <span className="text-[#f7ee7a] font-bold">{'★'.repeat(r.rating)}</span>
                </div>
                <p className="text-body-md text-[#f3e0c4]">“{r.comment}”</p>
                {idx === 2 ? (
                  <button
                    type="button"
                    onClick={() => setVideoPreview(r)}
                    className="w-full rounded-xl bg-[#150d01] border border-[#3f301d] p-3 flex items-center justify-between text-xs text-[#f7ee7a] hover:border-[#f7ee7a]"
                  >
                    <span>▶ Watch Verified Audio/Video Story (01:42)</span>
                    <Badge tone="emerald">Audited</Badge>
                  </button>
                ) : null}
              </div>
              <div className="flex items-center justify-between text-xs text-[#c5b49d] border-t border-[#3f301d]/50 pt-3">
                <span>— {r.user?.fullName ?? 'Verified Seeker'}</span>
                <span>{formatIstDateTime(r.createdAt)}</span>
              </div>
            </Card>
          ))}
        </div>

        {reviewsQuery.data?.meta ? (
          <Pagination
            page={reviewsQuery.data.meta.page}
            totalPages={reviewsQuery.data.meta.totalPages}
            total={reviewsQuery.data.meta.total}
            onPageChange={setPage}
          />
        ) : null}

        {/* Share Your Sacred Experience */}
        <Card elevated>
          <h2 className="font-headline-md text-headline-md text-white mb-4">
            Share Your Sacred Experience
          </h2>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
              <Input
                label="Consultation Topic"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                required
              />
              <div>
                <div className="text-label-md text-on-surface font-semibold mb-1.5">
                  Your Rating ({hoverRating ?? rating} / 5)
                </div>
                <div className="flex gap-2">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      onMouseEnter={() => setHoverRating(star)}
                      onMouseLeave={() => setHoverRating(null)}
                      onClick={() => setRating(star)}
                      className={`px-3 py-1.5 rounded-lg border text-lg transition-colors ${
                        star <= (hoverRating ?? rating)
                          ? 'bg-[#f7ee7a] text-[#1c1304] border-[#f7ee7a]'
                          : 'bg-[#150d01] text-[#7e6c55] border-[#3f301d]'
                      }`}
                    >
                      ★
                    </button>
                  ))}
                </div>
              </div>
            </div>
            <Textarea
              label="Your Experience"
              placeholder="Share how Acharya Dev Sharma guided you (minimum 10 characters)..."
              value={comment}
              maxLength={500}
              showCount
              onChange={(e) => setComment(e.target.value)}
              required
            />
            {error ? <p className="text-body-sm text-error">{error}</p> : null}
            {notice ? <p className="text-body-sm text-tertiary">{notice}</p> : null}
            <Button type="submit" size="sm" isLoading={submitting}>
              Publish Review →
            </Button>
          </form>
        </Card>

        <Modal
          open={Boolean(videoPreview)}
          onClose={() => setVideoPreview(null)}
          title="Verified Consultation Testimonial"
        >
          {videoPreview ? (
            <div className="space-y-4">
              <Badge tone="gold">{videoPreview.topic}</Badge>
              <p className="text-body-md text-[#f3e0c4]">“{videoPreview.comment}”</p>
              <p className="text-xs text-[#c5b49d]">
                Recorded & audited post-session log from {videoPreview.user?.fullName ?? 'Verified Seeker'}.
              </p>
            </div>
          ) : null}
        </Modal>
      </div>
    </PublicShell>
  );
}
