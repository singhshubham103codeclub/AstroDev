'use client';

import React, { useMemo, useRef, useState } from 'react';
import {
  UserRole,
  type AdminCustomerListResponse,
  type AdminCustomerStatusUpdateRequest,
} from '@astrodev/types';
import { updateCustomerStatusSchema } from '@astrodev/validations';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  Drawer,
  EmptyState,
  ErrorState,
  Input,
  MaterialIcon,
  Pagination,
  SkeletonCard,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
  Tabs,
  useToast,
} from '@astrodev/ui';
import { formatInrFromPaise, formatIstDateTime } from '@astrodev/utils';
import { AdminShell } from '@/components/AdminShell';
import { useAdminAuth } from '@/components/AdminProviders';
import {
  fetchCustomers,
  updateCustomerStatus,
  appendLocalAuditLog,
  readAdapterJson,
  SEED_CUSTOMERS,
  writeAdapterJson,
} from '@/lib/admin-api';

const CUST_STATUS_KEY = 'astrodev_admin_customer_status_overrides';

export default function AdminCustomersPage() {
  const { user, previewMode, isLiveBackend } = useAdminAuth();
  if (!previewMode && !isLiveBackend)
    return <AdminShell title="Customer Management">{null}</AdminShell>;
  return <CustomerDirectory key={previewMode ? 'preview' : user?.id} />;
}

type CustomerRow = AdminCustomerListResponse['items'][number] | (typeof SEED_CUSTOMERS)[number];

