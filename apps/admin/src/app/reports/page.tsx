'use client';

import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button, Card, MaterialIcon, MiniBarChart, ProgressBar, StatCard, useToast } from '@astrodev/ui';
import { formatInrFromPaise } from '@astrodev/utils';
import { AdminShell } from '@/components/AdminShell';
import { useAdminAuth } from '@/components/AdminProviders';
import {
  adminRequest,
  SEED_BOOKINGS,
  SEED_PAYMENTS,
  type AdminAnalyticsResponse,
  type AdminBookingItem,
} from '@/lib/admin-api';

export default function AdminReportsPage() {
  const { token, isLiveBackend } = useAdminAuth();
  const toast = useToast();

  const analyticsQuery = useQuery({
    queryKey: ['admin-reports-analytics', token, isLiveBackend],
    queryFn: async () => {
      if (!isLiveBackend || !token) {
        return {
          metrics: {
            totalUsers: 1284,
            totalBookings: 432,
            grossRevenuePaise: SEED_PAYMENTS.reduce((s, p) => s + p.amountPaise, 0),
            capturedPaymentCount: SEED_PAYMENTS.length,
            totalRefundedPaise: 10000,
            refundCount: 1,
          },
          recentLogs: [],
        } as AdminAnalyticsResponse;
      }
      try {
        return await adminRequest<AdminAnalyticsResponse>('/admin/analytics', token);
      } catch {
        return {
          metrics: {
            totalUsers: 1284,
            totalBookings: 432,
            grossRevenuePaise: SEED_PAYMENTS.reduce((s, p) => s + p.amountPaise, 0),
            capturedPaymentCount: SEED_PAYMENTS.length,
            totalRefundedPaise: 10000,
            refundCount: 1,
          },
          recentLogs: [],
        };
      }
    },
  });

  const bookingsQuery = useQuery({
    queryKey: ['admin-reports-bookings', token, isLiveBackend],
    queryFn: async () => {
      if (!isLiveBackend || !token) return SEED_BOOKINGS;
      try {
        return await adminRequest<AdminBookingItem[]>('/admin/bookings', token);
      } catch {
        return SEED_BOOKINGS;
      }
    },
  });

  const metrics = analyticsQuery.data?.metrics ?? {
    totalUsers: 1284,
    totalBookings: 432,
    grossRevenuePaise: 449700,
    capturedPaymentCount: 3,
    totalRefundedPaise: 10000,
    refundCount: 1,
  };
  const bookings = bookingsQuery.data ?? SEED_BOOKINGS;

  const formatCounts = {
    VIDEO: bookings.filter((b) => b.format === 'VIDEO').length,
    AUDIO: bookings.filter((b) => b.format === 'AUDIO').length,
    CHAT: bookings.filter((b) => b.format === 'CHAT').length,
  };
  const totalBk = Math.max(1, bookings.length);

  const monthlySeries = [
    { label: 'May', value: 640000, formattedValue: formatInrFromPaise(640000) },
    { label: 'Jun', value: 785000, formattedValue: formatInrFromPaise(785000) },
    { label: 'Jul', value: 890000, formattedValue: formatInrFromPaise(890000) },
    { label: 'Aug', value: 942000, formattedValue: formatInrFromPaise(942000) },
    { label: 'Sep', value: 1120000, formattedValue: formatInrFromPaise(1120000) },
    { label: 'Oct', value: 1380000, formattedValue: formatInrFromPaise(1380000) },
  ];

  function handleExportCsv() {
    const header = 'BookingCode,Seeker,Format,Status,ScheduledStartAt,EstimatedInr\n';
    const rows = bookings
      .map(
        (b) =>
          `"${b.bookingCode}","${b.user.fullName}","${b.format}","${b.status}","${b.scheduledStartAt}","${Math.round(b.estimatedPaise / 100)}"`,
      )
      .join('\n');
    const blob = new Blob([header + rows], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `astrodev-sansthan-report-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    toast.success('Exported CSV analytics report.');
  }

  const netPaise = Math.max(0, metrics.grossRevenuePaise - metrics.totalRefundedPaise);

  return (
    <AdminShell
      title="Reports & Financial Analytics"
      subtitle="Cohort conversion metrics, consultation format mix, and downloadable CSV reconciliation."
      actions={
        <Button type="button" size="sm" variant="outline" onClick={handleExportCsv}>
          <MaterialIcon name="download" className="text-[18px]" />
          Export CSV Report
        </Button>
      }
    >
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <StatCard
          label="Gross Platform Volume"
          value={formatInrFromPaise(metrics.grossRevenuePaise)}
          icon="account_balance"
          tone="gold"
        />
        <StatCard
          label="Net Settled Volume"
          value={formatInrFromPaise(netPaise)}
          icon="trending_up"
          tone="emerald"
        />
        <StatCard
          label="Average Recharge"
          value={formatInrFromPaise(
            Math.round(metrics.grossRevenuePaise / Math.max(1, metrics.capturedPaymentCount)),
          )}
          icon="receipt"
          tone="saffron"
        />
        <StatCard
          label="Total Bookings"
          value={metrics.totalBookings.toLocaleString('en-IN')}
          icon="event"
          tone="neutral"
        />
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card className="space-y-4">
          <h2 className="font-display text-title font-bold text-on-surface">
            6-Month Revenue Growth
          </h2>
          <MiniBarChart data={monthlySeries} height={180} />
        </Card>

        <Card className="space-y-4">
          <h2 className="font-display text-title font-bold text-on-surface">
            Consultation Format Mix
          </h2>
          <div className="space-y-3 pt-1">
            <ProgressBar
              label="Video Consultations"
              value={formatCounts.VIDEO}
              max={totalBk}
              barClassName="bg-primary"
              valueLabel={`${formatCounts.VIDEO} bookings`}
            />
            <ProgressBar
              label="Private Audio Calls"
              value={formatCounts.AUDIO}
              max={totalBk}
              barClassName="bg-secondary"
              valueLabel={`${formatCounts.AUDIO} bookings`}
            />
            <ProgressBar
              label="1-on-1 Live Chat"
              value={formatCounts.CHAT}
              max={totalBk}
              barClassName="bg-tertiary"
              valueLabel={`${formatCounts.CHAT} bookings`}
            />
          </div>
        </Card>
      </div>
    </AdminShell>
  );
}
