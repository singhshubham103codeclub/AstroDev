'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AstrologerVerificationStatus,
  type AdminAstrologerUpdateRequest,
  type AstrologerProfileSummary,
} from '@astrodev/types';
import { adminUpdateAstrologerSchema } from '@astrodev/validations';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  ErrorState,
  Input,
  MaterialIcon,
  Select,
  SkeletonCard,
  StatCard,
  Textarea,
  useToast,
} from '@astrodev/ui';
import { formatInrFromPaise } from '@astrodev/utils';
import { AdminShell } from '@/components/AdminShell';
import { useAdminAuth } from '@/components/AdminProviders';
import {
  appendLocalAuditLog,
  fetchPrimaryAstrologer,
  readAdapterJson,
  SEED_ASTROLOGER,
  updateAdminAstrologer,
  writeAdapterJson,
  type AdminAstrologerItem,
} from '@/lib/admin-api';

const ASTROLOGER_ADMIN_KEY = 'astrodev_admin_astrologer_override';

interface AstrologerFormState {
  displayName: string;
  title: string;
  lineage: string;
  bio: string;
  experienceYears: string;
  languagesText: string;
  specializationsText: string;
  chatInr: string;
  audioInr: string;
  videoInr: string;
}

interface PendingConfirmation {
  title: string;
  description: string;
  danger?: boolean;
  confirmLabel?: string;
  patch: AdminAstrologerUpdateRequest;
  summaryRows: Array<{ label: string; before: string; after: string }>;
  source: 'presence' | 'verification' | 'pricing';
  successMessage: string;
}

function paiseToInrInput(paise: number): string {
  const rupees = Math.trunc(paise / 100);
  const rem = Math.abs(paise % 100);
  return rem === 0 ? String(rupees) : `${rupees}.${String(rem).padStart(2, '0')}`;
}

function parseInrToPaise(raw: string): number | null {
  const trimmed = raw.trim();
  if (!/^\d+(?:\.\d{1,2})?$/.test(trimmed)) return null;
  const [whole = '0', frac = ''] = trimmed.split('.');
  const paise = Number(whole) * 100 + Number(frac.padEnd(2, '0'));
  return Number.isSafeInteger(paise) ? paise : null;
}

