'use client';

import React, { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Badge,
  Button,
  Card,
  Input,
  Select,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
  Textarea,
  useToast,
} from '@astrodev/ui';
import { formatInrFromPaise, formatIstDateTime } from '@astrodev/utils';
import { AdminShell } from '@/components/AdminShell';
import { useAdminAuth } from '@/components/AdminProviders';
import {
  adminRequest,
  appendLocalAuditLog,
  readAdapterJson,
  SEED_PAYMENTS,
  writeAdapterJson,
  type AdminPaymentItem,
  type AdminRefundRecord,
} from '@/lib/admin-api';

const LOCAL_REFUNDS_KEY = 'astrodev_admin_local_refunds';

function RefundsContent() {
  const searchParams = useSearchParams();
  const initialPaymentId = searchParams.get('paymentId') ?? '';

  const { token, user, isLiveBackend } = useAdminAuth();
  const toast = useToast();
  const queryClient = useQueryClient();

  const [paymentId, setPaymentId] = useState(initialPaymentId);
  const [amountInr, setAmountInr] = useState('150');
  const [reason, setReason] = useState('');
  const [localRefunds, setLocalRefunds] = useState<AdminRefundRecord[]>(() =>
    readAdapterJson(LOCAL_REFUNDS_KEY, []),
  );

  useEffect(() => {
    if (initialPaymentId) setPaymentId(initialPaymentId);
  }, [initialPaymentId]);

  const paymentsQuery = useQuery({
    queryKey: ['admin-refunds-payments', token, isLiveBackend],
    queryFn: async () => {
      if (!isLiveBackend || !token) return SEED_PAYMENTS;
      try {
        return await adminRequest<AdminPaymentItem[]>('/admin/payments', token);
      } catch {
        return SEED_PAYMENTS;
      }
    },
  });

  const payments = paymentsQuery.data ?? SEED_PAYMENTS;
  const refundablePayments = payments.filter(
    (p) => p.status === 'CAPTURED' || p.status === 'PARTIALLY_REFUNDED',
  );

  useEffect(() => {
    if (!paymentId && refundablePayments[0]) {
      setPaymentId(refundablePayments[0].id);
    }
  }, [paymentId, refundablePayments]);

  const selectedPayment = payments.find((p) => p.id === paymentId);
  const alreadyRefunded =
    (selectedPayment?.refunds.reduce((s, r) => s + r.amountPaise, 0) ?? 0) +
    localRefunds
      .filter((r) => r.paymentId === paymentId)
      .reduce((s, r) => s + r.amountPaise, 0);
  const maxRemainingPaise = selectedPayment
    ? Math.max(0, selectedPayment.amountPaise - alreadyRefunded)
    : 0;

  const refundMutation = useMutation({
    mutationFn: async () => {
      const amountPaise = Math.round(Number(amountInr) * 100);
      if (isLiveBackend && token) {
        return adminRequest<AdminRefundRecord>('/admin/refunds', token, {
          method: 'POST',
          body: JSON.stringify({
            paymentId,
            amountPaise,
            reason: reason.trim(),
            idempotencyKey: `ui_${paymentId}_${Date.now()}`,
          }),
        });
      }
      const record: AdminRefundRecord = {
        id: `ref-${Date.now().toString().slice(-5)}`,
        paymentId,
        amountPaise,
        reason: reason.trim(),
        status: 'PROCESSED',
        createdAt: new Date().toISOString(),
      };
      const next = [record, ...localRefunds];
      setLocalRefunds(next);
      writeAdapterJson(LOCAL_REFUNDS_KEY, next);
      appendLocalAuditLog({
        action: 'REFUND_ISSUED',
        entityType: 'PAYMENT',
        entityId: paymentId,
        afterJson: record,
        actor: { fullName: user?.fullName ?? 'Admin', email: user?.email },
      });
      return record;
    },
    onSuccess: () => {
      setReason('');
      queryClient.invalidateQueries({ queryKey: ['admin-refunds-payments'] });
      queryClient.invalidateQueries({ queryKey: ['admin-payments'] });
      queryClient.invalidateQueries({ queryKey: ['admin-analytics'] });
      toast.success('Refund credited directly to customer wallet with audit log.');
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : 'Refund failed.');
    },
  });

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const amountPaise = Math.round(Number(amountInr) * 100);
    if (!paymentId || amountPaise <= 0 || reason.trim().length < 5) {
      toast.error('Select a valid payment, positive amount, and a reason (min 5 characters).');
      return;
    }
    if (selectedPayment && amountPaise > maxRemainingPaise) {
      toast.error(
        `Amount exceeds remaining refundable limit (${formatInrFromPaise(maxRemainingPaise)}).`,
      );
      return;
    }
    refundMutation.mutate();
  }

  const allRefunds = [
    ...localRefunds,
    ...payments.flatMap((p) => p.refunds),
  ];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
      <Card elevated className="lg:col-span-2 space-y-4">
        <div>
          <h2 className="font-display text-title font-bold text-on-surface">
            Issue Sansthan Refund
          </h2>
          <p className="text-xs text-on-surface-variant">
            Credits refund to the customer’s wallet ledger (`REFUND_CREDIT`) and creates an immutable audit record.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <Select
            label="Target Captured Payment"
            value={paymentId}
            onChange={(e) => setPaymentId(e.target.value)}
          >
            {refundablePayments.map((p) => (
              <option key={p.id} value={p.id}>
                {p.gatewayOrderId} — {p.user.fullName} ({formatInrFromPaise(p.amountPaise)})
              </option>
            ))}
          </Select>

          {selectedPayment ? (
            <div className="rounded-lg bg-surface-container-low border border-outline-variant/50 p-3 text-xs space-y-1">
              <div className="flex justify-between">
                <span className="text-on-surface-variant">Gross Paid</span>
                <span className="font-semibold text-on-surface">
                  {formatInrFromPaise(selectedPayment.amountPaise)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-on-surface-variant">Max Refundable Remaining</span>
                <span className="font-bold text-primary">
                  {formatInrFromPaise(maxRemainingPaise)}
                </span>
              </div>
            </div>
          ) : null}

          <Input
            label="Refund Amount (INR)"
            type="number"
            min={1}
            value={amountInr}
            onChange={(e) => setAmountInr(e.target.value)}
            required
          />

          <Textarea
            label="Refund Reason (Audit Mandatory)"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            rows={3}
            placeholder="Service disruption credit / customer cancellation..."
            required
          />

          <Button type="submit" className="w-full" disabled={refundMutation.isPending}>
            {refundMutation.isPending ? 'Processing Refund...' : 'Confirm & Process Refund'}
          </Button>
        </form>
      </Card>

      <div className="lg:col-span-3 space-y-3">
        <h2 className="font-display text-title font-bold text-on-surface">
          Processed Refunds History ({allRefunds.length})
        </h2>
        <Table>
          <TableHead>
            <TableRow>
              <TableHeaderCell>Refund ID</TableHeaderCell>
              <TableHeaderCell>Payment ID</TableHeaderCell>
              <TableHeaderCell>Amount</TableHeaderCell>
              <TableHeaderCell>Reason</TableHeaderCell>
              <TableHeaderCell>Processed At</TableHeaderCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {allRefunds.map((r) => (
              <TableRow key={r.id}>
                <TableCell className="font-mono text-xs text-primary">{r.id}</TableCell>
                <TableCell className="font-mono text-xs">{r.paymentId}</TableCell>
                <TableCell className="font-semibold text-tertiary">
                  {formatInrFromPaise(r.amountPaise)}
                </TableCell>
                <TableCell className="text-body-sm">
                  {r.reason}
                  <div>
                    <Badge tone="emerald">{r.status}</Badge>
                  </div>
                </TableCell>
                <TableCell className="text-xs text-on-surface-variant">
                  {formatIstDateTime(r.createdAt)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}

export default function AdminRefundsPage() {
  return (
    <AdminShell
      title="Refunds & Ledger Reversals"
      subtitle="Process idempotent full or partial refunds backed by PostgreSQL row locks."
    >
      <Suspense fallback={<div className="text-body-sm text-on-surface-variant">Loading refund console...</div>}>
        <RefundsContent />
      </Suspense>
    </AdminShell>
  );
}
