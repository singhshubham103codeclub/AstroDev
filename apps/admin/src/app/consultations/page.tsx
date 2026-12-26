'use client';

import React, { useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  Input,
  MaterialIcon,
  Modal,
  Pagination,
  SkeletonCard,
  StatCard,
  Tabs,
  Textarea,
  useToast,
} from '@astrodev/ui';
import {
  ConsultationStatus,
  type AdminConsultationStats,
  type AdminForceEndConsultationRequest,
  type AdminModerateConsultationRequest,
} from '@astrodev/types';
import { formatDurationClock, formatInrFromPaise, formatIstDateTime } from '@astrodev/utils';
import {
  forceEndConsultationSchema,
  moderateConsultationSchema,
} from '@astrodev/validations';
import { AdminShell } from '@/components/AdminShell';
import { useAdminAuth } from '@/components/AdminProviders';
import {
  appendLocalAuditLog,
  fetchAdminConsultations,
  forceEndAdminConsultation,
  moderateAdminConsultation,
  readAdapterJson,
  SEED_BOOKINGS,
  writeAdapterJson,
  type AdminConsultationItem,
} from '@/lib/admin-api';

const SESSION_OVERRIDE_KEY = 'astrodev_admin_session_monitor_overrides';
const PAGE_SIZE = 12;

interface SessionMonitorOverride {
  status?: string;
  moderatorNote?: string;
  isFlagged?: boolean;
}

function statusTone(status: string): 'emerald' | 'gold' | 'saffron' | 'error' | 'neutral' {
  if (status === ConsultationStatus.ACTIVE || status === ConsultationStatus.COMPLETED) {
    return 'emerald';
  }
  if (status === ConsultationStatus.WAITING || status === ConsultationStatus.SCHEDULED) {
    return 'gold';
  }
  if (status === ConsultationStatus.PAUSED) return 'saffron';
  if (status === ConsultationStatus.CANCELLED) return 'error';
  return 'neutral';
}

function canForceEnd(session: AdminConsultationItem): boolean {
  return (
    Boolean(session.startedAt) &&
    (session.status === ConsultationStatus.ACTIVE || session.status === ConsultationStatus.PAUSED)
  );
}

function seedToPreviewConsultations(
  overrides: Record<string, SessionMonitorOverride>,
): AdminConsultationItem[] {
  return SEED_BOOKINGS.filter((b) => Boolean(b.session)).map((b) => {
    const sess = b.session!;
    const ov = overrides[sess.id];
    const status = ov?.status ?? sess.status;
    const isStarted =
      status === ConsultationStatus.ACTIVE ||
      status === ConsultationStatus.PAUSED ||
      status === ConsultationStatus.COMPLETED;
    return {
      id: sess.id,
      bookingId: b.id,
      astrologerId: b.astrologer.id,
      format: b.format,
      status,
      ratePaisePerMin: b.format === 'VIDEO' ? 4100 : b.format === 'AUDIO' ? 3100 : 2100,
      startedAt: isStarted ? new Date(Date.now() - 8 * 60_000).toISOString() : null,
      endedAt: status === ConsultationStatus.COMPLETED ? new Date().toISOString() : null,
      pausedAt: status === ConsultationStatus.PAUSED ? new Date().toISOString() : null,
      totalPausedSeconds: 0,
      freeTrialSeconds: 0,
      billedSeconds: sess.billedSeconds ?? 0,
      totalChargedPaise: sess.totalChargedPaise ?? 0,
      endReason: status === ConsultationStatus.COMPLETED ? 'COMPLETED' : null,
      isFlagged: ov?.isFlagged ?? false,
      moderatorNote: ov?.moderatorNote ?? null,
      remediesJson: sess.remediesJson,
      summaryNote: sess.summaryNote ?? null,
      createdAt: b.scheduledStartAt,
      updatedAt: b.scheduledStartAt,
      booking: {
        id: b.id,
        bookingCode: b.bookingCode,
        topic: b.topic,
        status: b.status === 'LIVE' ? 'IN_PROGRESS' : b.status,
        scheduledStartAt: b.scheduledStartAt,
        scheduledEndAt: b.scheduledEndAt ?? b.scheduledStartAt,
        estimatedPaise: b.estimatedPaise,
        holdPaise: b.holdPaise ?? 0,
        isFreeTrial: Boolean(b.isFreeTrial),
        user: {
          id: b.user.id,
          fullName: b.user.fullName,
          phone: b.user.phone,
        },
      },
      astrologer: b.astrologer,
    };
  });
}

