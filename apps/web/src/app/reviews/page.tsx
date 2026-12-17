'use client';

import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Badge,
  Button,
  Card,
  Input,
  Pagination,
  ProgressBar,
  Select,
  Textarea,
} from '@astrodev/ui';
import { formatIstDateTime } from '@astrodev/utils';
import Link from 'next/link';
import { ConsultationFormat, UserRole, type PublicReviewsFilterQuery } from '@astrodev/types';
import { PublicShell } from '@/components/layout/PublicShell';
import { fetchReviewsPage, fetchReviewBookings } from '@/services/astrology.service';
import { useAuthStore } from '@/store/auth.store';
import { REVIEW_CONFIRMATION, useSubmitReview } from '@/lib/use-submit-review';

export default function ReviewsPage() {
  const { accessToken, user, hydrated } = useAuthStore();
  const [page, setPage] = useState(1);
  const [filters, setFilters] = useState<PublicReviewsFilterQuery>({ sort: 'recent' });
  const [bookingPage, setBookingPage] = useState(1);
  const [bookingId, setBookingId] = useState('');
  const [topic, setTopic] = useState('');
  const [comment, setComment] = useState('');
  const [rating, setRating] = useState(5);
  const [hoverRating, setHoverRating] = useState<number | null>(null);
  const customer = Boolean(accessToken && user?.role === UserRole.CUSTOMER);
  const submission = useSubmitReview(accessToken);
  const query = { ...filters, topic: filters.topic?.trim(), page, limit: 9 };
  const reviewsQuery = useQuery({
    staleTime: 0,
    refetchOnWindowFocus: true,
    queryKey: ['public-reviews', query],
    queryFn: () => fetchReviewsPage(query),
  });
  const summary = reviewsQuery.data?.summary;
  const bookings = useQuery({
    queryKey: ['review-bookings', user?.id, bookingPage],
    queryFn: () => fetchReviewBookings(bookingPage, accessToken!),
    enabled: customer,
  });

  function updateFilters(next: PublicReviewsFilterQuery) {
    setFilters(next);
    setPage(1);
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!bookings.data?.items.some((b) => b.id === bookingId)) return;
    submission.mutate(
      { bookingId, rating, topic, comment },
      {
        onSuccess: () => {
          setBookingId('');
          setBookingPage(1);
          setComment('');
          setTopic('');
        },
        onError: () => {
          if (bookingPage !== 1) setBookingId('');
          setBookingPage(1);
        },
      },
    );
  }

  return (
    <PublicShell>
      <div className="max-w-[1200px] mx-auto px-4 md:px-8 py-8 space-y-8">
        {/* Audit Summary Card matching index.html_12 */}
        <Card elevated className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-5 space-y-3">
            <Badge tone="emerald">Customer Feedback</Badge>
            <div className="font-display text-5xl text-[#f7ee7a]">
              {summary?.averageRating
                ? `${summary.averageRating.toFixed(1)} ★`
                : summary
                  ? 'Unrated'
                  : '—'}
            </div>
            <h1 className="font-headline-lg text-headline-lg text-white">
              Client Experiences & Verified Reviews
            </h1>
            <p className="text-body-sm text-[#c5b49d]">
              {summary
                ? `${summary.totalCount} published reviews • ${summary.verifiedCount} verified consultations`
                : null}
            </p>
          </div>
          <div className="lg:col-span-7 space-y-2.5">
            {summary?.ratingHistogram.map((row) => (
              <ProgressBar
                key={row.stars}
                label={`${row.stars} Star`}
                value={row.percentage}
                valueLabel={`${row.percentage}% (${row.count})`}
                barClassName="bg-[#f7ee7a]"
              />
            ))}
          </div>
        </Card>

        <div className="flex flex-wrap gap-2">
          {['All Reviews', 'Marriage', 'Career'].map((label) => (
            <button
              key={label}
              type="button"
              onClick={() =>
                updateFilters(
                  label === 'All Reviews' ? { sort: filters.sort } : { ...filters, topic: label },
                )
              }
              className={`px-3.5 py-1.5 rounded-full text-xs border transition-colors ${
                filters.topic === label ||
                (label === 'All Reviews' && !filters.topic && !filters.rating && !filters.format)
                  ? 'bg-[#f7ee7a] text-[#1c1304] border-[#f7ee7a] font-bold'
                  : 'bg-[#191004] border-[#3f301d] text-[#c5b49d] hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <Select
            aria-label="Rating filter"
            value={filters.rating ?? ''}
            onChange={(e) =>
              updateFilters({ ...filters, rating: Number(e.target.value) || undefined })
            }
          >
            <option value="">All ratings</option>
            {[5, 4, 3, 2, 1].map((n) => (
              <option key={n} value={n}>
                {n} stars
              </option>
            ))}
          </Select>
          <Select
            aria-label="Format filter"
            value={filters.format ?? ''}
            onChange={(e) =>
              updateFilters({
                ...filters,
                format: (e.target.value || undefined) as ConsultationFormat | undefined,
              })
            }
          >
            <option value="">All formats</option>
            <option value="CHAT">Chat</option>
            <option value="AUDIO">Voice calls</option>
            <option value="VIDEO">Video</option>
          </Select>
          <Input
            aria-label="Topic filter"
            placeholder="Filter by topic"
            maxLength={60}
            value={filters.topic ?? ''}
            onChange={(e) => updateFilters({ ...filters, topic: e.target.value })}
          />
          <Select
            aria-label="Sort reviews"
            value={filters.sort}
            onChange={(e) =>
              updateFilters({ ...filters, sort: e.target.value as 'recent' | 'highest' })
            }
          >
            <option value="recent">Sort: Most Recent</option>
            <option value="highest">Sort: Highest Rating</option>
          </Select>
        </div>
        {reviewsQuery.isLoading ? (
          <p role="status">Loading reviews…</p>
        ) : reviewsQuery.isError ? (
          <p role="alert">
            Reviews are unavailable. <button onClick={() => reviewsQuery.refetch()}>Retry</button>
          </p>
        ) : !reviewsQuery.data?.items.length ? (
          <p>{summary?.totalCount ? 'No matching reviews.' : 'No published reviews yet.'}</p>
        ) : null}
        {/* Review Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {reviewsQuery.data?.items.map((r) => (
            <Card key={r.id} className="flex flex-col justify-between gap-4">
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <Badge tone="gold">{r.topic}</Badge>
                  <span className="text-[#f7ee7a] font-bold">{'★'.repeat(r.rating)}</span>
                </div>
                <p className="text-body-md text-[#f3e0c4]">“{r.comment}”</p>
              </div>
              <div className="flex items-center justify-between text-xs text-[#c5b49d] border-t border-[#3f301d]/50 pt-3">
                <span>— {r.isVerified ? 'Verified consultation' : 'Customer feedback'}</span>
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
          {submission.isSuccess && (
            <p role="status" className="text-tertiary">
              {REVIEW_CONFIRMATION}
            </p>
          )}
          {submission.error && (
            <p role="alert" className="text-error">
              {submission.error.message}
            </p>
          )}
          {!hydrated ? (
            <p>Checking sign-in…</p>
          ) : !customer ? (
            <Link href="/login?next=/reviews" className="text-[#f7ee7a]">
              Sign in as a customer to review a consultation.
            </Link>
          ) : bookings.isLoading ? (
            <p>Loading consultations…</p>
          ) : bookings.isError ? (
            <p role="alert">
              {bookings.error.message} <button onClick={() => bookings.refetch()}>Retry</button>
            </p>
          ) : !bookings.data?.items.length ? (
            <p>No completed consultations awaiting feedback.</p>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <Select
                required
                id="booking"
                label="Completed consultation"
                value={bookingId}
                onChange={(e) => {
                  setBookingId(e.target.value);
                  submission.reset();
                }}
              >
                <option value="">Select a consultation</option>
                {bookings.data.items.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.bookingCode} • {b.format} • {formatIstDateTime(b.endedAt)}
                  </option>
                ))}
              </Select>
              {bookings.data.meta.totalPages > 1 && (
                <Pagination
                  {...bookings.data.meta}
                  onPageChange={(next) => {
                    setBookingPage(next);
                    setBookingId('');
                  }}
                />
              )}
              <p className="text-xs text-[#c5b49d]">
                Your topic and feedback will be public after approval. Leave out personal and
                contact details.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
                <Input
                  id="public-topic"
                  label="Consultation Topic"
                  maxLength={60}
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
                        aria-label={`Rate ${star} stars`}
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
                id="public-feedback"
                label="Your Experience"
                placeholder="Share how Acharya Dev Sharma guided you (minimum 10 characters)..."
                value={comment}
                maxLength={500}
                showCount
                onChange={(e) => setComment(e.target.value)}
                required
              />
              <Button
                type="submit"
                size="sm"
                isLoading={submission.isPending}
                disabled={!bookingId || submission.isPending}
              >
                Submit Review →
              </Button>
            </form>
          )}
        </Card>
      </div>
    </PublicShell>
  );
}