function parseListInput(raw: string): string[] {
  return raw
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

function arraysEqual(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((val, idx) => val === b[idx]);
}

function toFormState(astrologer: AdminAstrologerItem): AstrologerFormState {
  return {
    displayName: astrologer.displayName,
    title: astrologer.title,
    lineage: astrologer.lineage,
    bio: astrologer.bio,
    experienceYears: String(astrologer.experienceYears),
    languagesText: astrologer.languages.join(', '),
    specializationsText: astrologer.specializations.join(', '),
    chatInr: paiseToInrInput(astrologer.chatRatePaisePerMin),
    audioInr: paiseToInrInput(astrologer.audioRatePaisePerMin),
    videoInr: paiseToInrInput(astrologer.videoRatePaisePerMin),
  };
}

function computeFormDiff(
  base: AdminAstrologerItem,
  form: AstrologerFormState,
): {
  patch: AdminAstrologerUpdateRequest;
  hasPriceChange: boolean;
  error: string | null;
} {
  const patch: AdminAstrologerUpdateRequest = {};

  const displayName = form.displayName.trim();
  if (displayName !== base.displayName) patch.displayName = displayName;

  const title = form.title.trim();
  if (title !== base.title) patch.title = title;

  const lineage = form.lineage.trim();
  if (lineage !== base.lineage) patch.lineage = lineage;

  const bio = form.bio.trim();
  if (bio !== base.bio) patch.bio = bio;

  const expTrimmed = form.experienceYears.trim();
  const expNum = Number(expTrimmed);
  if (!expTrimmed || !/^\d+$/.test(expTrimmed) || !Number.isSafeInteger(expNum)) {
    return {
      patch,
      hasPriceChange: false,
      error: 'Experience years must be a whole number between 1 and 80.',
    };
  }
  if (expNum !== base.experienceYears) patch.experienceYears = expNum;

  const languages = parseListInput(form.languagesText);
  if (!arraysEqual(languages, base.languages)) patch.languages = languages;

  const specializations = parseListInput(form.specializationsText);
  if (!arraysEqual(specializations, base.specializations)) patch.specializations = specializations;

  const chatPaise = parseInrToPaise(form.chatInr);
  const audioPaise = parseInrToPaise(form.audioInr);
  const videoPaise = parseInrToPaise(form.videoInr);

  if (chatPaise === null) {
    return {
      patch,
      hasPriceChange: false,
      error: 'Enter a valid chat rate in INR (up to 2 decimal places).',
    };
  }
  if (audioPaise === null) {
    return {
      patch,
      hasPriceChange: false,
      error: 'Enter a valid audio rate in INR (up to 2 decimal places).',
    };
  }
  if (videoPaise === null) {
    return {
      patch,
      hasPriceChange: false,
      error: 'Enter a valid video rate in INR (up to 2 decimal places).',
    };
  }

  let hasPriceChange = false;
  if (chatPaise !== base.chatRatePaisePerMin) {
    patch.chatRatePaisePerMin = chatPaise;
    hasPriceChange = true;
  }
  if (audioPaise !== base.audioRatePaisePerMin) {
    patch.audioRatePaisePerMin = audioPaise;
    hasPriceChange = true;
  }
  if (videoPaise !== base.videoRatePaisePerMin) {
    patch.videoRatePaisePerMin = videoPaise;
    hasPriceChange = true;
  }

  return { patch, hasPriceChange, error: null };
}

function isFormDirty(base: AdminAstrologerItem, form: AstrologerFormState): boolean {
  if (form.displayName.trim() !== base.displayName) return true;
  if (form.title.trim() !== base.title) return true;
  if (form.lineage.trim() !== base.lineage) return true;
  if (form.bio.trim() !== base.bio) return true;
  if (form.experienceYears.trim() !== String(base.experienceYears)) return true;
  if (!arraysEqual(parseListInput(form.languagesText), base.languages)) return true;
  if (!arraysEqual(parseListInput(form.specializationsText), base.specializations)) return true;
  if (parseInrToPaise(form.chatInr) !== base.chatRatePaisePerMin) return true;
  if (parseInrToPaise(form.audioInr) !== base.audioRatePaisePerMin) return true;
  if (parseInrToPaise(form.videoInr) !== base.videoRatePaisePerMin) return true;
  return false;
}

export default function AdminAstrologersPage() {
  const { user, previewMode, isLiveBackend } = useAdminAuth();

  if (!previewMode && !isLiveBackend) {
    return (
      <AdminShell
        title="Astrologer Profile & Operations"
        subtitle="Single-astrologer platform governance for Acharya Dev Sharma: lineage verification, live presence, and rate cards."
      >
        {null}
      </AdminShell>
    );
  }

  if (previewMode) {
    return <PreviewAstrologerGovernance key="preview" />;
  }

  return <LiveAstrologerGovernance key={user?.id ?? 'live'} />;
}

function LiveAstrologerGovernance() {
  const { user, token } = useAdminAuth();
  const queryKey = ['admin-primary-astrologer', user?.id];

  const primaryQuery = useQuery({
    queryKey,
    enabled: Boolean(token),
    queryFn: () => fetchPrimaryAstrologer(token!),
    retry: 1,
  });

  if (primaryQuery.isError) {
    return (
      <AdminShell
        title="Astrologer Profile & Operations"
        subtitle="Single-astrologer platform governance for Acharya Dev Sharma: lineage verification, live presence, and rate cards."
      >
        <ErrorState
          title="Unable to load astrologer profile"
          description={
            primaryQuery.error instanceof Error
              ? primaryQuery.error.message
              : 'Please verify your connection and try again.'
          }
          onRetry={() => primaryQuery.refetch()}
        />
      </AdminShell>
    );
  }

  if (primaryQuery.isLoading || !primaryQuery.data) {
    return (
      <AdminShell
        title="Astrologer Profile & Operations"
        subtitle="Single-astrologer platform governance for Acharya Dev Sharma: lineage verification, live presence, and rate cards."
      >
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
        </section>
        <SkeletonCard />
      </AdminShell>
    );
  }

  return (
    <AstrologerGovernanceWorkspace
      initial={primaryQuery.data}
      mode="live"
      token={token!}
      userId={user?.id}
    />
  );
}

function PreviewAstrologerGovernance() {
  const { user } = useAdminAuth();
  const [override, setOverride] = useState<Partial<AdminAstrologerItem>>(() =>
    readAdapterJson(ASTROLOGER_ADMIN_KEY, {}),
  );

  const initial: AdminAstrologerItem = {
    ...SEED_ASTROLOGER,
    ...override,
  };

  return (
    <AstrologerGovernanceWorkspace
      initial={initial}
      mode="preview"
      userId={user?.id}
      actorName={user?.fullName ?? 'Admin'}
      actorEmail={user?.email}
      onPreviewSave={(patch, before) => {
        const nextOverride: Partial<AdminAstrologerItem> = { ...override, ...patch };
        setOverride(nextOverride);
        writeAdapterJson(ASTROLOGER_ADMIN_KEY, nextOverride);
        appendLocalAuditLog({
          action: 'ASTROLOGER_UPDATED',
          entityType: 'ASTROLOGER',
          entityId: before.id,
          beforeJson: before,
          afterJson: patch,
          actor: { fullName: user?.fullName ?? 'Admin', email: user?.email },
        });
        return { ...before, ...patch };
      }}
    />
  );
}

interface WorkspaceProps {
  initial: AdminAstrologerItem;
  mode: 'live' | 'preview';
  token?: string;
  userId?: string;
  actorName?: string;
  actorEmail?: string;
  onPreviewSave?: (
    patch: AdminAstrologerUpdateRequest,
    before: AdminAstrologerItem,
  ) => AdminAstrologerItem;
}

function AstrologerGovernanceWorkspace({
  initial,
  mode,
  token,
  userId,
  onPreviewSave,
}: WorkspaceProps) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const queryKey = useMemo(() => ['admin-primary-astrologer', userId], [userId]);

  const [base, setBase] = useState<AdminAstrologerItem>(initial);
  const [form, setForm] = useState<AstrologerFormState>(() => toFormState(initial));
  const [error, setError] = useState('');
  const [confirmState, setConfirmState] = useState<PendingConfirmation | null>(null);
  const [confirmError, setConfirmError] = useState('');
  const submitting = useRef(false);

  const dirty = useMemo(() => isFormDirty(base, form), [base, form]);

  useEffect(() => {
    if (!dirty && mode === 'live') {
      setBase(initial);
      setForm(toFormState(initial));
    }
  }, [initial, dirty, mode]);

  useEffect(() => {
    if (!dirty) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [dirty]);

  const applySavedState = (
    updated: AdminAstrologerItem,
    patch: AdminAstrologerUpdateRequest,
    source: 'presence' | 'verification' | 'pricing' | 'profile',
  ) => {
    if (source === 'presence' || source === 'verification') {
      // Preserve any unsaved text/rate edits while syncing the committed status field.
      setBase((prev) => ({
        ...prev,
        isOnline: updated.isOnline,
        verifiedStatus: updated.verifiedStatus,
      }));
      if (!dirty) {
        setBase(updated);
        setForm(toFormState(updated));
      }
      return;
    }

    setBase(updated);
    setForm(toFormState(updated));
    void patch;
  };

  const mutation = useMutation({
    mutationFn: async ({
      patch,
    }: {
      patch: AdminAstrologerUpdateRequest;
      source: 'presence' | 'verification' | 'pricing' | 'profile';
      successMessage: string;
    }): Promise<AstrologerProfileSummary> => {
      return updateAdminAstrologer(token!, base.id, patch);
    },
    retry: false,
    onSuccess: async (saved, variables) => {
      const normalized: AdminAstrologerItem = {
        ...base,
        ...saved,
        verifiedStatus: saved.verifiedStatus,
      };
      await queryClient.cancelQueries({ queryKey });
      queryClient.setQueryData<AdminAstrologerItem>(queryKey, normalized);
      applySavedState(normalized, variables.patch, variables.source);
      setConfirmState(null);
      setConfirmError('');
      setError('');
      toast.success(variables.successMessage);
      await queryClient.invalidateQueries({ queryKey: ['admin-primary-astrologer'] });
    },
    onError: (err, variables) => {
      const message = err instanceof Error ? err.message : 'Unable to save astrologer settings.';
      if (variables.source === 'profile') {
        setError(message);
      } else {
        setConfirmError(message);
      }
      toast.error(message);
    },
    onSettled: () => {
      submitting.current = false;
    },
  });

  function executePatch(
    patch: AdminAstrologerUpdateRequest,
    source: 'presence' | 'verification' | 'pricing' | 'profile',
    successMessage: string,
  ) {
    if (submitting.current || mutation.isPending) return;

    const parsed = adminUpdateAstrologerSchema.safeParse(patch);
    if (!parsed.success) {
      const message = parsed.error.issues[0]?.message ?? 'Please check the entered values.';
      if (source === 'profile') {
        setError(message);
      } else {
        setConfirmError(message);
      }
      toast.error(message);
      return;
    }

    setError('');
    setConfirmError('');

    if (mode === 'preview' && onPreviewSave) {
      const updated = onPreviewSave(parsed.data, base);
      applySavedState(updated, parsed.data, source);
      setConfirmState(null);
      toast.success(`${successMessage} (preview mode)`);
      return;
    }

    submitting.current = true;
    mutation.mutate({ patch: parsed.data, source, successMessage });
  }

  function handleRequestToggleOnline() {
    if (mutation.isPending || submitting.current) return;
    const nextOnline = !base.isOnline;
    setConfirmError('');
    setConfirmState({
      title: nextOnline ? 'Set Astrologer Online?' : 'Set Astrologer Offline?',
      description: nextOnline
        ? 'Turning presence online enables instant consultation bookings immediately.'
        : 'Turning presence offline stops new instant bookings. Scheduled bookings and active consultations remain unaffected.',
      danger: !nextOnline,
      confirmLabel: nextOnline ? 'Set Online' : 'Set Offline',
      patch: { isOnline: nextOnline },
      summaryRows: [
        {
          label: 'Live Presence',
          before: base.isOnline ? 'Online' : 'Offline',
          after: nextOnline ? 'Online' : 'Offline',
        },
      ],
      source: 'presence',
      successMessage: `Astrologer presence set to ${nextOnline ? 'Online' : 'Offline'}.`,
    });
  }

  function handleRequestVerificationChange(nextStatus: AstrologerVerificationStatus) {
    if (mutation.isPending || submitting.current || nextStatus === base.verifiedStatus) return;
    setConfirmError('');
    setConfirmState({
      title:
        nextStatus === AstrologerVerificationStatus.REVIEW
          ? 'Move Astrologer to Under Review?'
          : 'Mark Astrologer as Verified?',
      description:
        nextStatus === AstrologerVerificationStatus.REVIEW
          ? 'Moving to REVIEW blocks new bookings and reschedules until re-verified. Existing confirmed bookings and active consultations stay unchanged.'
          : 'Marking as VERIFIED enables new instant and scheduled bookings according to availability.',
      danger: nextStatus === AstrologerVerificationStatus.REVIEW,
      confirmLabel:
        nextStatus === AstrologerVerificationStatus.REVIEW ? 'Move to Review' : 'Verify Astrologer',
      patch: { verifiedStatus: nextStatus },
      summaryRows: [
        {
          label: 'Verification Status',
          before: base.verifiedStatus,
          after: nextStatus,
        },
      ],
      source: 'verification',
      successMessage: `Astrologer verification status set to ${nextStatus}.`,
    });
  }

  function handleSaveAstrologer(e: React.FormEvent) {
    e.preventDefault();
    if (mutation.isPending || submitting.current) return;

    const { patch, hasPriceChange, error: diffError } = computeFormDiff(base, form);
    if (diffError) {
      setError(diffError);
      return;
    }

    if (Object.keys(patch).length === 0) {
      setError('');
      return;
    }

    const parsed = adminUpdateAstrologerSchema.safeParse(patch);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Please review the highlighted fields.');
      return;
    }

    setError('');

    if (hasPriceChange) {
      const summaryRows: PendingConfirmation['summaryRows'] = [];
      if (parsed.data.chatRatePaisePerMin !== undefined) {
        summaryRows.push({
          label: 'Chat Rate / min',
          before: formatInrFromPaise(base.chatRatePaisePerMin),
          after: formatInrFromPaise(parsed.data.chatRatePaisePerMin),
        });
      }
      if (parsed.data.audioRatePaisePerMin !== undefined) {
        summaryRows.push({
          label: 'Audio Rate / min',
          before: formatInrFromPaise(base.audioRatePaisePerMin),
          after: formatInrFromPaise(parsed.data.audioRatePaisePerMin),
        });
      }
      if (parsed.data.videoRatePaisePerMin !== undefined) {
        summaryRows.push({
          label: 'Video Rate / min',
          before: formatInrFromPaise(base.videoRatePaisePerMin),
          after: formatInrFromPaise(parsed.data.videoRatePaisePerMin),
        });
      }

      setConfirmError('');
      setConfirmState({
        title: 'Confirm Tariff & Profile Update?',
        description:
          'Updated per-minute rates apply to new bookings only. Existing confirmed bookings, paid consultations, and payout records remain unchanged.',
        confirmLabel: 'Confirm Update',
        patch: parsed.data,
        summaryRows,
        source: 'pricing',
        successMessage: 'Astrologer configuration and pricing updated.',
      });
      return;
    }

    executePatch(parsed.data, 'profile', 'Astrologer profile updated.');
  }

  function handleDiscard() {
    if (mutation.isPending) return;
    setForm(toFormState(base));
    setError('');
  }

  return (
    <AdminShell
      title="Astrologer Profile & Operations"
      subtitle="Single-astrologer platform governance for Acharya Dev Sharma: lineage verification, live presence, and rate cards."
    >
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          label="Live Status"
          value={base.isOnline ? 'Online' : 'Offline'}
          subtitle="Instant Queue availability"
          icon="sensors"
          tone={base.isOnline ? 'emerald' : 'neutral'}
        />
        <StatCard
          label="Average Rating"
          value={base.ratingAvg > 0 ? `${base.ratingAvg.toFixed(1)} ★` : 'Unrated'}
          subtitle="Verified seeker reviews"
          icon="star"
          tone="gold"
        />
        <StatCard
          label="Total Consultations"
          value={base.totalConsultations.toLocaleString('en-IN')}
          subtitle={`${base.experienceYears}+ years practice`}
          icon="workspace_premium"
          tone="saffron"
        />
        <StatCard
          label="Video / Audio / Chat"
          value={`${formatInrFromPaise(base.videoRatePaisePerMin)}/m`}
          subtitle={`Audio ${formatInrFromPaise(base.audioRatePaisePerMin)} • Chat ${formatInrFromPaise(base.chatRatePaisePerMin)}`}
          icon="payments"
          tone="gold"
        />
      </section>

      <Card className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <Badge
              tone={base.verifiedStatus === AstrologerVerificationStatus.VERIFIED ? 'emerald' : 'gold'}
            >
              {base.verifiedStatus === AstrologerVerificationStatus.VERIFIED
                ? 'Kashi Parishad Verified'
                : 'Under Review'}
            </Badge>
            <Badge tone={base.isOnline ? 'emerald' : 'neutral'}>
              {base.isOnline ? 'Accepting Instant Consultations' : 'Scheduled Slots Only'}
            </Badge>
            {mode === 'preview' ? <Badge tone="saffron">Preview Mode</Badge> : null}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="w-44">
              <Select
                aria-label="Verification Status"
                value={base.verifiedStatus}
                disabled={mutation.isPending}
                onChange={(e) =>
                  handleRequestVerificationChange(e.target.value as AstrologerVerificationStatus)
                }
                className="h-9 text-sm"
              >
                <option value={AstrologerVerificationStatus.VERIFIED}>Verified</option>
                <option value={AstrologerVerificationStatus.REVIEW}>Under Review</option>
              </Select>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={mutation.isPending}
              onClick={handleRequestToggleOnline}
            >
              <MaterialIcon name="power_settings_new" className="text-[16px]" />
              {base.isOnline ? 'Set Offline' : 'Set Online'}
            </Button>
          </div>
        </div>

        <form
          onSubmit={handleSaveAstrologer}
          className="space-y-4 pt-2 border-t border-outline-variant/40"
        >
          <fieldset disabled={mutation.isPending} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Input
                id="displayName"
                label="Astrologer Display Name"
                value={form.displayName}
                onChange={(e) => setForm((p) => ({ ...p, displayName: e.target.value }))}
                minLength={2}
                maxLength={120}
                required
              />
              <Input
                id="title"
                label="Sansthan Title"
                value={form.title}
                onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
                minLength={2}
                maxLength={180}
                required
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Input
                id="lineage"
                label="Vedic Lineage"
                value={form.lineage}
                onChange={(e) => setForm((p) => ({ ...p, lineage: e.target.value }))}
                minLength={2}
                maxLength={200}
                required
              />
              <Input
                id="experienceYears"
                label="Experience (Years)"
                type="number"
                step={1}
                min={1}
                max={80}
                value={form.experienceYears}
                onChange={(e) => setForm((p) => ({ ...p, experienceYears: e.target.value }))}
                required
              />
            </div>

            <Textarea
              id="bio"
              label="Public Lineage Bio"
              value={form.bio}
              onChange={(e) => setForm((p) => ({ ...p, bio: e.target.value }))}
              rows={3}
              minLength={10}
              maxLength={2000}
              required
            />

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Input
                id="languages"
                label="Languages (comma-separated)"
                value={form.languagesText}
                onChange={(e) => setForm((p) => ({ ...p, languagesText: e.target.value }))}
                hint="1–15 items, each 2–50 characters."
                required
              />
              <Input
                id="specializations"
                label="Specializations (comma-separated)"
                value={form.specializationsText}
                onChange={(e) => setForm((p) => ({ ...p, specializationsText: e.target.value }))}
                hint="1–15 items, each 2–80 characters."
                required
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <Input
                id="chatRateInr"
                label="Chat Rate (₹ / min)"
                type="number"
                step="0.01"
                min="1"
                max="1000"
                value={form.chatInr}
                onChange={(e) => setForm((p) => ({ ...p, chatInr: e.target.value }))}
                required
              />
              <Input
                id="audioRateInr"
                label="Audio Rate (₹ / min)"
                type="number"
                step="0.01"
                min="1"
                max="1000"
                value={form.audioInr}
                onChange={(e) => setForm((p) => ({ ...p, audioInr: e.target.value }))}
                required
              />
              <Input
                id="videoRateInr"
                label="Video Rate (₹ / min)"
                type="number"
                step="0.01"
                min="1"
                max="1000"
                value={form.videoInr}
                onChange={(e) => setForm((p) => ({ ...p, videoInr: e.target.value }))}
                required
              />
            </div>

            {error ? (
              <p role="alert" className="text-body-sm text-error">
                {error}
              </p>
            ) : null}

            <div className="flex flex-wrap justify-between items-center gap-3">
              <div className="flex flex-wrap items-center gap-2 text-xs text-on-surface-variant">
                <span>
                  Languages: {base.languages.join(', ')} • Specializations:{' '}
                  {base.specializations.join(', ')}
                </span>
                {dirty ? <Badge tone="saffron">Unsaved Changes</Badge> : null}
              </div>

              <div className="flex items-center gap-2">
                {dirty ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={mutation.isPending}
                    onClick={handleDiscard}
                  >
                    Discard Changes
                  </Button>
                ) : null}
                <Button type="submit" isLoading={mutation.isPending} disabled={!dirty || mutation.isPending}>
                  <MaterialIcon name="save" className="text-[18px]" />
                  Save Astrologer Governance Settings
                </Button>
              </div>
            </div>
          </fieldset>
        </form>
      </Card>

      <ConfirmDialog
        open={Boolean(confirmState)}
        onClose={() => {
          if (!submitting.current && !mutation.isPending) {
            setConfirmState(null);
            setConfirmError('');
          }
        }}
        onConfirm={() => {
          if (confirmState) {
            executePatch(confirmState.patch, confirmState.source, confirmState.successMessage);
          }
        }}
        isLoading={mutation.isPending}
        danger={confirmState?.danger}
        confirmLabel={confirmState?.confirmLabel}
        title={confirmState?.title ?? ''}
        description={confirmState?.description ?? ''}
      >
        {confirmState ? (
          <div className="space-y-2 rounded-lg bg-surface-container-low border border-outline-variant/50 p-3 text-body-sm">
            {confirmState.summaryRows.map((row) => (
              <div key={row.label} className="flex items-center justify-between gap-2">
                <span className="text-on-surface-variant">{row.label}</span>
                <span className="font-semibold text-on-surface">
                  {row.before} → {row.after}
                </span>
              </div>
            ))}
          </div>
        ) : null}
        {confirmError ? (
          <p role="alert" className="text-body-sm text-error">
            {confirmError}
          </p>
        ) : null}
      </ConfirmDialog>
    </AdminShell>
  );
}