export default function AdminConsultationsPage() {
  const { user, previewMode, isLiveBackend } = useAdminAuth();

  if (!previewMode && !isLiveBackend) {
    return (
      <AdminShell
        title="Consultation Session Monitor"
        subtitle="Live oversight of active voice/video/chat rooms, billing duration accuracy, and safety flags."
      >
        {null}
      </AdminShell>
    );
  }

  if (previewMode) {
    return <ConsultationsWorkspace key="preview" mode="preview" userId={user?.id} />;
  }

  return <ConsultationsWorkspace key={user?.id ?? 'live'} mode="live" userId={user?.id} />;
}

function ConsultationsWorkspace({ mode, userId }: { mode: 'live' | 'preview'; userId?: string }) {
  const { token, user } = useAdminAuth();
  const toast = useToast();
  const queryClient = useQueryClient();

  const [tab, setTab] = useState('ALL');
  const [flaggedOnly, setFlaggedOnly] = useState(false);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  const [detailSession, setDetailSession] = useState<AdminConsultationItem | null>(null);
  const [modSession, setModSession] = useState<AdminConsultationItem | null>(null);
  const [modFlagged, setModFlagged] = useState(false);
  const [modNote, setModNote] = useState('');
  const [modError, setModError] = useState('');

  const [forceEndSession, setForceEndSession] = useState<AdminConsultationItem | null>(null);
  const [forceEndReason, setForceEndReason] = useState('');
  const [forceEndError, setForceEndError] = useState('');

  const [previewOverrides, setPreviewOverrides] = useState<Record<string, SessionMonitorOverride>>(
    () =>
      mode === 'preview'
        ? readAdapterJson<Record<string, SessionMonitorOverride>>(SESSION_OVERRIDE_KEY, {})
        : {},
  );
  const submitting = useRef(false);

  const trimmedSearch = search.trim();

  const consultationsQuery = useQuery({
    queryKey: ['admin-consultations', mode, userId, page, tab, flaggedOnly, trimmedSearch],
    enabled: mode === 'live' && Boolean(token),
    refetchIntervalInBackground: false,
    refetchInterval: (query) => {
      if (mode !== 'live') return false;
      const activeCount = query.state.data?.stats?.activeCount ?? 0;
      return activeCount > 0 ? 15_000 : false;
    },
    queryFn: () =>
      fetchAdminConsultations(token!, {
        page,
        limit: PAGE_SIZE,
        ...(tab !== 'ALL' ? { status: tab as ConsultationStatus } : {}),
        ...(flaggedOnly ? { flaggedOnly: true } : {}),
        ...(trimmedSearch ? { search: trimmedSearch } : {}),
      }),
  });

  const allPreviewRows = useMemo(
    () => (mode === 'preview' ? seedToPreviewConsultations(previewOverrides) : []),
    [mode, previewOverrides],
  );

  const filteredPreviewRows = useMemo(() => {
    if (mode !== 'preview') return [];
    return allPreviewRows.filter((s) => {
      if (tab !== 'ALL' && s.status !== tab) return false;
      if (flaggedOnly && !s.isFlagged) return false;
      if (trimmedSearch) {
        const q = trimmedSearch.toLowerCase();
        const hay = `${s.booking.bookingCode} ${s.booking.topic} ${s.booking.user.fullName} ${s.astrologer.displayName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [mode, allPreviewRows, tab, flaggedOnly, trimmedSearch]);

  const rows =
    mode === 'live'
      ? (consultationsQuery.data?.items ?? [])
      : filteredPreviewRows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const meta =
    mode === 'live'
      ? consultationsQuery.data?.meta ?? { page, limit: PAGE_SIZE, total: 0, totalPages: 1 }
      : {
          page,
          limit: PAGE_SIZE,
          total: filteredPreviewRows.length,
          totalPages: Math.max(1, Math.ceil(filteredPreviewRows.length / PAGE_SIZE)),
        };

  const stats: AdminConsultationStats =
    mode === 'live'
      ? consultationsQuery.data?.stats ?? {
          activeCount: 0,
          waitingCount: 0,
          completedCount: 0,
          flaggedCount: 0,
        }
      : {
          activeCount: allPreviewRows.filter((s) => s.status === ConsultationStatus.ACTIVE).length,
          waitingCount: allPreviewRows.filter((s) => s.status === ConsultationStatus.WAITING).length,
          completedCount: allPreviewRows.filter((s) => s.status === ConsultationStatus.COMPLETED).length,
          flaggedCount: allPreviewRows.filter((s) => s.isFlagged).length,
        };

  const moderationMutation = useMutation({
    mutationFn: ({
      sessionId,
      payload,
    }: {
      sessionId: string;
      payload: AdminModerateConsultationRequest;
    }) => moderateAdminConsultation(token!, sessionId, payload),
    onSuccess: (updated) => {
      submitting.current = false;
      toast.success(`Moderation updated for ${updated.booking.bookingCode}.`);
      setModSession(null);
      setModNote('');
      setModError('');
      if (detailSession?.id === updated.id) setDetailSession(updated);
      void queryClient.invalidateQueries({ queryKey: ['admin-consultations'] });
    },
    onError: (err) => {
      submitting.current = false;
      const msg = err instanceof Error ? err.message : 'Unable to save moderation note.';
      setModError(msg);
      toast.error(msg);
    },
  });

  const forceEndMutation = useMutation({
    mutationFn: ({
      sessionId,
      payload,
    }: {
      sessionId: string;
      payload: AdminForceEndConsultationRequest;
    }) => forceEndAdminConsultation(token!, sessionId, payload),
    onSuccess: (updated) => {
      submitting.current = false;
      toast.success(`Consultation ${updated.booking.bookingCode} ended and settled.`);
      setForceEndSession(null);
      setForceEndReason('');
      setForceEndError('');
      if (detailSession?.id === updated.id) setDetailSession(updated);
      void queryClient.invalidateQueries({ queryKey: ['admin-consultations'] });
      void queryClient.invalidateQueries({ queryKey: ['admin-bookings'] });
      void queryClient.invalidateQueries({ queryKey: ['admin-reports-bookings'] });
    },
    onError: (err) => {
      submitting.current = false;
      const msg = err instanceof Error ? err.message : 'Unable to force-end consultation.';
      setForceEndError(msg);
      toast.error(msg);
    },
  });

  const isMutating = moderationMutation.isPending || forceEndMutation.isPending;

  function openModerationModal(session: AdminConsultationItem) {
    setModSession(session);
    setModFlagged(session.isFlagged);
    setModNote(session.moderatorNote ?? '');
    setModError('');
  }

  function handleSaveModeration(e: React.FormEvent) {
    e.preventDefault();
    if (!modSession || submitting.current || moderationMutation.isPending) return;
    const parsed = moderateConsultationSchema.safeParse({
      isFlagged: modFlagged,
      moderatorNote: modNote,
    });
    if (!parsed.success) {
      setModError(parsed.error.issues[0]?.message ?? 'Invalid moderation input.');
      return;
    }

    if (mode === 'preview') {
      const next = {
        ...previewOverrides,
        [modSession.id]: {
          ...(previewOverrides[modSession.id] ?? {}),
          isFlagged: parsed.data.isFlagged,
          moderatorNote: parsed.data.moderatorNote.trim() || undefined,
        },
      };
      setPreviewOverrides(next);
      writeAdapterJson(SESSION_OVERRIDE_KEY, next);
      appendLocalAuditLog({
        action: 'SESSION_MODERATOR_NOTE',
        entityType: 'CONSULTATION_SESSION',
        entityId: modSession.id,
        afterJson: parsed.data,
        actor: { fullName: user?.fullName ?? 'Admin', email: user?.email },
      });
      toast.success(`Moderation updated for ${modSession.booking.bookingCode} (preview).`);
      setModSession(null);
      return;
    }

    submitting.current = true;
    setModError('');
    moderationMutation.mutate({ sessionId: modSession.id, payload: parsed.data });
  }

  function handleConfirmForceEnd() {
    if (!forceEndSession || submitting.current || forceEndMutation.isPending) return;
    const parsed = forceEndConsultationSchema.safeParse({ reason: forceEndReason });
    if (!parsed.success) {
      setForceEndError(parsed.error.issues[0]?.message ?? 'Force-end reason is required.');
      return;
    }

    if (mode === 'preview') {
      const next = {
        ...previewOverrides,
        [forceEndSession.id]: {
          ...(previewOverrides[forceEndSession.id] ?? {}),
          status: ConsultationStatus.COMPLETED,
        },
      };
      setPreviewOverrides(next);
      writeAdapterJson(SESSION_OVERRIDE_KEY, next);
      appendLocalAuditLog({
        action: 'SESSION_FORCE_ENDED',
        entityType: 'CONSULTATION_SESSION',
        entityId: forceEndSession.id,
        afterJson: { status: ConsultationStatus.COMPLETED, reason: parsed.data.reason },
        actor: { fullName: user?.fullName ?? 'Admin', email: user?.email },
      });
      toast.success(`Consultation ${forceEndSession.booking.bookingCode} ended (preview).`);
      setForceEndSession(null);
      setForceEndReason('');
      return;
    }

    submitting.current = true;
    setForceEndError('');
    forceEndMutation.mutate({ sessionId: forceEndSession.id, payload: parsed.data });
  }

  return (
    <AdminShell
      title="Consultation Session Monitor"
      subtitle="Live oversight of active voice/video/chat rooms, billing duration accuracy, and safety flags."
      actions={mode === 'preview' ? <Badge tone="saffron">Preview Mode</Badge> : undefined}
    >
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          label="Active Rooms Now"
          value={stats.activeCount}
          subtitle="Real-time WebSocket / Opus telemetry"
          icon="sensors"
          tone="emerald"
        />
        <StatCard
          label="Waiting Lobby"
          value={stats.waitingCount}
          subtitle="Confirmed slots ready to join"
          icon="hourglass_top"
          tone="gold"
        />
        <StatCard
          label="Completed Audited"
          value={stats.completedCount}
          subtitle="Settled wallet deductions"
          icon="task_alt"
          tone="neutral"
        />
        <StatCard
          label="Flagged Sessions"
          value={stats.flaggedCount ?? 0}
          subtitle="Private moderator review queue"
          icon="flag"
          tone="saffron"
        />
      </section>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs
          value={tab}
          onChange={(v) => {
            setTab(v);
            setPage(1);
          }}
          items={[
            { key: 'ALL', label: 'All' },
            { key: ConsultationStatus.ACTIVE, label: 'Active' },
            { key: ConsultationStatus.WAITING, label: 'Waiting' },
            { key: ConsultationStatus.PAUSED, label: 'Paused' },
            { key: ConsultationStatus.COMPLETED, label: 'Completed' },
            { key: ConsultationStatus.CANCELLED, label: 'Cancelled' },
          ]}
        />

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <Button
            type="button"
            size="sm"
            variant={flaggedOnly ? 'primary' : 'outline'}
            aria-pressed={flaggedOnly}
            onClick={() => {
              setFlaggedOnly((prev) => !prev);
              setPage(1);
            }}
          >
            <MaterialIcon name="flag" className="text-[16px]" />
            Flagged Only
          </Button>
          <div className="relative w-full sm:w-72">
            <MaterialIcon
              name="search"
              className="text-[18px] text-outline absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            />
            <Input
              aria-label="Search consultations"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search AST code, seeker, topic..."
              className="pl-10"
            />
          </div>
        </div>
      </div>

      {mode === 'live' && consultationsQuery.isError ? (
        <ErrorState
          title="Unable to load consultations"
          description={
            consultationsQuery.error instanceof Error
              ? consultationsQuery.error.message
              : 'Please verify your connection and try again.'
          }
          onRetry={() => consultationsQuery.refetch()}
        />
      ) : mode === 'live' && consultationsQuery.isLoading ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <SkeletonCard />
          <SkeletonCard />
        </div>
      ) : rows.length === 0 ? (
        <EmptyState
          icon="videocam_off"
          title="No consultation sessions recorded"
          description="Try clearing search/status filters or wait for new consultations to appear."
        />
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {rows.map((item) => (
              <Card key={item.id} className="space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-primary">
                        {item.booking.bookingCode}
                      </span>
                      <Badge tone="neutral">{item.format}</Badge>
                      <Badge tone={statusTone(item.status)}>{item.status}</Badge>
                      {item.isFlagged ? <Badge tone="saffron">Flagged</Badge> : null}
                    </div>
                    <h3 className="font-display text-title font-bold text-on-surface mt-1">
                      {item.booking.user.fullName} ↔ {item.astrologer.displayName}
                    </h3>
                    <p className="text-xs text-on-surface-variant">{item.booking.topic}</p>
                  </div>
                  <div className="text-right">
                    <div className="font-display font-bold text-primary">
                      {formatInrFromPaise(
                        item.status === ConsultationStatus.COMPLETED
                          ? item.totalChargedPaise
                          : item.totalChargedPaise || item.booking.estimatedPaise,
                      )}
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
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => setDetailSession(item)}
                    >
                      Details
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => openModerationModal(item)}
                    >
                      <MaterialIcon name="flag" className="text-[15px]" />
                      Moderate
                    </Button>
                    {canForceEnd(item) ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          setForceEndError('');
                          setForceEndReason('');
                          setForceEndSession(item);
                        }}
                      >
                        Force End
                      </Button>
                    ) : null}
                  </div>
                </div>
              </Card>
            ))}
          </div>

          <Pagination
            page={meta.page}
            totalPages={meta.totalPages}
            total={meta.total}
            onPageChange={setPage}
          />
        </div>
      )}

      <Modal
        open={Boolean(detailSession)}
        onClose={() => setDetailSession(null)}
        size="lg"
        title={
          detailSession
            ? `Consultation Details — ${detailSession.booking.bookingCode}`
            : 'Consultation Details'
        }
      >
        {detailSession ? (
          <div className="space-y-4 text-body-sm">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="p-3 rounded-lg bg-surface-container-low">
                <div className="text-xs text-on-surface-variant">Seeker</div>
                <div className="font-semibold text-on-surface">
                  {detailSession.booking.user.fullName}
                </div>
                {detailSession.booking.user.phone ? (
                  <div className="text-xs text-on-surface-variant">
                    {detailSession.booking.user.phone}
                  </div>
                ) : null}
              </div>
              <div className="p-3 rounded-lg bg-surface-container-low">
                <div className="text-xs text-on-surface-variant">Astrologer & Format</div>
                <div className="font-semibold text-on-surface">
                  {detailSession.astrologer.displayName}
                </div>
                <div className="text-xs text-on-surface-variant">
                  {detailSession.format} · {formatInrFromPaise(detailSession.ratePaisePerMin)}/min
                </div>
              </div>
              <div className="p-3 rounded-lg bg-surface-container-low">
                <div className="text-xs text-on-surface-variant">Timestamps (IST)</div>
                <div className="text-xs text-on-surface">
                  Started:{' '}
                  {detailSession.startedAt ? formatIstDateTime(detailSession.startedAt) : 'Not started'}
                </div>
                <div className="text-xs text-on-surface">
                  Ended:{' '}
                  {detailSession.endedAt ? formatIstDateTime(detailSession.endedAt) : '—'}
                </div>
              </div>
              <div className="p-3 rounded-lg bg-surface-container-low">
                <div className="text-xs text-on-surface-variant">Billing & Hold</div>
                <div className="font-semibold text-on-surface">
                  Charged {formatInrFromPaise(detailSession.totalChargedPaise)} · Hold{' '}
                  {formatInrFromPaise(detailSession.booking.holdPaise)}
                </div>
                <div className="text-xs text-on-surface-variant">
                  Billed: {formatDurationClock(detailSession.billedSeconds)}
                  {detailSession.endReason ? ` · ${detailSession.endReason}` : ''}
                </div>
              </div>
            </div>

            {detailSession.isFlagged || detailSession.moderatorNote ? (
              <div className="rounded-lg bg-secondary-container/15 border border-secondary-container/40 p-3 text-xs text-secondary space-y-1">
                <div className="font-semibold">
                  Private Admin Moderation {detailSession.isFlagged ? '(Flagged)' : '(Note only)'}
                </div>
                <div>{detailSession.moderatorNote ?? 'No moderator note recorded.'}</div>
              </div>
            ) : null}

            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => openModerationModal(detailSession)}>
                Moderate
              </Button>
              {canForceEnd(detailSession) ? (
                <Button
                  type="button"
                  size="sm"
                  onClick={() => {
                    setForceEndError('');
                    setForceEndReason('');
                    setForceEndSession(detailSession);
                  }}
                >
                  Force End
                </Button>
              ) : null}
            </div>
          </div>
        ) : null}
      </Modal>

      <Modal
        open={Boolean(modSession)}
        onClose={() => {
          if (!submitting.current && !isMutating) setModSession(null);
        }}
        title={
          modSession
            ? `Moderator Observation — ${modSession.booking.bookingCode}`
            : 'Moderator Observation'
        }
      >
        <form onSubmit={handleSaveModeration} className="space-y-4">
          <label className="flex items-center gap-2 text-body-sm text-on-surface cursor-pointer">
            <input
              type="checkbox"
              checked={modFlagged}
              onChange={(e) => {
                setModFlagged(e.target.checked);
                if (modError) setModError('');
              }}
              className="h-4 w-4 accent-primary"
            />
            Flag session for trust-and-safety review
          </label>
          <Textarea
            id="consultation-moderator-note"
            label="Private Moderator Note (Admin only, max 1000 characters)"
            value={modNote}
            maxLength={1000}
            onChange={(e) => {
              setModNote(e.target.value);
              if (modError) setModError('');
            }}
            rows={4}
            placeholder="Record audio latency check, escalation ticket ref, or compliance check..."
          />
          {modError ? (
            <p role="alert" className="text-body-sm text-error">
              {modError}
            </p>
          ) : null}
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              disabled={isMutating}
              onClick={() => setModSession(null)}
            >
              Cancel
            </Button>
            <Button type="submit" isLoading={moderationMutation.isPending} disabled={isMutating}>
              Save Moderation
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(forceEndSession)}
        onClose={() => {
          if (!submitting.current && !forceEndMutation.isPending) {
            setForceEndSession(null);
            setForceEndError('');
          }
        }}
        onConfirm={handleConfirmForceEnd}
        isLoading={forceEndMutation.isPending}
        danger
        confirmLabel="Force End & Settle"
        title={
          forceEndSession
            ? `Force-End Consultation — ${forceEndSession.booking.bookingCode}?`
            : 'Force-End Consultation?'
        }
        description="Terminating this consultation will settle consumed minutes from the customer wallet, release any remaining wallet hold, update booking status to COMPLETED, and emit session:end to connected participants. Your private reason is stored exclusively in the admin audit log."
      >
        <div className="space-y-3">
          <div>
            <label
              htmlFor="consultation-force-end-reason"
              className="block text-xs font-medium text-on-surface-variant mb-1"
            >
              Private Admin Reason (required, 3–500 characters)
            </label>
            <Textarea
              id="consultation-force-end-reason"
              rows={3}
              maxLength={500}
              value={forceEndReason}
              onChange={(e) => {
                setForceEndReason(e.target.value);
                if (forceEndError) setForceEndError('');
              }}
              placeholder="Explain why this consultation is being terminated..."
              required
            />
          </div>
          {forceEndError ? (
            <p role="alert" className="text-body-sm text-error">
              {forceEndError}
            </p>
          ) : null}
        </div>
      </ConfirmDialog>
    </AdminShell>
  );
}
