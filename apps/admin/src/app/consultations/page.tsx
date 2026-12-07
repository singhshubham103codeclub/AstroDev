'use client';

import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  MaterialIcon,
  Modal,
  StatCard,
  Textarea,
  useToast,
} from '@astrodev/ui';
import { formatDurationClock, formatInrFromPaise, formatIstDateTime } from '@astrodev/utils';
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

const SESSION_OVERRIDE_KEY = 'astrodev_admin_session_monitor_overrides';

interface SessionMonitorOverride {
  status?: string;
  moderatorNote?: string;
  flagged?: boolean;
}

export default function AdminConsultationsPage() {
  const { token, user, isLiveBackend } = useAdminAuth();
  const toast = useToast();

  const [overrides, setOverrides] = useState<Record<string, SessionMonitorOverride>>(() =>
    readAdapterJson(SESSION_OVERRIDE_KEY, {}),
  );
  const [forceEndBooking, setForceEndBooking] = useState<AdminBookingItem | null>(null);
  const [noteBooking, setNoteBooking] = useState<AdminBookingItem | null>(null);
  const [noteText, setNoteText] = useState('');

  const bookingsQuery = useQuery({
    queryKey: ['admin-consultations-monitor', token, isLiveBackend],
    queryFn: async () => {
      if (!isLiveBackend || !token) return SEED_BOOKINGS;
      try {
        return await adminRequest<AdminBookingItem[]>('/admin/bookings', token);
      } catch {
        return SEED_BOOKINGS;
      }
    },
  });

  const sessions = useMemo(() => {
    const raw = bookingsQuery.data ?? SEED_BOOKINGS;
    return raw
      .filter((b) => Boolean(b.session))
      .map((b) => {
        const ov = overrides[b.session!.id];
        return {
          booking: b,
          sessionId: b.session!.id,
          effectiveStatus: ov?.status ?? b.session!.status,
          billedSeconds: b.session!.billedSeconds ?? 0,
          totalChargedPaise: b.session!.totalChargedPaise ?? b.estimatedPaise,
          moderatorNote: ov?.moderatorNote ?? '',
          flagged: ov?.flagged ?? false,
        };
      });
  }, [bookingsQuery.data, overrides]);

  function handleForceEnd() {
    if (!forceEndBooking?.session) return;
    const sid = forceEndBooking.session.id;
    const next = {
      ...overrides,
      [sid]: {
        ...(overrides[sid] ?? {}),
        status: 'COMPLETED',
      },
    };
    setOverrides(next);
    writeAdapterJson(SESSION_OVERRIDE_KEY, next);
    appendLocalAuditLog({
      action: 'SESSION_FORCE_ENDED',
      entityType: 'CONSULTATION_SESSION',
      entityId: sid,
      afterJson: { status: 'COMPLETED' },
      actor: { fullName: user?.fullName ?? 'Admin', email: user?.email },
    });
    toast.success(`Session for ${forceEndBooking.bookingCode} halted (monitor adapter).`);
    setForceEndBooking(null);
  }

  function handleSaveModeratorNote(e: React.FormEvent) {
    e.preventDefault();
    if (!noteBooking?.session) return;
    const sid = noteBooking.session.id;
    const next = {
      ...overrides,
      [sid]: {
        ...(overrides[sid] ?? {}),
        moderatorNote: noteText.trim(),
        flagged: Boolean(noteText.trim()),
      },
    };
    setOverrides(next);
    writeAdapterJson(SESSION_OVERRIDE_KEY, next);
    appendLocalAuditLog({
      action: 'SESSION_MODERATOR_NOTE',
      entityType: 'CONSULTATION_SESSION',
      entityId: sid,
      afterJson: { note: noteText.trim() },
      actor: { fullName: user?.fullName ?? 'Admin', email: user?.email },
    });
    toast.success('Moderator observation attached to consultation.');
    setNoteBooking(null);
  }

  return (
    <AdminShell
      title="Consultation Session Monitor"
      subtitle="Live oversight of active voice/video/chat rooms, billing duration accuracy, and safety flags."
    >
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard
          label="Active Rooms Now"
          value={sessions.filter((s) => s.effectiveStatus === 'ACTIVE').length}
          subtitle="Real-time WebSocket / Opus telemetry"
          icon="sensors"
          tone="emerald"
        />
        <StatCard
          label="Waiting Lobby"
          value={sessions.filter((s) => s.effectiveStatus === 'WAITING').length}
          subtitle="Confirmed slots ready to join"
          icon="hourglass_top"
          tone="gold"
        />
        <StatCard
          label="Completed Audited"
          value={sessions.filter((s) => s.effectiveStatus === 'COMPLETED').length}
          subtitle="Settled wallet deductions"
          icon="task_alt"
          tone="neutral"
        />
      </section>

      {sessions.length === 0 ? (
        <EmptyState
          icon="videocam_off"
          title="No consultation sessions recorded"
          description="Confirmed or live consultations appear here automatically."
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {sessions.map((item) => (
            <Card key={item.sessionId} className="space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-primary">
                      {item.booking.bookingCode}
                    </span>
                    <Badge tone="neutral">{item.booking.format}</Badge>
                    <Badge
                      tone={
                        item.effectiveStatus === 'ACTIVE' || item.effectiveStatus === 'COMPLETED'
                          ? 'emerald'
                          : 'gold'
                      }
                    >
                      {item.effectiveStatus}
                    </Badge>
                    {item.flagged ? <Badge tone="saffron">Flagged</Badge> : null}
                  </div>
                  <h3 className="font-display text-title font-bold text-on-surface mt-1">
                    {item.booking.user.fullName} ↔ {item.booking.astrologer.displayName}
                  </h3>
                  <p className="text-xs text-on-surface-variant">{item.booking.topic}</p>
                </div>
                <div className="text-right">
                  <div className="font-display font-bold text-primary">
                    {formatInrFromPaise(item.totalChargedPaise)}
                  </div>
                  <div className="text-xs text-on-surface-variant">
                    Billed: {formatDurationClock(item.billedSeconds)}
                  </div>
                </div>
              </div>

              {item.moderatorNote ? (
                <div className="rounded-lg bg-secondary-container/15 border border-secondary-container/40 px-3 py-2 text-xs text-secondary">
                  Moderator Note: {item.moderatorNote}
                </div>
              ) : null}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-outline-variant/40 text-xs text-on-surface-variant">
                <span>Scheduled: {formatIstDateTime(item.booking.scheduledStartAt)}</span>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setNoteBooking(item.booking);
                      setNoteText(item.moderatorNote);
                    }}
                  >
                    <MaterialIcon name="flag" className="text-[15px]" />
                    Add Note
                  </Button>
                  {item.effectiveStatus === 'ACTIVE' || item.effectiveStatus === 'WAITING' ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => setForceEndBooking(item.booking)}
                    >
                      Force Close
                    </Button>
                  ) : null}
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(forceEndBooking)}
        onClose={() => setForceEndBooking(null)}
        onConfirm={handleForceEnd}
        danger
        title="Force-Close Live Session?"
        description="Use only for stuck rooms or trust-and-safety intervention. Marks room COMPLETED in the oversight adapter."
      />

      <Modal
        open={Boolean(noteBooking)}
        onClose={() => setNoteBooking(null)}
        title={noteBooking ? `Moderator Observation — ${noteBooking.bookingCode}` : 'Note'}
      >
        <form onSubmit={handleSaveModeratorNote} className="space-y-4">
          <Textarea
            label="Audit / Quality Observation Note"
            value={noteText}
            onChange={(e) => setNoteText(e.target.value)}
            rows={3}
            placeholder="Record audio latency check, escalation ticket ref, or compliance check..."
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setNoteBooking(null)}>
              Cancel
            </Button>
            <Button type="submit">Save Note</Button>
          </div>
        </form>
      </Modal>
    </AdminShell>
  );
}
