'use client';

import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  Drawer,
  EmptyState,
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
  adminRequest,
  appendLocalAuditLog,
  readAdapterJson,
  SEED_CUSTOMERS,
  writeAdapterJson,
  type AdminCustomerItem,
} from '@/lib/admin-api';

const CUST_STATUS_KEY = 'astrodev_admin_customer_status_overrides';

export default function AdminCustomersPage() {
  const { token, user, isLiveBackend } = useAdminAuth();
  const toast = useToast();

  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [statusTab, setStatusTab] = useState('ALL');
  const [selectedCustomer, setSelectedCustomer] = useState<AdminCustomerItem | null>(null);
  const [confirmToggle, setConfirmToggle] = useState<AdminCustomerItem | null>(null);
  const [statusOverrides, setStatusOverrides] = useState<Record<string, boolean>>(() =>
    readAdapterJson(CUST_STATUS_KEY, {}),
  );

  const customersQuery = useQuery({
    queryKey: ['admin-customers', page, token, isLiveBackend],
    queryFn: async () => {
      if (!isLiveBackend || !token) {
        return {
          items: SEED_CUSTOMERS,
          meta: { page: 1, limit: 20, total: SEED_CUSTOMERS.length, totalPages: 1 },
        };
      }
      try {
        return await adminRequest<{
          items: AdminCustomerItem[];
          meta: { page: number; limit: number; total: number; totalPages: number };
        }>(`/admin/customers?page=${page}&limit=20`, token);
      } catch {
        return {
          items: SEED_CUSTOMERS,
          meta: { page: 1, limit: 20, total: SEED_CUSTOMERS.length, totalPages: 1 },
        };
      }
    },
  });

  const rows = useMemo(() => {
    const raw = customersQuery.data?.items ?? SEED_CUSTOMERS;
    return raw.map((c) => ({
      ...c,
      effectiveActive: statusOverrides[c.id] ?? c.isActive,
    }));
  }, [customersQuery.data, statusOverrides]);

  const filtered = useMemo(() => {
    return rows.filter((c) => {
      if (statusTab === 'ACTIVE' && !c.effectiveActive) return false;
      if (statusTab === 'SUSPENDED' && c.effectiveActive) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const hay = `${c.fullName} ${c.email} ${c.phone} ${c.role.code}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [rows, statusTab, search]);

  function handleConfirmStatusToggle() {
    if (!confirmToggle) return;
    const current = statusOverrides[confirmToggle.id] ?? confirmToggle.isActive;
    const nextState = !current;
    const updated = { ...statusOverrides, [confirmToggle.id]: nextState };
    setStatusOverrides(updated);
    writeAdapterJson(CUST_STATUS_KEY, updated);
    appendLocalAuditLog({
      action: nextState ? 'CUSTOMER_ACTIVATED' : 'CUSTOMER_SUSPENDED',
      entityType: 'USER',
      entityId: confirmToggle.id,
      beforeJson: { isActive: current },
      afterJson: { isActive: nextState },
      actor: { fullName: user?.fullName ?? 'Admin', email: user?.email },
    });
    toast.success(
      `${confirmToggle.fullName} marked ${nextState ? 'Active' : 'Suspended'} (status adapter).`,
    );
    setConfirmToggle(null);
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
              count: rows.filter((r) => r.effectiveActive).length,
            },
            {
              key: 'SUSPENDED',
              label: 'Suspended',
              count: rows.filter((r) => !r.effectiveActive).length,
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

      {customersQuery.isLoading ? (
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
                    <Badge tone={cust.effectiveActive ? 'emerald' : 'error'}>
                      {cust.effectiveActive ? 'ACTIVE' : 'SUSPENDED'}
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
                      onClick={() => setSelectedCustomer(cust)}
                    >
                      Inspect
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant={cust.effectiveActive ? 'ghost' : 'secondary'}
                      onClick={() => setConfirmToggle(cust)}
                    >
                      {cust.effectiveActive ? 'Suspend' : 'Activate'}
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>

          <Pagination
            page={customersQuery.data?.meta.page ?? page}
            totalPages={customersQuery.data?.meta.totalPages ?? 1}
            total={customersQuery.data?.meta.total}
            onPageChange={setPage}
          />
        </div>
      )}

      <Drawer
        open={Boolean(selectedCustomer)}
        onClose={() => setSelectedCustomer(null)}
        title={selectedCustomer ? selectedCustomer.fullName : 'Customer Details'}
      >
        {selectedCustomer ? (
          <div className="space-y-4">
            <Card className="space-y-2">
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
        onClose={() => setConfirmToggle(null)}
        onConfirm={handleConfirmStatusToggle}
        title={
          confirmToggle && (statusOverrides[confirmToggle.id] ?? confirmToggle.isActive)
            ? 'Suspend Customer Account?'
            : 'Activate Customer Account?'
        }
        description={
          confirmToggle
            ? `Update account access status for ${confirmToggle.fullName}. Note: backend PATCH /admin/customers/:id/status adapter stores this override locally.`
            : ''
        }
        danger={Boolean(
          confirmToggle && (statusOverrides[confirmToggle.id] ?? confirmToggle.isActive),
        )}
      />
    </AdminShell>
  );
}
