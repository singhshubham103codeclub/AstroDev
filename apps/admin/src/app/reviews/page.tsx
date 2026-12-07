'use client';

import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Badge, Button, Card, Select, StatCard, useToast } from '@astrodev/ui';
import { formatIstDateTime } from '@astrodev/utils';
import { AdminShell } from '@/components/AdminShell';
import { useAdminAuth } from '@/components/AdminProviders';
import {
  adminRequest,
  appendLocalAuditLog,
  readAdapterJson,
  SEED_REVIEWS,
  writeAdapterJson,
  type AdminReviewItem,
} from '@/lib/admin-api';

const REVIEW_MOD_KEY = 'astrodev_admin_review_moderation';

export default function AdminReviewsPage() {
  const { user } = useAdminAuth();
  const toast = useToast();
  const [ratingFilter, setRatingFilter] = useState('ALL');
  const [modOverrides, setModOverrides] = useState<
    Record<string, AdminReviewItem['moderationStatus']>
  >(() => readAdapterJson(REVIEW_MOD_KEY, {}));

  const reviewsQuery = useQuery({
    queryKey: ['admin-reviews'],
    queryFn: async () => {
      try {
        const res = await adminRequest<AdminReviewItem[]>('/reviews?page=1&limit=25', null);
        return res.length > 0 ? res : SEED_REVIEWS;
      } catch {
        return SEED_REVIEWS;
      }
    },
  });

  const rows = useMemo(
    () =>
      (reviewsQuery.data ?? SEED_REVIEWS).map((r) => ({
        ...r,
        moderationStatus: modOverrides[r.id] ?? r.moderationStatus ?? 'VISIBLE',
      })),
    [reviewsQuery.data, modOverrides],
  );

  const filtered = rows.filter((r) =>
    ratingFilter === 'ALL' ? true : r.rating === Number(ratingFilter),
  );

  function setStatus(reviewId: string, status: AdminReviewItem['moderationStatus']) {
    const next = { ...modOverrides, [reviewId]: status };
    setModOverrides(next);
    writeAdapterJson(REVIEW_MOD_KEY, next);
    appendLocalAuditLog({
      action: 'REVIEW_MODERATED',
      entityType: 'REVIEW',
      entityId: reviewId,
      afterJson: { moderationStatus: status },
      actor: { fullName: user?.fullName ?? 'Admin', email: user?.email },
    });
    toast.success(`Review marked ${status}.`);
  }

  const avg =
    rows.length > 0
      ? (rows.reduce((acc, r) => acc + r.rating, 0) / rows.length).toFixed(2)
      : '4.9';

  return (
    <AdminShell
      title="Customer Reviews & Moderation"
      subtitle="Verify post-consultation seeker testimonials and manage public storefront visibility."
    >
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard label="Average Rating" value={`${avg} ★`} icon="star" tone="gold" />
        <StatCard
          label="Published Testimonials"
          value={rows.filter((r) => r.moderationStatus === 'VISIBLE').length}
          icon="verified"
          tone="emerald"
        />
        <StatCard
          label="Flagged / Hidden"
          value={rows.filter((r) => r.moderationStatus !== 'VISIBLE').length}
          icon="visibility_off"
          tone="saffron"
        />
      </section>

      <div className="flex justify-end">
        <div className="w-52">
          <Select
            label="Filter by Star Rating"
            value={ratingFilter}
            onChange={(e) => setRatingFilter(e.target.value)}
          >
            <option value="ALL">All Ratings</option>
            <option value="5">5 Stars Only</option>
            <option value="4">4 Stars Only</option>
            <option value="3">3 Stars & Below</option>
          </Select>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {filtered.map((rev) => (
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
                By {rev.user?.fullName ?? 'Verified Seeker'} • {formatIstDateTime(rev.createdAt)}
              </div>
            </div>

            <div className="flex gap-2 pt-2 border-t border-outline-variant/40">
              <Button
                type="button"
                size="sm"
                variant={rev.moderationStatus === 'VISIBLE' ? 'primary' : 'outline'}
                onClick={() => setStatus(rev.id, 'VISIBLE')}
              >
                Approve
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setStatus(rev.id, 'FLAGGED')}
              >
                Flag
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setStatus(rev.id, 'HIDDEN')}
              >
                Hide
              </Button>
            </div>
          </Card>
        ))}
      </div>
    </AdminShell>
  );
}
