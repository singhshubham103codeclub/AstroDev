'use client';

import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Badge,
  Button,
  Input,
  Modal,
  Select,
  SkeletonCard,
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
  SEED_CUSTOMERS,
  writeAdapterJson,
  type AdminCustomerItem,
  type WalletAdjustmentEntry,
} from '@/lib/admin-api';

const WALLET_ADJ_KEY = 'astrodev_admin_wallet_adjustments';

export default function AdminWalletsPage() {
  const { token, user, isLiveBackend } = useAdminAuth();
  const toast = useToast();

  const [adjustments, setAdjustments] = useState<WalletAdjustmentEntry[]>(() =>
    readAdapterJson(WALLET_ADJ_KEY, []),
  );
  const [targetCustomer, setTargetCustomer] = useState<AdminCustomerItem | null>(null);
  const [direction, setDirection] = useState<'CREDIT' | 'DEBIT'>('CREDIT');
  const [amountInr, setAmountInr] = useState('250');
  const [reason, setReason] = useState('');

  const customersQuery = useQuery({
    queryKey: ['admin-wallets-customers', token, isLiveBackend],
    queryFn: async () => {
      if (!isLiveBackend || !token) return SEED_CUSTOMERS;
      try {
        const res = await adminRequest<{ items: AdminCustomerItem[] }>(
          '/admin/customers?page=1&limit=30',
          token,
        );
        return res.items;
      } catch {
        return SEED_CUSTOMERS;
      }
    },
  });

  const wallets = useMemo(() => {
    const raw = customersQuery.data ?? SEED_CUSTOMERS;
    return raw.map((c) => {
      const delta = adjustments
        .filter((a) => a.userId === c.id)
        .reduce((acc, a) => acc + (a.direction === 'CREDIT' ? a.amountPaise : -a.amountPaise), 0);
      return {
        ...c,
        effectiveBalancePaise: Math.max(0, (c.wallet?.balancePaise ?? 0) + delta),
      };
    });
  }, [customersQuery.data, adjustments]);

  function handleApplyAdjustment(e: React.FormEvent) {
    e.preventDefault();
    if (!targetCustomer) return;
    const paise = Math.round(Number(amountInr) * 100);
    if (!Number.isFinite(paise) || paise <= 0 || !reason.trim()) {
      toast.error('Enter positive INR amount and detailed audit reason.');
      return;
    }
    const entry: WalletAdjustmentEntry = {
      id: `ADJ-${Date.now().toString().slice(-6)}`,
      userId: targetCustomer.id,
      userName: targetCustomer.fullName,
      direction,
      amountPaise: paise,
      reason: reason.trim(),
      createdAt: new Date().toISOString(),
    };
    const next = [entry, ...adjustments];
    setAdjustments(next);
    writeAdapterJson(WALLET_ADJ_KEY, next);
    appendLocalAuditLog({
      action: `ADMIN_WALLET_${direction}`,
      entityType: 'WALLET',
      entityId: targetCustomer.wallet?.id ?? targetCustomer.id,
      afterJson: entry,
      actor: { fullName: user?.fullName ?? 'Admin', email: user?.email },
    });
    toast.success(`${direction} of ${formatInrFromPaise(paise)} applied to ${targetCustomer.fullName}.`);
    setTargetCustomer(null);
    setReason('');
  }

  return (
    <AdminShell
      title="Wallet Balances & Manual Adjustments"
      subtitle="Audit seeker escrow holds and apply guarded ADMIN_ADJUSTMENT credits or debits."
    >
      {customersQuery.isLoading ? (
        <SkeletonCard />
      ) : (
        <Table>
          <TableHead>
            <TableRow>
              <TableHeaderCell>Seeker</TableHeaderCell>
              <TableHeaderCell>Wallet ID</TableHeaderCell>
              <TableHeaderCell>Available Balance</TableHeaderCell>
              <TableHeaderCell>Locked Hold</TableHeaderCell>
              <TableHeaderCell className="text-right">Action</TableHeaderCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {wallets.map((w) => (
              <TableRow key={w.id}>
                <TableCell>
                  <div className="font-semibold text-on-surface">{w.fullName}</div>
                  <div className="text-xs text-on-surface-variant">{w.email}</div>
                </TableCell>
                <TableCell className="font-mono text-xs text-primary">
                  {w.wallet?.id ?? 'wal_uninitialized'}
                </TableCell>
                <TableCell className="font-bold text-primary">
                  {formatInrFromPaise(w.effectiveBalancePaise)}
                </TableCell>
                <TableCell className="text-on-surface-variant">
                  {formatInrFromPaise(w.wallet?.lockedPaise ?? 0)}
                </TableCell>
                <TableCell className="text-right">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setTargetCustomer(w)}
                  >
                    Adjust Balance
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}

      {adjustments.length > 0 ? (
        <section className="space-y-3 pt-2">
          <h2 className="font-display text-headline-md font-bold text-on-surface">
            Manual Wallet Adjustment History (Adapter)
          </h2>
          <Table>
            <TableHead>
              <TableRow>
                <TableHeaderCell>Ref ID</TableHeaderCell>
                <TableHeaderCell>Seeker</TableHeaderCell>
                <TableHeaderCell>Direction</TableHeaderCell>
                <TableHeaderCell>Amount</TableHeaderCell>
                <TableHeaderCell>Audit Reason</TableHeaderCell>
                <TableHeaderCell>Timestamp</TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {adjustments.map((adj) => (
                <TableRow key={adj.id}>
                  <TableCell className="font-mono text-xs text-primary">{adj.id}</TableCell>
                  <TableCell>{adj.userName}</TableCell>
                  <TableCell>
                    <Badge tone={adj.direction === 'CREDIT' ? 'emerald' : 'error'}>
                      {adj.direction}
                    </Badge>
                  </TableCell>
                  <TableCell className="font-semibold">
                    {formatInrFromPaise(adj.amountPaise)}
                  </TableCell>
                  <TableCell className="text-body-sm">{adj.reason}</TableCell>
                  <TableCell className="text-xs text-on-surface-variant">
                    {formatIstDateTime(adj.createdAt)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </section>
      ) : null}

      <Modal
        open={Boolean(targetCustomer)}
        onClose={() => setTargetCustomer(null)}
        title={
          targetCustomer ? `Wallet Adjustment — ${targetCustomer.fullName}` : 'Adjust Wallet'
        }
      >
        <form onSubmit={handleApplyAdjustment} className="space-y-4">
          <Select
            label="Adjustment Direction"
            value={direction}
            onChange={(e) => setDirection(e.target.value as 'CREDIT' | 'DEBIT')}
          >
            <option value="CREDIT">Credit (+ Add Goodwill / Correction)</option>
            <option value="DEBIT">Debit (- Chargeback / Reversal)</option>
          </Select>

          <Input
            label="Amount (INR)"
            type="number"
            min={1}
            value={amountInr}
            onChange={(e) => setAmountInr(e.target.value)}
            required
          />

          <Textarea
            label="Mandatory Governance Reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            rows={3}
            placeholder="Ticket #TKT-4019 audio disruption goodwill credit..."
            required
          />

          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setTargetCustomer(null)}>
              Cancel
            </Button>
            <Button type="submit">Apply Adjustment</Button>
          </div>
        </form>
      </Modal>
    </AdminShell>
  );
}