function CustomerDirectory() {
  const { token, user, previewMode, isLiveBackend } = useAdminAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [statusTab, setStatusTab] = useState('ALL');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [confirmToggle, setConfirmToggle] = useState<CustomerRow | null>(null);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const submitting = useRef(false);
  const [statusOverrides, setStatusOverrides] = useState<Record<string, boolean>>(() =>
    previewMode ? readAdapterJson(CUST_STATUS_KEY, {}) : {},
  );

  const queryKey = ['admin-customers', user?.id, page];
  const customersQuery = useQuery({
    queryKey,
    enabled: isLiveBackend,
    queryFn: () => fetchCustomers(token!, page),
  });
  const rows = useMemo(() => {
    if (!previewMode) return customersQuery.data?.items ?? [];
    return SEED_CUSTOMERS.map((c) => ({ ...c, isActive: statusOverrides[c.id] ?? c.isActive }));
  }, [customersQuery.data, previewMode, statusOverrides]);
  const selectedCustomer = rows.find((row) => row.id === selectedId);

  function closeDialog() {
    setConfirmToggle(null);
    setReason('');
    setError('');
  }

  const mutation = useMutation({
    mutationFn: ({ id, changes }: { id: string; changes: AdminCustomerStatusUpdateRequest }) =>
      updateCustomerStatus(token!, id, changes),
    retry: false,
    onSuccess: async (customer) => {
      await queryClient.cancelQueries({ queryKey });
      queryClient.setQueryData<AdminCustomerListResponse>(
        queryKey,
        (previous) =>
          previous && {
            ...previous,
            items: previous.items.map((row) => (row.id === customer.id ? customer : row)),
          },
      );
      toast.success(
        customer.isActive ? 'Customer account reactivated.' : 'Customer account suspended.',
      );
      closeDialog();
      await queryClient.invalidateQueries({ queryKey: ['admin-customers', user?.id] });
    },
    onError: (err) => {
      const message = err.message || 'Unable to update account status.';
      setError(message);
      toast.error(message);
    },
    onSettled: () => {
      submitting.current = false;
    },
  });

  const filtered = useMemo(() => {
    return rows.filter((c) => {
      if (statusTab === 'ACTIVE' && !c.isActive) return false;
      if (statusTab === 'SUSPENDED' && c.isActive) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const hay = `${c.fullName} ${c.email} ${c.phone} ${c.role.code}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [rows, statusTab, search]);

  function handleConfirmStatusToggle() {
    if (!confirmToggle || submitting.current || mutation.isPending) return;
    const { id, isActive, role } = confirmToggle;
    if (
      id === user?.id ||
      (role.code !== UserRole.CUSTOMER && !(previewMode && role.code === 'USER'))
    )
      return;
    const parsed = updateCustomerStatusSchema.safeParse({
      isActive: !isActive,
      reason: reason.trim() || undefined,
    });
    if (!parsed.success) {
      setError('Enter a reason of 3–300 characters or leave it blank.');
      return;
    }
    setError('');
    if (isLiveBackend && token) {
      submitting.current = true;
      mutation.mutate({ id, changes: parsed.data });
      return;
    }
    if (!previewMode) return;
    const updated = { ...statusOverrides, [id]: !isActive };
    setStatusOverrides(updated);
    writeAdapterJson(CUST_STATUS_KEY, updated);
    appendLocalAuditLog({
      action: isActive ? 'CUSTOMER_SUSPENDED' : 'CUSTOMER_ACTIVATED',
      entityType: 'USER',
      entityId: id,
      beforeJson: { isActive },
      afterJson: parsed.data,
      actor: { fullName: user?.fullName ?? 'Admin', email: user?.email },
    });
    toast.success(isActive ? 'Customer suspended in preview.' : 'Customer activated in preview.');
    closeDialog();
  }

  return (
    <AdminShell
      title="Customer Management"
      subtitle="Search registered seekers, inspect wallet & hold balances, and toggle account status."
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs
          value={statusTab}
          onChange={setStatusTab}
          items={[
            { key: 'ALL', label: 'All Accounts', count: rows.length },
            {
              key: 'ACTIVE',
              label: 'Active',
              count: rows.filter((r) => r.isActive).length,
            },
            {
              key: 'SUSPENDED',
              label: 'Suspended',
              count: rows.filter((r) => !r.isActive).length,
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
            placeholder="Search name, email, phone..."
            className="pl-10"
          />
        </div>
      </div>

      {isLiveBackend && customersQuery.isError ? (
        <ErrorState title="Unable to load customers" onRetry={() => customersQuery.refetch()} />
      ) : customersQuery.isLoading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <SkeletonCard />
          <SkeletonCard />
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon="person_search"
          title="No matching customers found"
          description="Try clearing your search filter."
        />
      ) : (
        <div className="space-y-4">
          <Table>
            <TableHead>
              <TableRow>
                <TableHeaderCell>Customer</TableHeaderCell>
                <TableHeaderCell>Role</TableHeaderCell>
                <TableHeaderCell>Wallet Balance</TableHeaderCell>
                <TableHeaderCell>Locked Hold</TableHeaderCell>
                <TableHeaderCell>Status</TableHeaderCell>
                <TableHeaderCell>Joined (IST)</TableHeaderCell>
                <TableHeaderCell className="text-right">Actions</TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {filtered.map((cust) => (
                <TableRow key={cust.id}>
                  <TableCell>
                    <div className="font-semibold text-on-surface">{cust.fullName}</div>
                    <div className="text-xs text-on-surface-variant">
                      {cust.email} • {cust.phone}
                    </div>
                  </TableCell>
                  <TableCell>
                    <Badge tone={cust.role.code === 'ADMIN' ? 'saffron' : 'neutral'}>
                      {cust.role.code}
                    </Badge>
                  </TableCell>
                  <TableCell className="font-semibold text-primary">
                    {formatInrFromPaise(cust.wallet?.balancePaise ?? 0)}
                  </TableCell>
                  <TableCell className="text-on-surface-variant">
                    {formatInrFromPaise(cust.wallet?.lockedPaise ?? 0)}
                  </TableCell>
                  <TableCell>
                    <Badge tone={cust.isActive ? 'emerald' : 'error'}>
                      {cust.isActive ? 'ACTIVE' : 'SUSPENDED'}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-xs text-on-surface-variant">
                    {formatIstDateTime(cust.createdAt)}
                  </TableCell>
                  <TableCell className="text-right space-x-2 whitespace-nowrap">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setSelectedId(cust.id)}
                    >
                      Inspect
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant={cust.isActive ? 'ghost' : 'secondary'}
                      disabled={
                        mutation.isPending ||
                        cust.id === user?.id ||
                        (cust.role.code !== UserRole.CUSTOMER &&
                          !(previewMode && cust.role.code === 'USER'))
                      }
                      onClick={() => setConfirmToggle(cust)}
                    >
                      {cust.isActive ? 'Suspend' : 'Activate'}
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>

          <Pagination
            page={customersQuery.data?.meta.page ?? page}
            totalPages={customersQuery.data?.meta.totalPages ?? 1}
            total={previewMode ? rows.length : customersQuery.data?.meta.total}
            onPageChange={setPage}
          />
        </div>
      )}

      <Drawer
        open={Boolean(selectedCustomer)}
        onClose={() => setSelectedId(null)}
        title={selectedCustomer ? selectedCustomer.fullName : 'Customer Details'}
      >
        {selectedCustomer ? (
          <div className="space-y-4">
            <Card className="space-y-2">
              <Badge tone={selectedCustomer.isActive ? 'emerald' : 'error'}>
                {selectedCustomer.isActive ? 'ACTIVE' : 'SUSPENDED'}
              </Badge>
              <div className="text-xs text-on-surface-variant">Customer ID</div>
              <div className="font-mono text-xs text-primary">{selectedCustomer.id}</div>
              <div className="text-xs text-on-surface-variant pt-1">Contact</div>
              <div className="text-body-sm text-on-surface">{selectedCustomer.email}</div>
              <div className="text-body-sm text-on-surface">{selectedCustomer.phone}</div>
            </Card>
            <Card className="space-y-2">
              <div className="flex justify-between text-body-sm">
                <span className="text-on-surface-variant">Available Wallet</span>
                <span className="font-bold text-primary">
                  {formatInrFromPaise(selectedCustomer.wallet?.balancePaise ?? 0)}
                </span>
              </div>
              <div className="flex justify-between text-body-sm">
                <span className="text-on-surface-variant">Active Escrow Hold</span>
                <span className="font-semibold text-on-surface">
                  {formatInrFromPaise(selectedCustomer.wallet?.lockedPaise ?? 0)}
                </span>
              </div>
            </Card>
          </div>
        ) : null}
      </Drawer>

      <ConfirmDialog
        open={Boolean(confirmToggle)}
        onClose={() => {
          if (!submitting.current) closeDialog();
        }}
        onConfirm={handleConfirmStatusToggle}
        isLoading={mutation.isPending}
        title={confirmToggle?.isActive ? 'Suspend Customer Account?' : 'Activate Customer Account?'}
        description={
          previewMode
            ? `Change access for ${confirmToggle?.fullName} in this preview only.`
            : confirmToggle?.isActive
              ? `Suspend ${confirmToggle.fullName} and sign them out on all devices?`
              : `Restore access for ${confirmToggle?.fullName}? They will need to sign in again.`
        }
        danger={Boolean(confirmToggle?.isActive)}
      >
        <Input
          name="status-reason"
          label="Reason (optional)"
          maxLength={300}
          value={reason}
          disabled={mutation.isPending}
          onChange={(e) => {
            setReason(e.target.value);
            setError('');
          }}
        />
        {error && (
          <p role="alert" className="text-body-sm text-error">
            {error}
          </p>
        )}
      </ConfirmDialog>
    </AdminShell>
  );
}
