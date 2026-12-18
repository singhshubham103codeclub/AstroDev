'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Badge, Button, Card, Input, MaterialIcon, Select, Textarea, useToast } from '@astrodev/ui';
import { AdminShell } from '@/components/AdminShell';
import { useAdminAuth } from '@/components/AdminProviders';
import { adminRequest, fetchSettings, saveSettings } from '@/lib/admin-api';
import type { PlatformSettingSummary, PatchPlatformSettingsRequest } from '@astrodev/types';
import { AuthHttpError, formatIstDateTime } from '@astrodev/utils';
import { patchPlatformSettingsSchema } from '@astrodev/validations';

export default function AdminSettingsPage() {
  const { user, token, isLiveBackend } = useAdminAuth();
  const [revision, setRevision] = useState(0);
  const key = ['admin-settings', user?.id];
  const live = Boolean(user && token && isLiveBackend);
  const query = useQuery({
    queryKey: key,
    enabled: live,
    queryFn: () => fetchSettings(token!),
  });

  const healthQuery = useQuery({
    queryKey: ['admin-system-health'],
    queryFn: async () => {
      const started = performance.now();
      try {
        const res = await adminRequest<{ status: string; timestamp?: string }>('/health', null);
        return {
          online: true,
          latencyMs: Math.round(performance.now() - started),
          payload: res,
        };
      } catch {
        return {
          online: false,
          latencyMs: Math.round(performance.now() - started),
          payload: null,
        };
      }
    },
  });

  return (
    <AdminShell
      title="Platform Settings & System Health"
      subtitle="Manage GST/commission parameters, free-consultation promos, maintenance banners, and API telemetry."
    >
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card className="lg:col-span-2">
          {!live ? (
            <p>Sign in as an administrator to manage platform settings.</p>
          ) : query.data ? (
            <SettingsForm
              key={`${user!.id}-${revision}`}
              initial={query.data}
              account={user!.id}
              token={token!}
              reload={async () => {
                const result = await query.refetch();
                if (result.isSuccess) setRevision((n) => n + 1);
                return result.isSuccess;
              }}
            />
          ) : query.isError ? (
            <div role="alert">
              Unable to load settings. <Button onClick={() => query.refetch()}>Retry</Button>
            </div>
          ) : (
            <p role="status">Loading platform settings…</p>
          )}
        </Card>

        <Card className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-title font-bold text-on-surface">
              Backend Health Probe
            </h2>
            <Button type="button" size="sm" variant="ghost" onClick={() => healthQuery.refetch()}>
              Retest
            </Button>
          </div>

          <div className="rounded-xl bg-surface-container-low border border-outline-variant/50 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-body-sm text-on-surface-variant">NestJS API Status</span>
              <Badge tone={healthQuery.data?.online ? 'emerald' : 'saffron'}>
                {healthQuery.isFetching
                  ? 'Probing...'
                  : healthQuery.data?.online
                    ? 'Healthy'
                    : 'Offline / Sandbox'}
              </Badge>
            </div>
            <div className="flex items-center justify-between text-body-sm">
              <span className="text-on-surface-variant">Endpoint</span>
              <span className="font-mono text-xs text-primary">/api/v1/health</span>
            </div>
            <div className="flex items-center justify-between text-body-sm">
              <span className="text-on-surface-variant">Latency</span>
              <span className="font-semibold text-on-surface">
                {healthQuery.data ? `${healthQuery.data.latencyMs} ms` : '—'}
              </span>
            </div>
          </div>

          <p className="text-xs text-on-surface-variant leading-relaxed">
            When PostgreSQL and Redis services are up, live analytics, refunds, customer pagination,
            and service CRUD execute directly against NestJS.
          </p>
        </Card>
      </div>
    </AdminShell>
  );
}

const fields = [
  'platformCommissionPercent',
  'gstPercent',
  'minRechargeInr',
  'freeTrialEnabled',
  'maintenanceMode',
  'maintenanceBanner',
] as const;

