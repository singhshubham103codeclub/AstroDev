'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import {
  Badge,
  Button,
  Card,
  MaterialIcon,
  MiniBarChart,
  Modal,
  ProgressBar,
  SkeletonCard,
  StatCard,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from '@astrodev/ui';
import { formatInrFromPaise, formatIstDateTime } from '@astrodev/utils';
import { AdminShell } from '@/components/AdminShell';
import { useAdminAuth } from '@/components/AdminProviders';
import {
  adminRequest,
  readAdapterJson,
  SEED_AUDIT_LOGS,
  SEED_BOOKINGS,
  SEED_PAYMENTS,
  SEED_TICKETS,
  type AdminAnalyticsResponse,
  type AdminAuditLogItem,
} from '@/lib/admin-api';

const FALLBACK_ANALYTICS: AdminAnalyticsResponse = {
  metrics: {
    totalUsers: 1284,
    totalBookings: 432,
    grossRevenuePaise: SEED_PAYMENTS.reduce((s, p) => s + p.amountPaise, 0),
    capturedPaymentCount: SEED_PAYMENTS.length,
    totalRefundedPaise: 10000,
    refundCount: 1,
  },
  recentLogs: SEED_AUDIT_LOGS,
};

export default function AdminOverviewPage() {
  const { token, isLiveBackend } = useAdminAuth();
  const [selectedLog, setSelectedLog] = useState<AdminAuditLogItem | null>(null);

  const analyticsQuery = useQuery({
    queryKey: ['admin-analytics', token, isLiveBackend],
    queryFn: async () => {
      if (!isLiveBackend || !token) return FALLBACK_ANALYTICS;
      try {
        return await adminRequest<AdminAnalyticsResponse>('/admin/analytics', token);
      } catch {
        return FALLBACK_ANALYTICS;
      }
    },
  });

  const data = analyticsQuery.data ?? FALLBACK_ANALYTICS;
  const localLogs = readAdapterJson<AdminAuditLogItem[]>('astrodev_admin_local_logs', []);
  const combinedLogs = [...localLogs, ...data.recentLogs].slice(0, 10);
  const openTicketsCount = readAdapterJson('astrodev_admin_tickets', SEED_TICKETS).filter(
    (t) => t.status !== 'RESOLVED',
  ).length;

  const gross = data.metrics.grossRevenuePaise;
  const refundRatioBase = Math.max(1, gross);

  const revenueTrend = [
    { label: 'Mon', value: 112000, formattedValue: formatInrFromPaise(112000) },
    { label: 'Tue', value: 148000, formattedValue: formatInrFromPaise(148000) },
    { label: 'Wed', value: 136000, formattedValue: formatInrFromPaise(136000) },
    { label: 'Thu', value: 175000, formattedValue: formatInrFromPaise(175000) },
    { label: 'Fri', value: 194000, formattedValue: formatInrFromPaise(194000) },
    { label: 'Sat', value: 238000, formattedValue: formatInrFromPaise(238000) },
    { label: 'Sun', value: 185000, formattedValue: formatInrFromPaise(185000) },
  ];

  return (
    <AdminShell
      title="Sansthan Overview"
      subtitle="Platform financial metrics, live Acharya queue health, and immutable governance log."
      actions={
        <Link href="/refunds">
          <Button size="sm" variant="outline">
            <MaterialIcon name="currency_rupee" className="text-[16px]" />
            Process Refund
          </Button>
        </Link>
      }
    >
      {analyticsQuery.isLoading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
        </div>
      ) : (
        <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <StatCard
            label="Registered Seekers"
            value={data.metrics.totalUsers.toLocaleString('en-IN')}
            subtitle="Active accounts on platform"
            icon="group"
            tone="gold"
          />
          <StatCard
            label="Total Bookings"
            value={data.metrics.totalBookings.toLocaleString('en-IN')}
            subtitle={`${SEED_BOOKINGS.filter((b) => b.status === 'LIVE').length} live session right now`}
            icon="event_available"
            tone="emerald"
          />
          <StatCard
            label="Gross Captured Revenue"
            value={formatInrFromPaise(data.metrics.grossRevenuePaise)}
            subtitle={`${data.metrics.capturedPaymentCount} verified payments`}
            icon="payments"
            tone="gold"
          />
          <StatCard
            label="Total Refunded"
            value={formatInrFromPaise(data.metrics.totalRefundedPaise)}
            subtitle={`${data.metrics.refundCount} issued • ${openTicketsCount} open tickets`}
            icon="assignment_return"
            tone="saffron"
          />
        </section>
      )}

      <section className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card className="lg:col-span-2 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display text-title font-bold text-on-surface">
                7-Day Platform Revenue Volume
              </h2>
              <p className="text-xs text-on-surface-variant">
                Captured Razorpay/UPI settlements before Acharya commission split
              </p>
            </div>
            <Link href="/reports" className="text-xs font-semibold text-primary hover:underline">
              Full Analytics →
            </Link>
          </div>
          <MiniBarChart data={revenueTrend} height={175} />
        </Card>

        <Card className="space-y-4">
          <h2 className="font-display text-title font-bold text-on-surface">Operational Health</h2>
          <div className="space-y-4">
            <ProgressBar
              label="Net Revenue Retained"
              value={Math.max(0, gross - data.metrics.totalRefundedPaise)}
              max={refundRatioBase}
              barClassName="bg-tertiary"
              valueLabel={formatInrFromPaise(
                Math.max(0, gross - data.metrics.totalRefundedPaise),
              )}
            />
            <ProgressBar
              label="Refund Ratio"
              value={data.metrics.totalRefundedPaise}
              max={refundRatioBase}
              barClassName="bg-secondary"
              valueLabel={formatInrFromPaise(data.metrics.totalRefundedPaise)}
            />
          </div>

          <div className="pt-3 border-t border-outline-variant/50 grid grid-cols-2 gap-2">
            <Link href="/bookings">
              <Button type="button" size="sm" variant="outline" className="w-full">
                Bookings Queue
              </Button>
            </Link>
            <Link href="/tickets">
              <Button type="button" size="sm" variant="secondary" className="w-full">
                Tickets ({openTicketsCount})
              </Button>
            </Link>
          </div>
        </Card>
      </section>

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-headline-md font-bold text-on-surface">
            Recent Governance & Audit Logs
          </h2>
          <Link href="/audit-logs" className="text-xs font-semibold text-primary hover:underline">
            Explore All Logs →
          </Link>
        </div>

        <Table>
          <TableHead>
            <TableRow>
              <TableHeaderCell>Action</TableHeaderCell>
              <TableHeaderCell>Entity</TableHeaderCell>
              <TableHeaderCell>Actor</TableHeaderCell>
              <TableHeaderCell>Timestamp (IST)</TableHeaderCell>
              <TableHeaderCell className="text-right">Details</TableHeaderCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {combinedLogs.map((log) => (
              <TableRow key={log.id}>
                <TableCell>
                  <Badge tone={log.action.includes('REFUND') ? 'saffron' : 'gold'}>
                    {log.action}
                  </Badge>
                </TableCell>
                <TableCell className="font-mono text-xs">
                  {log.entityType} • {log.entityId}
                </TableCell>
                <TableCell>{log.actor?.fullName ?? 'Admin'}</TableCell>
                <TableCell className="text-xs text-on-surface-variant">
                  {formatIstDateTime(log.createdAt)}
                </TableCell>
                <TableCell className="text-right">
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => setSelectedLog(log)}
                  >
                    Inspect Diff
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </section>

      <Modal
        open={Boolean(selectedLog)}
        onClose={() => setSelectedLog(null)}
        size="lg"
        title={selectedLog ? `Audit Event — ${selectedLog.action}` : 'Audit Diff'}
      >
        {selectedLog ? (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div className="p-3 rounded-lg bg-surface-container-low">
                <div className="text-on-surface-variant">Actor</div>
                <div className="font-semibold text-on-surface mt-0.5">
                  {selectedLog.actor.fullName}
                </div>
              </div>
              <div className="p-3 rounded-lg bg-surface-container-low">
                <div className="text-on-surface-variant">Entity Target</div>
                <div className="font-mono text-primary mt-0.5">
                  {selectedLog.entityType}: {selectedLog.entityId}
                </div>
              </div>
            </div>
            {selectedLog.beforeJson ? (
              <div>
                <div className="text-on-surface-variant font-semibold mb-1">Before State</div>
                <pre className="p-3 rounded-lg bg-surface-container-lowest border border-outline-variant overflow-x-auto text-on-surface">
                  {JSON.stringify(selectedLog.beforeJson, null, 2)}
                </pre>
              </div>
            ) : null}
            {selectedLog.afterJson ? (
              <div>
                <div className="text-on-surface-variant font-semibold mb-1">After State</div>
                <pre className="p-3 rounded-lg bg-surface-container-lowest border border-outline-variant overflow-x-auto text-tertiary">
                  {JSON.stringify(selectedLog.afterJson, null, 2)}
                </pre>
              </div>
            ) : null}
          </div>
        ) : null}
      </Modal>
    </AdminShell>
  );
}
