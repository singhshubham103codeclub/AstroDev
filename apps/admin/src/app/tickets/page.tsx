'use client';

import React, { useMemo, useState } from 'react';
import {
  Badge,
  Button,
  Drawer,
  EmptyState,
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
  appendLocalAuditLog,
  readAdapterJson,
  SEED_TICKETS,
  writeAdapterJson,
  type AdminSupportTicket,
} from '@/lib/admin-api';

const TICKETS_KEY = 'astrodev_admin_tickets';

function ticketTone(status: AdminSupportTicket['status']): 'saffron' | 'gold' | 'emerald' {
  if (status === 'OPEN') return 'saffron';
  if (status === 'IN_PROGRESS') return 'gold';
  return 'emerald';
}

export default function AdminTicketsPage() {
  const { user } = useAdminAuth();
  const toast = useToast();

  const [tickets, setTickets] = useState<AdminSupportTicket[]>(() =>
    readAdapterJson(TICKETS_KEY, SEED_TICKETS),
  );
  const [statusTab, setStatusTab] = useState('ALL');
  const [activeTicket, setActiveTicket] = useState<AdminSupportTicket | null>(null);
  const [replyText, setReplyText] = useState('');
  const [nextStatus, setNextStatus] = useState<AdminSupportTicket['status']>('IN_PROGRESS');

  const filtered = useMemo(
    () => tickets.filter((t) => (statusTab === 'ALL' ? true : t.status === statusTab)),
    [tickets, statusTab],
  );

  function openTicket(t: AdminSupportTicket) {
    setActiveTicket(t);
    setReplyText(t.adminReply ?? '');
    setNextStatus(t.status);
  }

  function handleSaveTicket(e: React.FormEvent) {
    e.preventDefault();
    if (!activeTicket) return;
    const updated = tickets.map((t) =>
      t.id === activeTicket.id
        ? { ...t, status: nextStatus, adminReply: replyText.trim() || undefined }
        : t,
    );
    setTickets(updated);
    writeAdapterJson(TICKETS_KEY, updated);
    appendLocalAuditLog({
      action: 'SUPPORT_TICKET_UPDATED',
      entityType: 'TICKET',
      entityId: activeTicket.id,
      afterJson: { status: nextStatus, adminReply: replyText.trim() },
      actor: { fullName: user?.fullName ?? 'Admin', email: user?.email },
    });
    toast.success(`Ticket ${activeTicket.id} updated (${nextStatus}).`);
    setActiveTicket(null);
  }

  return (
    <AdminShell
      title="Customer Support Desk"
      subtitle="Triage wallet queries, booking reschedules, and post-session remedy delivery tickets."
    >
      <Tabs
        value={statusTab}
        onChange={setStatusTab}
        items={[
          { key: 'ALL', label: 'All Tickets', count: tickets.length },
          {
            key: 'OPEN',
            label: 'Open',
            count: tickets.filter((t) => t.status === 'OPEN').length,
          },
          {
            key: 'IN_PROGRESS',
            label: 'In Progress',
            count: tickets.filter((t) => t.status === 'IN_PROGRESS').length,
          },
          {
            key: 'RESOLVED',
            label: 'Resolved',
            count: tickets.filter((t) => t.status === 'RESOLVED').length,
          },
        ]}
      />

      {filtered.length === 0 ? (
        <EmptyState
          icon="mark_chat_read"
          title="All clear in this queue"
          description="No support tickets match the selected status tab."
        />
      ) : (
        <Table>
          <TableHead>
            <TableRow>
              <TableHeaderCell>Ticket ID</TableHeaderCell>
              <TableHeaderCell>Seeker & Contact</TableHeaderCell>
              <TableHeaderCell>Category / Ref</TableHeaderCell>
              <TableHeaderCell>Status</TableHeaderCell>
              <TableHeaderCell>Submitted (IST)</TableHeaderCell>
              <TableHeaderCell className="text-right">Reply</TableHeaderCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {filtered.map((t) => (
              <TableRow key={t.id}>
                <TableCell className="font-mono text-xs font-semibold text-primary">
                  {t.id}
                </TableCell>
                <TableCell>
                  <div className="font-semibold text-on-surface">{t.fullName}</div>
                  <div className="text-xs text-on-surface-variant">{t.mobile}</div>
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
                    Respond
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}

      <Drawer
        open={Boolean(activeTicket)}
        onClose={() => setActiveTicket(null)}
        title={activeTicket ? `Ticket ${activeTicket.id}` : 'Support Ticket'}
      >
        {activeTicket ? (
          <form onSubmit={handleSaveTicket} className="space-y-4">
            <div className="rounded-xl bg-surface-container-low border border-outline-variant/40 p-4 space-y-2">
              <div className="text-xs font-semibold uppercase text-on-surface-variant">
                Seeker Message ({activeTicket.category})
              </div>
              <p className="text-body-sm text-on-surface leading-relaxed">{activeTicket.message}</p>
            </div>

            <Select
              label="Ticket Status"
              value={nextStatus}
              onChange={(e) => setNextStatus(e.target.value as AdminSupportTicket['status'])}
            >
              <option value="OPEN">OPEN</option>
              <option value="IN_PROGRESS">IN_PROGRESS</option>
              <option value="RESOLVED">RESOLVED</option>
            </Select>

            <Textarea
              label="Resolution Note / Reply"
              value={replyText}
              onChange={(e) => setReplyText(e.target.value)}
              rows={4}
              placeholder="Write official Sansthan support response..."
            />

            <Button type="submit" className="w-full">
              Save Update & Notify Seeker
            </Button>
          </form>
        ) : null}
      </Drawer>
    </AdminShell>
  );
}
