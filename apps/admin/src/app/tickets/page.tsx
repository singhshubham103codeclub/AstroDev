'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  TicketStatus,
  type AdminSupportTicketItem,
} from '@astrodev/types';
import {
  Badge,
  Button,
  Card,
  Drawer,
  EmptyState,
  Input,
  Pagination,
  Select,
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
import { formatIstDateTime } from '@astrodev/utils';
import { AdminShell } from '@/components/AdminShell';
import { useAdminAuth } from '@/components/AdminProviders';
import {
  fetchAdminTickets,
  SEED_TICKETS,
  updateAdminTicket,
} from '@/lib/admin-api';

function ticketTone(status: TicketStatus | string): 'saffron' | 'gold' | 'emerald' {
  if (status === TicketStatus.OPEN) return 'saffron';
  if (status === TicketStatus.IN_PROGRESS) return 'gold';
  return 'emerald';
}

function allowedNextStatuses(current: TicketStatus): TicketStatus[] {
  if (current === TicketStatus.OPEN) {
    return [TicketStatus.OPEN, TicketStatus.IN_PROGRESS, TicketStatus.RESOLVED];
  }
  if (current === TicketStatus.IN_PROGRESS) {
    return [TicketStatus.IN_PROGRESS, TicketStatus.RESOLVED];
  }
  return [TicketStatus.RESOLVED];
}

function mapSeedTicketToItem(t: (typeof SEED_TICKETS)[number]): AdminSupportTicketItem {
  return {
    id: t.id,
    ticketCode: t.id,
    userId: null,
    fullName: t.fullName,
    mobile: t.mobile,
    category: t.category,
    bookingRef: t.bookingRef ?? null,
    bookingId: null,
    message: t.message,
    status: t.status as TicketStatus,
    adminReply: t.adminReply ?? null,
    resolvedBy: null,
    resolvedAt: null,
    createdAt: t.createdAt,
    updatedAt: t.createdAt,
    user: null,
  };
}

export default function AdminTicketsPage() {
  const { token, previewMode } = useAdminAuth();
  const toast = useToast();
  const queryClient = useQueryClient();

  const [statusTab, setStatusTab] = useState<'ALL' | TicketStatus>('ALL');
  const [searchInput, setSearchInput] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [page, setPage] = useState(1);

  const [activeTicket, setActiveTicket] = useState<AdminSupportTicketItem | null>(null);
  const [replyText, setReplyText] = useState('');
  const [nextStatus, setNextStatus] = useState<TicketStatus>(TicketStatus.IN_PROGRESS);
  const [drawerError, setDrawerError] = useState<string | null>(null);

  const ticketsQuery = useQuery({
    queryKey: ['admin-tickets', token, statusTab, searchTerm, page],
    queryFn: () =>
      fetchAdminTickets(token!, {
        page,
        limit: 15,
        status: statusTab === 'ALL' ? undefined : statusTab,
        search: searchTerm || undefined,
      }),
    enabled: Boolean(token && !previewMode),
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, status, adminReply }: { id: string; status: TicketStatus; adminReply?: string }) =>
      updateAdminTicket(token!, id, { status, adminReply }),
    onSuccess: async (updated) => {
      setDrawerError(null);
      setActiveTicket(null);
      await queryClient.invalidateQueries({ queryKey: ['admin-tickets'] });
      toast.success(`Ticket ${updated.ticketCode} updated (${updated.status}).`);
    },
    onError: (err) => {
      const msg = err instanceof Error ? err.message : 'Unable to update support ticket.';
      setDrawerError(msg);
      toast.error(msg);
    },
  });

  const previewItems = previewMode
    ? SEED_TICKETS.map(mapSeedTicketToItem).filter((t) => {
        const matchStatus = statusTab === 'ALL' || t.status === statusTab;
        const q = searchTerm.trim().toLowerCase();
        const matchQ =
          !q ||
          t.ticketCode.toLowerCase().includes(q) ||
          t.fullName.toLowerCase().includes(q) ||
          t.category.toLowerCase().includes(q) ||
          (t.bookingRef ?? '').toLowerCase().includes(q);
        return matchStatus && matchQ;
      })
    : [];

  const tickets = previewMode ? previewItems : (ticketsQuery.data?.items ?? []);
  const meta = previewMode
    ? { page: 1, limit: 15, total: previewItems.length, totalPages: 1 }
    : (ticketsQuery.data?.meta ?? { page, limit: 15, total: tickets.length, totalPages: 1 });

  function openTicket(t: AdminSupportTicketItem) {
    setActiveTicket(t);
    setReplyText(t.adminReply ?? '');
    setNextStatus(t.status);
    setDrawerError(null);
  }

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    setPage(1);
    setSearchTerm(searchInput.trim());
  }

  async function handleSaveTicket(e: React.FormEvent) {
    e.preventDefault();
    if (!activeTicket) return;
    if (previewMode || !token) {
      const msg = 'Preview mode is read-only. Sign in as an Admin to save ticket updates.';
      setDrawerError(msg);
      toast.error(msg);
      return;
    }

    const trimmedReply = replyText.trim();
    if (trimmedReply.length > 0 && trimmedReply.length < 3) {
      setDrawerError('Admin reply must be at least 3 characters.');
      return;
    }
    if (nextStatus === TicketStatus.RESOLVED && trimmedReply.length < 3) {
      setDrawerError('Resolution reply (minimum 3 characters) is required when resolving a ticket.');
      return;
    }

    setDrawerError(null);
    await updateMutation.mutateAsync({
      id: activeTicket.id,
      status: nextStatus,
      adminReply: trimmedReply || undefined,
    });
  }

  return (
    <AdminShell
      title="Customer Support Desk"
      subtitle="Triage wallet queries, booking reschedules, and post-session remedy delivery tickets."
    >
      {previewMode ? (
        <Card className="border-amber-500/40 bg-amber-950/20 text-xs text-amber-200">
          Preview mode is showing read-only sample tickets. Sign in with an Administrator account to manage live PostgreSQL support tickets.
        </Card>
      ) : null}

      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <Tabs
          value={statusTab}
          onChange={(val) => {
            setStatusTab(val as 'ALL' | TicketStatus);
            setPage(1);
          }}
          items={[
            { key: 'ALL', label: 'All Tickets', count: statusTab === 'ALL' ? meta.total : undefined },
            { key: TicketStatus.OPEN, label: 'Open' },
            { key: TicketStatus.IN_PROGRESS, label: 'In Progress' },
            { key: TicketStatus.RESOLVED, label: 'Resolved' },
          ]}
        />

        <form onSubmit={handleSearchSubmit} className="flex items-center gap-2 w-full lg:w-96">
          <Input
            placeholder="Search ticket code, seeker, category, ref..."
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
          />
          <Button type="submit" size="sm" variant="outline">
            Search
          </Button>
          {searchTerm ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                setSearchInput('');
                setSearchTerm('');
                setPage(1);
              }}
            >
              Reset
            </Button>
          ) : null}
        </form>
      </div>

      {!previewMode && ticketsQuery.isLoading ? (
        <Card className="p-6 text-body-sm text-on-surface-variant">
          Loading support tickets from PostgreSQL...
        </Card>
      ) : !previewMode && ticketsQuery.isError ? (
        <Card className="p-6 border-error/40 bg-error/10 space-y-3">
          <p className="text-body-sm text-error">
            {ticketsQuery.error instanceof Error
              ? ticketsQuery.error.message
              : 'Failed to load support tickets.'}
          </p>
          <Button type="button" size="sm" variant="outline" onClick={() => void ticketsQuery.refetch()}>
            Retry
          </Button>
        </Card>
      ) : tickets.length === 0 ? (
        <EmptyState
          icon="mark_chat_read"
          title="All clear in this queue"
          description="No support tickets match the selected status tab and search criteria."
        />
      ) : (
        <div className="space-y-4">
          <Table>
            <TableHead>
              <TableRow>
                <TableHeaderCell>Ticket Code</TableHeaderCell>
                <TableHeaderCell>Seeker & Contact</TableHeaderCell>
                <TableHeaderCell>Category / Ref</TableHeaderCell>
                <TableHeaderCell>Status</TableHeaderCell>
                <TableHeaderCell>Submitted (IST)</TableHeaderCell>
                <TableHeaderCell className="text-right">Action</TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {tickets.map((t) => (
                <TableRow key={t.id}>
                  <TableCell className="font-mono text-xs font-semibold text-primary">
                    {t.ticketCode}
                  </TableCell>
                  <TableCell>
                    <div className="font-semibold text-on-surface">{t.fullName}</div>
                    <div className="text-xs text-on-surface-variant">{t.mobile}</div>
                    {t.user?.email ? (
                      <div className="text-[11px] text-on-surface-variant">{t.user.email}</div>
                    ) : null}
                  </TableCell>
                  <TableCell>
                    <div className="text-body-sm font-medium">{t.category}</div>
                    {t.bookingRef ? (
                      <div className="font-mono text-xs text-primary">{t.bookingRef}</div>
                    ) : null}
                  </TableCell>
                  <TableCell>
                    <Badge tone={ticketTone(t.status)}>{t.status}</Badge>
                  </TableCell>
                  <TableCell className="text-xs text-on-surface-variant">
                    {formatIstDateTime(t.createdAt)}
                  </TableCell>
                  <TableCell className="text-right">
                    <Button type="button" size="sm" variant="outline" onClick={() => openTicket(t)}>
                      {t.status === TicketStatus.RESOLVED ? 'View' : 'Respond'}
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>

          {meta.totalPages > 1 ? (
            <Pagination page={meta.page} totalPages={meta.totalPages} onPageChange={setPage} />
          ) : null}
        </div>
      )}

      <Drawer
        open={Boolean(activeTicket)}
        onClose={() => setActiveTicket(null)}
        title={activeTicket ? `Ticket ${activeTicket.ticketCode}` : 'Support Ticket'}
      >
        {activeTicket ? (
          <form onSubmit={handleSaveTicket} className="space-y-4">
            <div className="rounded-xl bg-surface-container-low border border-outline-variant/40 p-4 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold uppercase text-on-surface-variant">
                <span>Seeker Message ({activeTicket.category})</span>
                {activeTicket.bookingRef ? (
                  <span className="font-mono text-primary">{activeTicket.bookingRef}</span>
                ) : null}
              </div>
              <p className="text-body-sm text-on-surface leading-relaxed whitespace-pre-line">
                {activeTicket.message}
              </p>
              <div className="text-[11px] text-on-surface-variant pt-1">
                From {activeTicket.fullName} ({activeTicket.mobile}) •{' '}
                {formatIstDateTime(activeTicket.createdAt)}
              </div>
            </div>

            {drawerError ? (
              <div
                role="alert"
                className="rounded-xl bg-error/15 border border-error/40 px-3 py-2 text-xs text-error"
              >
                {drawerError}
              </div>
            ) : null}

            <Select
              label="Ticket Status"
              value={nextStatus}
              onChange={(e) => setNextStatus(e.target.value as TicketStatus)}
              disabled={activeTicket.status === TicketStatus.RESOLVED}
            >
              {allowedNextStatuses(activeTicket.status).map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </Select>

            <Textarea
              label="Resolution Note / Official Reply"
              value={replyText}
              onChange={(e) => setReplyText(e.target.value)}
              rows={4}
              placeholder="Write official Sansthan support response..."
              disabled={activeTicket.status === TicketStatus.RESOLVED}
            />

            {activeTicket.status === TicketStatus.RESOLVED ? (
              <p className="text-xs text-on-surface-variant">
                Resolved on {activeTicket.resolvedAt ? formatIstDateTime(activeTicket.resolvedAt) : 'record'}. Resolved tickets are locked against overwrites.
              </p>
            ) : (
              <Button
                type="submit"
                className="w-full"
                isLoading={updateMutation.isPending}
                disabled={updateMutation.isPending}
              >
                Save Update & Notify Seeker
              </Button>
            )}
          </form>
        ) : null}
      </Drawer>
    </AdminShell>
  );
}
