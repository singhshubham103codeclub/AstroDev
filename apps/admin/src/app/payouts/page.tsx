'use client';

import { useState } from 'react';
import { useQuery, useQueryClient, useMutation } from '@tanstack/react-query';
import { Badge, Button, Card, Input, Modal, Pagination, Select, useToast } from '@astrodev/ui';
import {
  PayoutStatus,
  type AstrologerPayoutItem,
  type AdminUpdatePayoutStatusRequest,
} from '@astrodev/types';
import { formatInrFromPaise, formatIstDateTime } from '@astrodev/utils';
import { AdminShell } from '@/components/AdminShell';
import { useAdminAuth } from '@/components/AdminProviders';
import { fetchPayouts, decidePayout } from '@/lib/admin-api';

export default function PayoutsPage() {
  const { user, token, isLiveBackend } = useAdminAuth();
  return (
    <AdminShell
      title="Astrologer payouts"
      subtitle="Complete transfers manually through the bank. This console only records verified transfers and rejections."
    >
      {user && token && isLiveBackend ? (
        <PayoutQueue key={user.id} account={user.id} token={token} />
      ) : (
        <p>Sign in as an administrator to manage payouts.</p>
      )}
    </AdminShell>
  );
}

function PayoutQueue({ account, token }: { account: string; token: string }) {
  const [status, setStatus] = useState<PayoutStatus | ''>('');
  const [page, setPage] = useState(1);
  const [decision, setDecision] = useState<{ row: AstrologerPayoutItem; settle: boolean } | null>(
    null,
  );
  const cache = useQueryClient();
  const toast = useToast();
  const key = ['admin-payouts', account];
  const queue = useQuery({
    queryKey: [...key, status, page],
    queryFn: () => fetchPayouts(token, page, status),
    retry: false,
    staleTime: 0,
    refetchOnWindowFocus: true,
  });
  const mutation = useMutation({
    mutationFn: ({ id, input }: { id: string; input: AdminUpdatePayoutStatusRequest }) =>
      decidePayout(token, id, input),
    onSuccess: (saved) => {
      setDecision(null);
      toast.success(
        saved.status === 'SETTLED' ? 'Manual settlement recorded.' : 'Payout rejected.',
      );
      if (status && queue.data?.items.length === 1 && page > 1) setPage(page - 1);
    },
    onSettled: () => cache.invalidateQueries({ queryKey: key }),
  });
  function open(row: AstrologerPayoutItem, settle: boolean) {
    mutation.reset();
    setDecision({ row, settle });
  }
  return (
    <>
      <div className="max-w-xs">
        <Select
          label="Payout status"
          id="payout-status"
          value={status}
          onChange={(e) => {
            setStatus(e.target.value as PayoutStatus | '');
            setPage(1);
          }}
        >
          <option value="">All statuses</option>
          {Object.values(PayoutStatus).map((s) => (
            <option key={s}>{s}</option>
          ))}
        </Select>
      </div>
      {queue.isError ? (
        <Card>
          <p role="alert">{queue.error.message}</p>
          <Button onClick={() => queue.refetch()}>Retry</Button>
        </Card>
      ) : !queue.data ? (
        <p>Loading payouts…</p>
      ) : !queue.data.items.length ? (
        <Card>No matching payout requests.</Card>
      ) : (
        <>
          {queue.data.items.map((row) => (
            <Card key={row.id} className="flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1 break-all">
                <h2 className="font-display text-title">
                  {row.astrologer?.displayName} · {formatInrFromPaise(row.netAmountPaise)}
                </h2>
                <p>{row.bankLabel}</p>
                <p className="text-xs text-on-surface-variant">
                  {row.payoutCode} · {formatIstDateTime(row.createdAt)}
                </p>
                {row.processedAt && (
                  <p>
                    Recorded {formatIstDateTime(row.processedAt)} ·{' '}
                    {row.gatewayReference ?? row.failureReason}
                  </p>
                )}
              </div>
              <Badge
                tone={
                  row.status === 'PROCESSING'
                    ? 'gold'
                    : row.status === 'SETTLED'
                      ? 'emerald'
                      : 'error'
                }
              >
                {row.status}
              </Badge>
              {row.status === 'PROCESSING' && (
                <div className="flex flex-wrap gap-3">
                  <Button
                    variant="outline"
                    disabled={mutation.isPending}
                    onClick={() => open(row, false)}
                  >
                    Reject
                  </Button>
                  <Button disabled={mutation.isPending} onClick={() => open(row, true)}>
                    Record settlement
                  </Button>
                </div>
              )}
            </Card>
          ))}
          <Pagination
            page={page}
            total={queue.data.meta.total}
            totalPages={queue.data.meta.totalPages}
            onPageChange={setPage}
          />
        </>
      )}
      {decision && (
        <Modal
          title={decision.settle ? 'Confirm manual settlement' : 'Confirm rejection'}
          open
          onClose={() => {
            if (!mutation.isPending) setDecision(null);
          }}
        >
          <form
            className="space-y-5"
            onSubmit={(e) => {
              e.preventDefault();
              if (mutation.isPending) return;
              const fields = new FormData(e.currentTarget);
              const value = String(fields.get('detail')).trim();
              if (decision.settle && !fields.has('verified')) return;
              mutation.mutate({
                id: decision.row.id,
                input: decision.settle
                  ? {
                      status: PayoutStatus.SETTLED,
                      gatewayReference: value,
                      transferVerified: true,
                    }
                  : { status: PayoutStatus.REJECTED, failureReason: value },
              });
            }}
          >
            <p>
              {decision.row.payoutCode} · {decision.row.astrologer?.displayName} ·{' '}
              {decision.row.bankLabel} · {formatInrFromPaise(decision.row.netAmountPaise)}
            </p>
            <Input
              id="payout-detail"
              name="detail"
              label={decision.settle ? 'Bank transfer reference' : 'Reason for rejection'}
              minLength={3}
              maxLength={decision.settle ? 120 : 300}
              required
            />
            {decision.settle && (
              <label className="flex gap-3 items-start">
                <input name="verified" type="checkbox" required />I verified the recipient, amount
                and completed external transfer against bank records. This action does not send
                money.
              </label>
            )}
            {mutation.isError && <p role="alert">{mutation.error.message}</p>}
            <div className="flex flex-wrap justify-end gap-2">
              <Button
                type="button"
                disabled={mutation.isPending}
                variant="ghost"
                onClick={() => setDecision(null)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={mutation.isPending}>
                {mutation.isPending
                  ? 'Recording…'
                  : decision.settle
                    ? 'Confirm settlement'
                    : 'Confirm rejection'}
              </Button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}
