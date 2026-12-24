'use client';

import React, { useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Badge,
  Button,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  Input,
  MaterialIcon,
  Modal,
  Pagination,
  Select,
  SkeletonCard,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
  Tabs,
  Textarea,
  useToast,
} from '@astrodev/ui';
import {
  BookingStatus,
  ConsultationFormat,
  type AdminBookingStatusUpdateRequest,
} from '@astrodev/types';
import { formatInrFromPaise, formatIstDateTime } from '@astrodev/utils';
import { adminBookingStatusSchema } from '@astrodev/validations';
import { AdminShell } from '@/components/AdminShell';
import { useAdminAuth } from '@/components/AdminProviders';
import {
  appendLocalAuditLog,
  fetchAdminBookings,
  readAdapterJson,
  SEED_BOOKINGS,
  updateAdminBookingStatus,
  writeAdapterJson,
  type AdminBookingItem,
} from '@/lib/admin-api';

const BOOKING_OVERRIDES_KEY = 'astrodev_admin_booking_status_overrides';
const PAGE_SIZE = 15;

type TargetStatus = AdminBookingStatusUpdateRequest['status'];

interface TransitionAction {
  status: TargetStatus;
  label: string;
  danger: boolean;
  consequence: (booking: AdminBookingItem) => string;
}

const TERMINAL_STATUSES = new Set<string>([
  BookingStatus.COMPLETED,
  BookingStatus.CANCELLED,
  BookingStatus.NO_SHOW,
]);

const CLOSED_SESSION_STATUSES = new Set<string>(['COMPLETED', 'CANCELLED']);

function normalizePreviewStatus(status: string): string {
  return status === 'LIVE' ? BookingStatus.IN_PROGRESS : status;
}

