'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import {
  Badge,
  Button,
  EmptyState,
  Input,
  MaterialIcon,
  SkeletonCard,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
  Tabs,
} from '@astrodev/ui';
import { formatInrFromPaise, formatIstDateTime } from '@astrodev/utils';
import { AdminShell } from '@/components/AdminShell';
import { useAdminAuth } from '@/components/AdminProviders';
import { adminRequest, SEED_PAYMENTS, type AdminPaymentItem } from '@/lib/admin-api';

function paymentTone(status: string): 'gold' | 'emerald' | 'saffron' | 'error' | 'neutral' {
  if (status === 'CAPTURED') return 'emerald';
  if (status === 'PARTIALLY_REFUNDED') return 'saffron';
  if (status === 'REFUNDED') return 'neutral';
  if (status === 'FAILED') return 'error';
  return 'gold';
}

export default function AdminPaymentsPage() {
  const { token, isLiveBackend } = useAdminAuth();
  const [statusTab, setStatusTab] = useState('ALL');
  const [search, setSearch] = useState('');

  const paymentsQuery = useQuery({
    queryKey: ['admin-payments', token, isLiveBackend],
    queryFn: async () => {
      if (!isLiveBackend || !token) return SEED_PAYMENTS;
      try {
        return await adminRequest<AdminPaymentItem[]>('/admin/payments', token);
      } catch {
        return SEED_PAYMENTS;
      }
    },
  });

  const rows = paymentsQuery.data ?? SEED_PAYMENTS;

  const filtered = useMemo(() => {
    return rows.filter((p) => {
      if (statusTab !== 'ALL' && p.status !== statusTab) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const hay = `${p.id} ${p.gatewayOrderId} ${p.user.fullName} ${p.user.email} ${p.paymentMethod ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [rows, statusTab, search]);

  return (
    <AdminShell
      title="Payments & Gateway Ledger"
      subtitle="Verify Razorpay UPI/Card recharge captures, bonus allocations, and jump directly to refunds."
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs
          value={statusTab}
          onChange={setStatusTab}
          items={[
            { key: 'ALL', label: 'All Payments', count: rows.length },
            {
              key: 'CAPTURED',
              label: 'Captured',
              count: rows.filter((r) => r.status === 'CAPTURED').length,
            },
            {
              key: 'PARTIALLY_REFUNDED',
              label: 'Partially Refunded',
              count: rows.filter((r) => r.status === 'PARTIALLY_REFUNDED').length,
            },
            {
              key: 'REFUNDED',
              label: 'Refunded',
              count: rows.filter((r) => r.status === 'REFUNDED').length,
            },
          ]}
        />
        <div className="relative w-full sm:w-80">
          <MaterialIcon
            name="search"
            className="text-[18px] text-outline absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
          />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search order ID, seeker, method..."
            className="pl-10"
          />
        </div>
      </div>

      {paymentsQuery.isLoading ? (
        <SkeletonCard />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon="receipt_long"
          title="No matching transactions"
          description="Clear search or status filters to see all gateway captures."
        />
      ) : (
        <Table>
          <TableHead>
            <TableRow>
              <TableHeaderCell>Order / Gateway ID</TableHeaderCell>
              <TableHeaderCell>Seeker</TableHeaderCell>
              <TableHeaderCell>Amount (+Bonus)</TableHeaderCell>
              <TableHeaderCell>Method</TableHeaderCell>
              <TableHeaderCell>Status</TableHeaderCell>
              <TableHeaderCell>Captured At (IST)</TableHeaderCell>
              <TableHeaderCell className="text-right">Action</TableHeaderCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {filtered.map((pay) => {
              const refundedTotal = pay.refunds.reduce((acc, r) => acc + r.amountPaise, 0);
              const refundableRemaining = pay.amountPaise - refundedTotal;
              return (
                <TableRow key={pay.id}>
                  <TableCell>
                    <div className="font-mono text-xs font-semibold text-primary">
                      {pay.gatewayOrderId}
                    </div>
                    <div className="text-[11px] text-on-surface-variant">{pay.id}</div>
                  </TableCell>
                  <TableCell>
                    <div className="font-semibold text-on-surface">{pay.user.fullName}</div>
                    <div className="text-xs text-on-surface-variant">{pay.user.email}</div>
                  </TableCell>
                  <TableCell>
                    <div className="font-semibold text-on-surface">
                      {formatInrFromPaise(pay.amountPaise)}
                    </div>
                    {pay.bonusPaise > 0 ? (
                      <div className="text-xs text-tertiary">
                        +{formatInrFromPaise(pay.bonusPaise)} promo bonus
                      </div>
                    ) : null}
                  </TableCell>
                  <TableCell>{pay.paymentMethod ?? pay.provider}</TableCell>
                  <TableCell>
                    <Badge tone={paymentTone(pay.status)}>{pay.status}</Badge>
                  </TableCell>
                  <TableCell className="text-xs text-on-surface-variant">
                    {formatIstDateTime(pay.createdAt)}
                  </TableCell>
                  <TableCell className="text-right">
                    {refundableRemaining > 0 &&
                    (pay.status === 'CAPTURED' || pay.status === 'PARTIALLY_REFUNDED') ? (
                      <Link href={`/refunds?paymentId=${encodeURIComponent(pay.id)}`}>
                        <Button type="button" size="sm" variant="outline">
                          Issue Refund
                        </Button>
                      </Link>
                    ) : (
                      <span className="text-xs text-on-surface-variant">Settled</span>
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      )}
    </AdminShell>
  );
}
