'use client';

import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Badge,
  Button,
  EmptyState,
  Input,
  MaterialIcon,
  Modal,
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
  SEED_BOOKINGS,
  writeAdapterJson,
  type AdminBookingItem,
} from '@/lib/admin-api';

const BOOKING_OVERRIDES_KEY = 'astrodev_admin_booking_status_overrides';

function bookingTone(status: string): 'gold' | 'emerald' | 'saffron' | 'error' | 'neutral' {
  if (status === 'COMPLETED' || status === 'LIVE') return 'emerald';
  if (status === 'CONFIRMED') return 'gold';
  if (status === 'RESCHEDULED' || status === 'PENDING_PAYMENT') return 'saffron';
  if (status === 'CANCELLED' || status === 'NO_SHOW') return 'error';
  return 'neutral';
}

export default function AdminBookingsPage() {
  const { token, user, isLiveBackend } = useAdminAuth();
  const toast = useToast();

  const [tab, setTab] = useState('ALL');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [selectedBooking, setSelectedBooking] = useState<(AdminBookingItem & { effectiveStatus: string }) | null>(null);
  const [overrides, setOverrides] = useState<Record<string, string>>(() =>
    readAdapterJson(BOOKING_OVERRIDES_KEY, {}),
  );

  const bookingsQuery = useQuery({
    queryKey: ['admin-bookings', token, isLiveBackend],
    queryFn: async () => {
      if (!isLiveBackend || !token) return SEED_BOOKINGS;
      try {
        return await adminRequest<AdminBookingItem[]>('/admin/bookings', token);
      } catch {
        return SEED_BOOKINGS;
      }
    },
  });

  const rows = useMemo(
    () =>
      (bookingsQuery.data ?? SEED_BOOKINGS).map((b) => ({
        ...b,
        effectiveStatus: overrides[b.id] ?? b.status,
      })),
    [bookingsQuery.data, overrides],
  );

  const filtered = useMemo(() => {
    return rows.filter((b) => {
      if (tab !== 'ALL' && b.effectiveStatus !== tab) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const hay = `${b.bookingCode} ${b.user.fullName} ${b.topic} ${b.format}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [rows, tab, search]);

  const pageSize = 10;
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const paged = filtered.slice((page - 1) * pageSize, page * pageSize);

  function updateStatusOverride(booking: AdminBookingItem, nextStatus: string) {
    const next = { ...overrides, [booking.id]: nextStatus };
    setOverrides(next);
    writeAdapterJson(BOOKING_OVERRIDES_KEY, next);
    appendLocalAuditLog({
      action: 'BOOKING_STATUS_UPDATED',
      entityType: 'BOOKING',
      entityId: booking.id,
      beforeJson: { status: booking.status },
      afterJson: { status: nextStatus },
      actor: { fullName: user?.fullName ?? 'Admin', email: user?.email },
    });
    toast.success(`${booking.bookingCode} updated to ${nextStatus}.`);
    setSelectedBooking(null);
  }

  return (
    <AdminShell
      title="Booking Management"
      subtitle="Monitor upcoming, live, completed, and cancelled consultations across AstroDev."
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs
          value={tab}
          onChange={(v) => {
            setTab(v);
            setPage(1);
          }}
          items={[
            { key: 'ALL', label: 'All', count: rows.length },
            {
              key: 'CONFIRMED',
              label: 'Confirmed',
              count: rows.filter((r) => r.effectiveStatus === 'CONFIRMED').length,
            },
            {
              key: 'LIVE',
              label: 'Live',
              count: rows.filter((r) => r.effectiveStatus === 'LIVE').length,
            },
            {
              key: 'COMPLETED',
              label: 'Completed',
              count: rows.filter((r) => r.effectiveStatus === 'COMPLETED').length,
            },
            {
              key: 'CANCELLED',
              label: 'Cancelled',
              count: rows.filter((r) => r.effectiveStatus === 'CANCELLED').length,
            },
          ]}
        />
        <div className="relative w-full sm:w-72">
          <MaterialIcon
            name="search"
            className="text-[18px] text-outline absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
          />
          <Input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search AST code, seeker..."
            className="pl-10"
          />
        </div>
      </div>

      {bookingsQuery.isLoading ? (
        <SkeletonCard />
      ) : paged.length === 0 ? (
        <EmptyState
          icon="event_busy"
          title="No bookings match filter"
          description="Select All Bookings or clear search text."
        />
      ) : (
        <div className="space-y-4">
          <Table>
            <TableHead>
              <TableRow>
                <TableHeaderCell>Booking Code</TableHeaderCell>
                <TableHeaderCell>Seeker</TableHeaderCell>
                <TableHeaderCell>Format & Topic</TableHeaderCell>
                <TableHeaderCell>Scheduled (IST)</TableHeaderCell>
                <TableHeaderCell>Amount</TableHeaderCell>
                <TableHeaderCell>Status</TableHeaderCell>
                <TableHeaderCell className="text-right">Manage</TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {paged.map((b) => (
                <TableRow key={b.id}>
                  <TableCell className="font-mono text-xs font-semibold text-primary">
                    {b.bookingCode}
                  </TableCell>
                  <TableCell>
                    <div className="font-semibold text-on-surface">{b.user.fullName}</div>
                    <div className="text-xs text-on-surface-variant">{b.user.phone}</div>
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center gap-2">
                      <Badge tone="neutral">{b.format}</Badge>
                      <span className="truncate max-w-[220px]">{b.topic}</span>
                    </div>
                  </TableCell>
                  <TableCell className="text-xs text-on-surface-variant">
                    {formatIstDateTime(b.scheduledStartAt)}
                  </TableCell>
                  <TableCell className="font-semibold">
                    {formatInrFromPaise(b.session?.totalChargedPaise ?? b.estimatedPaise)}
                  </TableCell>
                  <TableCell>
                    <Badge tone={bookingTone(b.effectiveStatus)}>{b.effectiveStatus}</Badge>
                  </TableCell>
                  <TableCell className="text-right">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setSelectedBooking(b)}
                    >
                      Manage
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>

          <Pagination
            page={page}
            totalPages={totalPages}
            total={filtered.length}
            onPageChange={setPage}
          />
        </div>
      )}

      <Modal
        open={Boolean(selectedBooking)}
        onClose={() => setSelectedBooking(null)}
        size="lg"
        title={
          selectedBooking ? `Manage Booking — ${selectedBooking.bookingCode}` : 'Booking Details'
        }
      >
        {selectedBooking ? (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 text-body-sm">
              <div className="p-3 rounded-lg bg-surface-container-low">
                <div className="text-xs text-on-surface-variant">Seeker</div>
                <div className="font-semibold text-on-surface">{selectedBooking.user.fullName}</div>
              </div>
              <div className="p-3 rounded-lg bg-surface-container-low">
                <div className="text-xs text-on-surface-variant">Service</div>
                <div className="font-semibold text-on-surface">{selectedBooking.service.name}</div>
              </div>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-semibold uppercase tracking-wider text-on-surface-variant">
                Admin Status Override (Adapter)
              </div>
              <div className="flex flex-wrap gap-2">
                {['CONFIRMED', 'LIVE', 'COMPLETED', 'CANCELLED'].map((st) => (
                  <Button
                    key={st}
                    type="button"
                    size="sm"
                    variant={selectedBooking.effectiveStatus === st ? 'primary' : 'outline'}
                    onClick={() => updateStatusOverride(selectedBooking, st)}
                  >
                    Set {st}
                  </Button>
                ))}
              </div>
            </div>
          </div>
        ) : null}
      </Modal>
    </AdminShell>
  );
}