function SettingsForm({
  initial,
  account,
  token,
  reload,
}: {
  initial: PlatformSettingSummary;
  account: string;
  token: string;
  reload: () => Promise<boolean>;
}) {
  const client = useQueryClient();
  const toast = useToast();
  // Keep the version that the form actually displayed, even during background refetches.
  const [base, setBase] = useState(initial);
  const [settings, setSettings] = useState(initial);
  const [message, setMessage] = useState('');
  const mutation = useMutation({
    mutationFn: (request: PatchPlatformSettingsRequest) => saveSettings(token, request),
    onSuccess: async (saved) => {
      setSettings(saved);
      setBase(saved);
      const queryKey = ['admin-settings', account];
      client.setQueryData(queryKey, saved);
      toast.success('Platform configuration saved.');
      await client.invalidateQueries({ queryKey });
    },
    onError: (error) => setMessage(error.message),
  });
  const conflict =
    mutation.error instanceof AuthHttpError && mutation.error.code === 'SETTINGS_CONFLICT';
  const changed = fields.filter((k) => settings[k] !== base[k]);
  function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (mutation.isPending || conflict || !changed.length) return;
    const parsed = patchPlatformSettingsSchema.safeParse({
      expectedUpdatedAt: base.updatedAt,
      ...Object.fromEntries(changed.map((k) => [k, settings[k]])),
    });
    if (!parsed.success) {
      setMessage(parsed.error.issues[0]?.message ?? 'Check the settings.');
      return;
    }
    setMessage('');
    mutation.mutate(parsed.data);
  }

  return (
    <form onSubmit={handleSave}>
      <fieldset disabled={mutation.isPending} className="space-y-4">
        <h2 className="font-display text-title font-bold text-on-surface">
          Financial & Consultation Policies
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <Input
            id="platformCommissionPercent"
            label="Platform Commission (%)"
            type="number"
            required
            step={1}
            min={0}
            max={60}
            value={
              Number.isNaN(settings.platformCommissionPercent)
                ? ''
                : settings.platformCommissionPercent
            }
            onChange={(e) =>
              setSettings((s) => ({
                ...s,
                platformCommissionPercent: e.target.valueAsNumber,
              }))
            }
          />
          <Input
            id="gstPercent"
            label="GST Rate (%)"
            type="number"
            required
            step={1}
            min={0}
            max={28}
            value={Number.isNaN(settings.gstPercent) ? '' : settings.gstPercent}
            onChange={(e) => setSettings((s) => ({ ...s, gstPercent: e.target.valueAsNumber }))}
          />
          <Input
            id="minRechargeInr"
            label="Min Wallet Recharge (INR)"
            type="number"
            required
            step={1}
            min={50}
            max={5000}
            value={Number.isNaN(settings.minRechargeInr) ? '' : settings.minRechargeInr}
            onChange={(e) => setSettings((s) => ({ ...s, minRechargeInr: e.target.valueAsNumber }))}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Select
            id="freeTrialEnabled"
            label="First-Time Seeker Free Intro Trial"
            value={settings.freeTrialEnabled ? 'ENABLED' : 'DISABLED'}
            onChange={(e) =>
              setSettings((s) => ({
                ...s,
                freeTrialEnabled: e.target.value === 'ENABLED',
              }))
            }
          >
            <option value="ENABLED">Enabled (5-minute instant chat)</option>
            <option value="DISABLED">Disabled</option>
          </Select>
          <Select
            id="maintenanceMode"
            label="Maintenance Window Status"
            value={settings.maintenanceMode ? 'ACTIVE' : 'NORMAL'}
            onChange={(e) =>
              setSettings((s) => ({
                ...s,
                maintenanceMode: e.target.value === 'ACTIVE',
              }))
            }
          >
            <option value="NORMAL">Normal Production Traffic</option>
            <option value="ACTIVE">Maintenance Mode Active</option>
          </Select>
        </div>

        <Textarea
          id="maintenanceBanner"
          label="Global Notice Banner (optional)"
          value={settings.maintenanceBanner}
          onChange={(e) => setSettings((s) => ({ ...s, maintenanceBanner: e.target.value }))}
          rows={2}
          maxLength={300}
          placeholder="Scheduled Panchang ephemeris maintenance Sunday 02:00–02:30 IST..."
        />

        <p className="text-xs text-on-surface-variant">
          Last updated {formatIstDateTime(base.updatedAt)}
          {base.updatedBy && ` by ${base.updatedBy}`}
        </p>
        {message && <p role="alert">{message}</p>}
        {conflict && (
          <Button
            type="button"
            onClick={async () => {
              if (!(await reload())) setMessage('Reload failed. Try again.');
            }}
          >
            Discard edits and reload
          </Button>
        )}
        <div className="flex justify-end">
          <Button
            type="submit"
            isLoading={mutation.isPending}
            disabled={conflict || !changed.length}
          >
            <MaterialIcon name="save" className="text-[18px]" />
            Save Configuration
          </Button>
        </div>
      </fieldset>
    </form>
  );
}
