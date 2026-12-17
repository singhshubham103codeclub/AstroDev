'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Badge, Button, Card, Input, Pagination, Select, StatCard, useToast } from '@astrodev/ui';
import { formatIstDateTime } from '@astrodev/utils';
import { AdminShell } from '@/components/AdminShell';
import { useAdminAuth } from '@/components/AdminProviders';
import { fetchAdminReviews, moderateAdminReview } from '@/lib/admin-api';
import { ReviewModerationStatus, type AdminReviewItem } from '@astrodev/types';
import { AuthHttpError } from '@astrodev/utils';

export default function AdminReviewsPage() {
  const { user, token, isLiveBackend } = useAdminAuth();
  const toast = useToast();
  const cache = useQueryClient();
  const [ratingFilter, setRatingFilter] = useState('');
  const [status, setStatus] = useState<ReviewModerationStatus | ''>('');
  const [page, setPage] = useState(1);
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const query = {
    page,
    limit: 20,
    rating: Number(ratingFilter) || undefined,
    moderationStatus: status || undefined,
  };
  const reviewsQuery = useQuery({
    staleTime: 0,
    refetchOnWindowFocus: true,
    queryKey: ['admin-reviews', user?.id, query],
    queryFn: () => fetchAdminReviews(token!, query),
    enabled: isLiveBackend,
  });
  const summary = reviewsQuery.data?.summary;
  const mutation = useMutation({
    mutationFn: ({ review, next }: { review: AdminReviewItem; next: ReviewModerationStatus }) =>
      moderateAdminReview(token!, review.id, {
        moderationStatus: next,
        expectedModeratedAt: review.moderatedAt,
        reason: reasons[review.id]?.trim() || undefined,
      }),
    onSuccess: async (result) => {
      toast.success(`Review marked ${result.moderationStatus}.`);
      setReasons((prev) => ({ ...prev, [result.id]: '' }));
      if (
        page > 1 &&
        status &&
        result.moderationStatus !== status &&
        reviewsQuery.data?.items.length === 1
      ) {
        setPage(page - 1);
      }
      await cache.invalidateQueries({ queryKey: ['admin-reviews'] });
    },
    onError: async (error) => {
      if (error instanceof AuthHttpError && error.status === 409) {
        await cache.invalidateQueries({ queryKey: ['admin-reviews'] });
      }
    },
  });

  return (
    <AdminShell
      title="Customer Reviews & Moderation"
      subtitle="Verify post-consultation seeker testimonials and manage public storefront visibility."
    >
      {!isLiveBackend ? (
        <p>Sign in with an administrator account to moderate reviews.</p>
      ) : (
        <>
          <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <StatCard
              label="Average Rating"
              value={summary?.averageRating ? `${summary.averageRating.toFixed(2)} ★` : '—'}
              icon="star"
              tone="gold"
            />
            <StatCard
              label="Published Testimonials"
              value={summary?.visibleCount ?? '—'}
              icon="verified"
              tone="emerald"
            />
            <StatCard
              label="Flagged / Hidden"
              value={summary?.flaggedOrHiddenCount ?? '—'}
              icon="visibility_off"
              tone="saffron"
            />
          </section>

          <div className="flex flex-wrap justify-end gap-4">
            <div className="w-52">
              <Select
                id="review-status"
                label="Moderation status"
                value={status}
                onChange={(e) => {
                  setStatus(e.target.value as ReviewModerationStatus | '');
                  setPage(1);
                }}
              >
                <option value="">All statuses</option>
                {Object.values(ReviewModerationStatus).map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </Select>
            </div>
            <div className="w-52">
              <Select
                id="review-rating"
                label="Filter by Star Rating"
                value={ratingFilter}
                onChange={(e) => {
                  setRatingFilter(e.target.value);
                  setPage(1);
                }}
              >
                <option value="">All Ratings</option>
                {[5, 4, 3, 2, 1].map((n) => (
                  <option key={n} value={n}>
                    {n} stars
                  </option>
                ))}
              </Select>
            </div>
          </div>
          {mutation.error && (
            <p role="alert" className="text-error">
              {mutation.error.message}
            </p>
          )}
          {reviewsQuery.isLoading ? (
            <p role="status">Loading reviews…</p>
          ) : reviewsQuery.isError ? (
            <p role="alert">
              {reviewsQuery.error.message}{' '}
              <button onClick={() => reviewsQuery.refetch()}>Retry</button>
            </p>
          ) : !reviewsQuery.data?.items.length ? (
            <p>No matching reviews.</p>
          ) : null}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {reviewsQuery.data?.items.map((rev) => (
              <Card key={rev.id} className="space-y-3 flex flex-col justify-between">
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Badge tone="gold">{'★'.repeat(rev.rating)}</Badge>
                      <Badge tone="neutral">{rev.topic}</Badge>
                    </div>
                    <Badge
                      tone={
                        rev.moderationStatus === 'VISIBLE'
                          ? 'emerald'
                          : rev.moderationStatus === 'HIDDEN'
                            ? 'error'
                            : 'saffron'
                      }
                    >
                      {rev.moderationStatus}
                    </Badge>
                  </div>
                  <p className="text-body-sm text-on-surface leading-relaxed">“{rev.comment}”</p>
                  <div className="text-xs text-on-surface-variant">
                    By {rev.user?.fullName ?? 'Customer'} • {formatIstDateTime(rev.createdAt)}
                    <p>
                      {rev.booking
                        ? `${rev.booking.bookingCode} • ${rev.booking.format} • ${rev.booking.status}`
                        : 'No linked booking'}{' '}
                      • {rev.isVerified ? 'Verified' : 'Unverified'}
                    </p>
                    <p>Review {rev.id}</p>
                  </div>
                </div>

                <Input
                  id={`reason-${rev.id}`}
                  label="Moderation reason (optional)"
                  value={reasons[rev.id] ?? ''}
                  maxLength={300}
                  onChange={(e) => setReasons({ ...reasons, [rev.id]: e.target.value })}
                />
                <div className="flex flex-wrap gap-2 pt-2 border-t border-outline-variant/40">
                  <Button
                    type="button"
                    size="sm"
                    variant={rev.moderationStatus === 'VISIBLE' ? 'primary' : 'outline'}
                    disabled={mutation.isPending || reviewsQuery.isFetching}
                    isLoading={
                      mutation.isPending &&
                      mutation.variables.review.id === rev.id &&
                      mutation.variables.next === ReviewModerationStatus.VISIBLE
                    }
                    onClick={() =>
                      mutation.mutate({ review: rev, next: ReviewModerationStatus.VISIBLE })
                    }
                  >
                    Approve
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={mutation.isPending || reviewsQuery.isFetching}
                    isLoading={
                      mutation.isPending &&
                      mutation.variables.review.id === rev.id &&
                      mutation.variables.next === ReviewModerationStatus.FLAGGED
                    }
                    onClick={() =>
                      mutation.mutate({ review: rev, next: ReviewModerationStatus.FLAGGED })
                    }
                  >
                    Flag
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={mutation.isPending || reviewsQuery.isFetching}
                    isLoading={
                      mutation.isPending &&
                      mutation.variables.review.id === rev.id &&
                      mutation.variables.next === ReviewModerationStatus.HIDDEN
                    }
                    onClick={() =>
                      mutation.mutate({ review: rev, next: ReviewModerationStatus.HIDDEN })
                    }
                  >
                    Hide
                  </Button>
                </div>
              </Card>
            ))}
          </div>
          {reviewsQuery.data && <Pagination {...reviewsQuery.data.meta} onPageChange={setPage} />}
        </>
      )}
    </AdminShell>
  );
}