function statusLabel(status: string): string {
  if (status === BookingStatus.IN_PROGRESS || status === 'LIVE') return 'Live';
  if (status === BookingStatus.PENDING_PAYMENT) return 'Pending Payment';
  if (status === BookingStatus.NO_SHOW) return 'No Show';
  return status
    .toLowerCase()
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

function bookingTone(status: string): 'gold' | 'emerald' | 'saffron' | 'error' | 'neutral' {
  if (status === BookingStatus.COMPLETED || status === BookingStatus.IN_PROGRESS || status === 'LIVE') {
    return 'emerald';
  }
  if (status === BookingStatus.CONFIRMED) return 'gold';
  if (status === BookingStatus.RESCHEDULED || status === BookingStatus.PENDING_PAYMENT) {
    return 'saffron';
  }
  if (status === BookingStatus.CANCELLED || status === BookingStatus.NO_SHOW) return 'error';
  return 'neutral';
}

function getAllowedTransitions(booking: AdminBookingItem): TransitionAction[] {
  const status = booking.status;
  if (TERMINAL_STATUSES.has(status)) return [];

  const session = booking.session;
  const sessionStarted = Boolean(session?.startedAt);
  const sessionClosed = Boolean(session && CLOSED_SESSION_STATUSES.has(session.status));
  const sessionActiveOrPaused =
    session?.status === 'ACTIVE' || session?.status === 'PAUSED';
  const isExpired = booking.scheduledEndAt
    ? new Date(booking.scheduledEndAt).getTime() <= Date.now()
    : true;

  const actions: TransitionAction[] = [];

  if (status === BookingStatus.PENDING_PAYMENT) {
    if (!sessionClosed) {
      actions.push({
        status: BookingStatus.CONFIRMED,
        label: 'Confirm Booking',
        danger: false,
        consequence: (b) =>
          b.isFreeTrial
            ? 'Free trial booking will be confirmed without a wallet hold.'
            : `Requires an active wallet hold matching ${formatInrFromPaise(b.holdPaise ?? b.estimatedPaise)} for this customer and booking.`,
      });
    }
    actions.push({
      status: BookingStatus.CANCELLED,
      label: 'Cancel Booking',
      danger: true,
      consequence: (b) =>
        (b.holdPaise ?? 0) > 0 && !b.isFreeTrial
          ? `Releases reserved slot and wallet hold of ${formatInrFromPaise(b.holdPaise ?? 0)}.`
          : 'Releases any reserved slot and closes the consultation session.',
    });
    return actions;
  }

  if (status === BookingStatus.CONFIRMED || status === BookingStatus.RESCHEDULED) {
    if (!sessionClosed && session) {
      actions.push({
        status: BookingStatus.IN_PROGRESS,
        label: 'Set Live',
        danger: false,
        consequence: () =>
          'Starts the consultation session timer (IN_PROGRESS) and enables live session billing.',
      });
    }
    if (sessionStarted && !sessionClosed) {
      actions.push({
        status: BookingStatus.COMPLETED,
        label: 'Complete & Settle',
        danger: false,
        consequence: (b) =>
          `Ends the session, settles wallet charges from the hold (${formatInrFromPaise(b.holdPaise ?? 0)}), and records astrologer earnings exactly once.`,
      });
    }
    if (!sessionStarted && !sessionActiveOrPaused && !sessionClosed && isExpired) {
      actions.push({
        status: BookingStatus.NO_SHOW,
        label: 'Mark No-Show',
        danger: true,
        consequence: (b) =>
          (b.holdPaise ?? 0) > 0 && !b.isFreeTrial
            ? `Closes the unstarted session, releases the reserved slot, and releases the wallet hold of ${formatInrFromPaise(b.holdPaise ?? 0)}.`
            : 'Closes the unstarted session and releases the reserved slot.',
      });
    }
    if (!sessionStarted && !sessionActiveOrPaused) {
      actions.push({
        status: BookingStatus.CANCELLED,
        label: 'Cancel Booking',
        danger: true,
        consequence: (b) =>
          (b.holdPaise ?? 0) > 0 && !b.isFreeTrial
            ? `Cancels the unstarted booking, releases the reserved slot, and releases the wallet hold of ${formatInrFromPaise(b.holdPaise ?? 0)}.`
            : 'Cancels the unstarted booking and releases the reserved slot.',
      });
    }
    return actions;
  }

  if (status === BookingStatus.IN_PROGRESS) {
    if (sessionStarted && !sessionClosed) {
      actions.push({
        status: BookingStatus.COMPLETED,
        label: 'Complete & Settle',
        danger: false,
        consequence: (b) =>
          `Ends the live session, calculates final billable duration, settles the wallet hold (${formatInrFromPaise(b.holdPaise ?? 0)}), and records astrologer earnings exactly once.`,
      });
    }
    return actions;
  }

  return actions;
}

export default function AdminBookingsPage() {
  const { user, previewMode, isLiveBackend } = useAdminAuth();

  if (!previewMode && !isLiveBackend) {
    return (
      <AdminShell
        title="Booking Management"
        subtitle="Monitor upcoming, live, completed, and cancelled consultations across AstroDev."
      >
        {null}
      </AdminShell>
    );
  }

  if (previewMode) {
    return <BookingsWorkspace key="preview" mode="preview" userId={user?.id} />;
  }

  return <BookingsWorkspace key={user?.id ?? 'live'} mode="live" userId={user?.id} />;
}

function BookingsWorkspace({ mode, userId }: { mode: 'live' | 'preview'; userId?: string }) {
  const { token, user } = useAdminAuth();
  const toast = useToast();
  const queryClient = useQueryClient();

  const [tab, setTab] = useState('ALL');
  const [formatFilter, setFormatFilter] = useState('');
  const [search, setSearch] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [page, setPage] = useState(1);

  const [selectedBooking, setSelectedBooking] = useState<AdminBookingItem | null>(null);
  const [pendingAction, setPendingAction] = useState<{
    booking: AdminBookingItem;
    action: TransitionAction;
  } | null>(null);
  const [reason, setReason] = useState('');
  const [confirmError, setConfirmError] = useState('');
  const [previewOverrides, setPreviewOverrides] = useState<Record<string, string>>(() =>
    mode === 'preview' ? readAdapterJson<Record<string, string>>(BOOKING_OVERRIDES_KEY, {}) : {},
  );
  const submitting = useRef(false);

  const dateRangeInvalid = Boolean(fromDate && toDate && fromDate > toDate);
  const trimmedSearch = search.trim();

  const bookingsQuery = useQuery({
    queryKey: [
      'admin-bookings',
      mode,
      userId,
      page,
      tab,
      formatFilter,
      trimmedSearch,
      fromDate,
      toDate,
    ],
    enabled: mode === 'live' && Boolean(token) && !dateRangeInvalid,
    queryFn: () =>
      fetchAdminBookings(token!, {
        page,
        limit: PAGE_SIZE,
        ...(tab !== 'ALL' ? { status: tab as BookingStatus } : {}),
        ...(formatFilter ? { format: formatFilter as ConsultationFormat } : {}),
        ...(trimmedSearch ? { search: trimmedSearch } : {}),
        ...(fromDate ? { from: fromDate } : {}),
        ...(toDate ? { to: toDate } : {}),
      }),
  });

  const previewRows = useMemo(() => {
    if (mode !== 'preview') return [];
    const normalized = SEED_BOOKINGS.map((b) => {
      const overridden = previewOverrides[b.id];
      const status = normalizePreviewStatus(overridden ?? b.status);
      return {
        ...b,
        status,
        session: b.session
          ? {
              ...b.session,
              startedAt:
                b.session.startedAt ??
                (b.session.status === 'ACTIVE' || b.session.status === 'COMPLETED'
                  ? new Date(Date.now() - 8 * 60_000).toISOString()
                  : null),
            }
          : null,
      };
    });
    return normalized.filter((b) => {
      if (tab !== 'ALL' && b.status !== tab) return false;
      if (formatFilter && b.format !== formatFilter) return false;
      if (trimmedSearch) {
        const q = trimmedSearch.toLowerCase();
        const hay = `${b.bookingCode} ${b.user.fullName} ${b.user.phone} ${b.topic}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (fromDate) {
        const start = new Date(`${fromDate}T00:00:00.000+05:30`).getTime();
        if (new Date(b.scheduledStartAt).getTime() < start) return false;
      }
      if (toDate) {
        const end = new Date(`${toDate}T23:59:59.999+05:30`).getTime();
        if (new Date(b.scheduledStartAt).getTime() > end) return false;
      }
      return true;
    });
  }, [mode, previewOverrides, tab, formatFilter, trimmedSearch, fromDate, toDate]);

  const rows = useMemo(
    () => (mode === 'live' ? (bookingsQuery.data?.items ?? []) : previewRows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)),
    [mode, bookingsQuery.data, previewRows, page],
  );

  const meta =
    mode === 'live'
      ? bookingsQuery.data?.meta ?? { page, limit: PAGE_SIZE, total: 0, totalPages: 1 }
      : {
          page,
          limit: PAGE_SIZE,
          total: previewRows.length,
          totalPages: Math.max(1, Math.ceil(previewRows.length / PAGE_SIZE)),
        };

  const statusMutation = useMutation({
    mutationFn: ({
      bookingId,
      payload,
    }: {
      bookingId: string;
      payload: AdminBookingStatusUpdateRequest;
    }) => updateAdminBookingStatus(token!, bookingId, payload),
    onSuccess: (updated) => {
      submitting.current = false;
      toast.success(`${updated.bookingCode} updated to ${statusLabel(updated.status)}.`);
      setPendingAction(null);
      setSelectedBooking(null);
      setReason('');
      setConfirmError('');
      void queryClient.invalidateQueries({ queryKey: ['admin-bookings'] });
      void queryClient.invalidateQueries({ queryKey: ['admin-consultations-monitor'] });
      void queryClient.invalidateQueries({ queryKey: ['admin-reports-bookings'] });
    },
    onError: (err) => {
      submitting.current = false;
      const message =
        err instanceof Error ? err.message : 'Unable to update booking status. Please try again.';
      setConfirmError(message);
      toast.error(message);
    },
  });

  function openConfirm(booking: AdminBookingItem, action: TransitionAction) {
    setConfirmError('');
    setReason('');
    setPendingAction({ booking, action });
  }

  function handleConfirmSubmit() {
    if (!pendingAction || submitting.current || statusMutation.isPending) return;
    const parsed = adminBookingStatusSchema.safeParse({
      status: pendingAction.action.status,
      reason,
    });
    if (!parsed.success) {
      setConfirmError(parsed.error.issues[0]?.message ?? 'Enter a valid reason (3–300 characters).');
      return;
    }

    const { booking } = pendingAction;
    if (mode === 'preview') {
      const next = { ...previewOverrides, [booking.id]: parsed.data.status };
      setPreviewOverrides(next);
      writeAdapterJson(BOOKING_OVERRIDES_KEY, next);
      appendLocalAuditLog({
        action: 'BOOKING_STATUS_UPDATED',
        entityType: 'BOOKING',
        entityId: booking.id,
        beforeJson: { status: booking.status },
        afterJson: { status: parsed.data.status, reason: parsed.data.reason },
        actor: { fullName: user?.fullName ?? 'Admin', email: user?.email },
      });
      toast.success(`${booking.bookingCode} updated to ${statusLabel(parsed.data.status)} (preview).`);
      setPendingAction(null);
      setSelectedBooking(null);
      setReason('');
      setConfirmError('');
      return;
    }

    submitting.current = true;
    setConfirmError('');
    statusMutation.mutate({
      bookingId: booking.id,
      payload: parsed.data,
    });
  }

  const allowedActions = selectedBooking ? getAllowedTransitions(selectedBooking) : [];

  return (
    <AdminShell
      title="Booking Management"
      subtitle="Monitor upcoming, live, completed, and cancelled consultations across AstroDev."
      actions={mode === 'preview' ? <Badge tone="saffron">Preview Mode</Badge> : undefined}
    >
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Tabs
            value={tab}
            onChange={(v) => {
              setTab(v);
              setPage(1);
            }}
            items={[
              { key: 'ALL', label: 'All' },
              { key: BookingStatus.CONFIRMED, label: 'Confirmed' },
              { key: BookingStatus.IN_PROGRESS, label: 'Live' },
              { key: BookingStatus.RESCHEDULED, label: 'Rescheduled' },
              { key: BookingStatus.COMPLETED, label: 'Completed' },
              { key: BookingStatus.CANCELLED, label: 'Cancelled' },
              { key: BookingStatus.NO_SHOW, label: 'No Show' },
            ]}
          />
          <div className="relative w-full sm:w-72">
            <MaterialIcon
              name="search"
              className="text-[18px] text-outline absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            />
            <Input
              aria-label="Search bookings"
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

        <div className="flex flex-wrap items-end gap-3">
          <div className="w-full sm:w-44">
            <label htmlFor="booking-format-filter" className="block text-xs text-on-surface-variant mb-1">
              Format
            </label>
            <Select
              id="booking-format-filter"
              aria-label="Filter by format"
              value={formatFilter}
              onChange={(e) => {
                setFormatFilter(e.target.value);
                setPage(1);
              }}
              className="h-10 text-sm"
            >
              <option value="">All Formats</option>
              <option value={ConsultationFormat.CHAT}>CHAT</option>
              <option value={ConsultationFormat.AUDIO}>AUDIO</option>
              <option value={ConsultationFormat.VIDEO}>VIDEO</option>
            </Select>
          </div>
          <div className="w-full sm:w-44">
            <label htmlFor="booking-from-date" className="block text-xs text-on-surface-variant mb-1">
              From (IST)
            </label>
            <Input
              id="booking-from-date"
              type="date"
              value={fromDate}
              onChange={(e) => {
                setFromDate(e.target.value);
                setPage(1);
              }}
              className="h-10"
            />
          </div>
          <div className="w-full sm:w-44">
            <label htmlFor="booking-to-date" className="block text-xs text-on-surface-variant mb-1">
              To (IST)
            </label>
            <Input
              id="booking-to-date"
              type="date"
              value={toDate}
              onChange={(e) => {
                setToDate(e.target.value);
                setPage(1);
              }}
              className="h-10"
            />
          </div>
          {fromDate || toDate || formatFilter || search ? (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => {
                setFromDate('');
                setToDate('');
                setFormatFilter('');
                setSearch('');
                setPage(1);
              }}
            >
              Clear Filters
            </Button>
          ) : null}
        </div>

        {dateRangeInvalid ? (
          <p role="alert" className="text-body-sm text-error">
            Start date must be on or before end date.
          </p>
        ) : null}
      </div>

      {mode === 'live' && bookingsQuery.isError ? (
        <ErrorState
          title="Unable to load bookings"
          description={
            bookingsQuery.error instanceof Error
              ? bookingsQuery.error.message
              : 'Please verify your connection and try again.'
          }
          onRetry={() => bookingsQuery.refetch()}
        />
      ) : mode === 'live' && bookingsQuery.isLoading ? (
        <div className="space-y-4">
          <SkeletonCard />
          <SkeletonCard />
        </div>
      ) : rows.length === 0 ? (
        <EmptyState
          icon="event_busy"
          title="No bookings match filter"
          description="Select All Bookings or clear search and date filters."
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
              {rows.map((b) => (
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
                    <Badge tone={bookingTone(b.status)}>{statusLabel(b.status)}</Badge>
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
            page={meta.page}
            totalPages={meta.totalPages}
            total={meta.total}
            onPageChange={setPage}
          />
        </div>
      )}

      <Modal
        open={Boolean(selectedBooking)}
        onClose={() => {
          if (!statusMutation.isPending) setSelectedBooking(null);
        }}
        size="lg"
        title={
          selectedBooking ? `Manage Booking — ${selectedBooking.bookingCode}` : 'Booking Details'
        }
      >
        {selectedBooking ? (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-body-sm">
              <div className="p-3 rounded-lg bg-surface-container-low">
                <div className="text-xs text-on-surface-variant">Seeker</div>
                <div className="font-semibold text-on-surface">{selectedBooking.user.fullName}</div>
                <div className="text-xs text-on-surface-variant">{selectedBooking.user.phone}</div>
              </div>
              <div className="p-3 rounded-lg bg-surface-container-low">
                <div className="text-xs text-on-surface-variant">Service & Astrologer</div>
                <div className="font-semibold text-on-surface">{selectedBooking.service.name}</div>
                <div className="text-xs text-on-surface-variant">
                  {selectedBooking.astrologer.displayName}
                </div>
              </div>
              <div className="p-3 rounded-lg bg-surface-container-low">
                <div className="text-xs text-on-surface-variant">Current Status</div>
                <div className="mt-1 flex items-center gap-2">
                  <Badge tone={bookingTone(selectedBooking.status)}>
                    {statusLabel(selectedBooking.status)}
                  </Badge>
                  {selectedBooking.isFreeTrial ? <Badge tone="gold">Free Trial</Badge> : null}
                </div>
              </div>
              <div className="p-3 rounded-lg bg-surface-container-low">
                <div className="text-xs text-on-surface-variant">Estimated / Hold / Charged</div>
                <div className="font-semibold text-on-surface">
                  {formatInrFromPaise(selectedBooking.estimatedPaise)}
                  {typeof selectedBooking.holdPaise === 'number' && selectedBooking.holdPaise > 0
                    ? ` · Hold ${formatInrFromPaise(selectedBooking.holdPaise)}`
                    : ''}
                  {selectedBooking.session?.totalChargedPaise
                    ? ` · Charged ${formatInrFromPaise(selectedBooking.session.totalChargedPaise)}`
                    : ''}
                </div>
              </div>
            </div>

            {selectedBooking.session ? (
              <div className="p-3 rounded-lg bg-surface-container-low text-body-sm">
                <div className="text-xs text-on-surface-variant">Consultation Session</div>
                <div className="mt-1 flex flex-wrap items-center gap-2">
                  <Badge tone="neutral">{selectedBooking.session.status}</Badge>
                  {selectedBooking.session.billedSeconds ? (
                    <span className="text-xs text-on-surface-variant">
                      {Math.floor(selectedBooking.session.billedSeconds / 60)}m{' '}
                      {selectedBooking.session.billedSeconds % 60}s billed
                    </span>
                  ) : null}
                  {selectedBooking.session.endReason ? (
                    <span className="text-xs text-on-surface-variant">
                      Reason: {selectedBooking.session.endReason}
                    </span>
                  ) : null}
                </div>
              </div>
            ) : null}

            {selectedBooking.cancellationNote ? (
              <div className="p-3 rounded-lg bg-surface-container-low text-body-sm">
                <div className="text-xs text-on-surface-variant">Cancellation Note</div>
                <div className="text-on-surface">{selectedBooking.cancellationNote}</div>
              </div>
            ) : null}

            <div className="space-y-2">
              <div className="text-xs font-semibold uppercase tracking-wider text-on-surface-variant">
                Lifecycle Actions
              </div>
              {allowedActions.length === 0 ? (
                <p className="text-body-sm text-on-surface-variant">
                  Terminal bookings ({statusLabel(selectedBooking.status)}) cannot be reopened or
                  transitioned further.
                </p>
              ) : (
                <div className="space-y-2">
                  <div className="flex flex-wrap gap-2">
                    {allowedActions.map((action) => (
                      <Button
                        key={action.status}
                        type="button"
                        size="sm"
                        variant={action.danger ? 'outline' : 'primary'}
                        onClick={() => openConfirm(selectedBooking, action)}
                      >
                        {action.label}
                      </Button>
                    ))}
                  </div>
                  {selectedBooking.status === BookingStatus.IN_PROGRESS ? (
                    <p className="text-xs text-on-surface-variant">
                      In-progress consultations cannot be cancelled. Complete and settle the session
                      to preserve incurred charges.
                    </p>
                  ) : null}
                </div>
              )}
            </div>
          </div>
        ) : null}
      </Modal>

      <ConfirmDialog
        open={Boolean(pendingAction)}
        onClose={() => {
          if (!submitting.current && !statusMutation.isPending) {
            setPendingAction(null);
            setConfirmError('');
          }
        }}
        onConfirm={handleConfirmSubmit}
        isLoading={statusMutation.isPending}
        danger={pendingAction?.action.danger}
        confirmLabel={pendingAction?.action.label ?? 'Confirm'}
        title={
          pendingAction
            ? `${pendingAction.action.label} — ${pendingAction.booking.bookingCode}?`
            : 'Confirm Booking Update'
        }
        description={
          pendingAction ? pendingAction.action.consequence(pendingAction.booking) : ''
        }
      >
        {pendingAction ? (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2 rounded-lg bg-surface-container-low border border-outline-variant/50 p-3 text-body-sm">
              <span className="text-on-surface-variant">Status Change</span>
              <span className="font-semibold text-on-surface">
                {statusLabel(pendingAction.booking.status)} →{' '}
                {statusLabel(pendingAction.action.status)}
              </span>
            </div>
            <div>
              <label
                htmlFor="booking-status-reason"
                className="block text-xs font-medium text-on-surface-variant mb-1"
              >
                Audit Reason (required, 3–300 characters)
              </label>
              <Textarea
                id="booking-status-reason"
                rows={3}
                maxLength={300}
                value={reason}
                onChange={(e) => {
                  setReason(e.target.value);
                  if (confirmError) setConfirmError('');
                }}
                placeholder="Explain why this booking status is being changed..."
                required
              />
            </div>
            {confirmError ? (
              <p role="alert" className="text-body-sm text-error">
                {confirmError}
              </p>
            ) : null}
          </div>
        ) : null}
      </ConfirmDialog>
    </AdminShell>
  );
}
