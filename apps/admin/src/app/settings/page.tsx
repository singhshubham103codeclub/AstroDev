'use client';

import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Badge, Button, Card, Input, MaterialIcon, Select, Textarea, useToast } from '@astrodev/ui';
import { AdminShell } from '@/components/AdminShell';
import { useAdminAuth } from '@/components/AdminProviders';
import {
  adminRequest,
  appendLocalAuditLog,
  DEFAULT_PLATFORM_SETTINGS,
  readAdapterJson,
  writeAdapterJson,
  type PlatformSettings,
} from '@/lib/admin-api';

const SETTINGS_KEY = 'astrodev_admin_platform_settings';

export default function AdminSettingsPage() {
  const { user } = useAdminAuth();
  const toast = useToast();

  const [settings, setSettings] = useState<PlatformSettings>(() =>
    readAdapterJson(SETTINGS_KEY, DEFAULT_PLATFORM_SETTINGS),
  );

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

  function handleSave(e: React.FormEvent) {
    e.preventDefault();
    writeAdapterJson(SETTINGS_KEY, settings);
    appendLocalAuditLog({
      action: 'PLATFORM_SETTINGS_UPDATED',
      entityType: 'SETTINGS',
      entityId: 'global',
      afterJson: settings,
      actor: { fullName: user?.fullName ?? 'Admin', email: user?.email },
    });
    toast.success('Platform configuration saved (governance settings adapter).');
  }

  return (
    <AdminShell
      title="Platform Settings & System Health"
      subtitle="Manage GST/commission parameters, free-consultation promos, maintenance banners, and API telemetry."
    >
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card className="lg:col-span-2">
          <form onSubmit={handleSave} className="space-y-4">
            <h2 className="font-display text-title font-bold text-on-surface">
              Financial & Consultation Policies
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <Input
                label="Platform Commission (%)"
                type="number"
                min={0}
                max={60}
                value={settings.platformCommissionPercent}
                onChange={(e) =>
                  setSettings((s) => ({
                    ...s,
                    platformCommissionPercent: Number(e.target.value),
                  }))
                }
              />
              <Input
                label="GST Rate (%)"
                type="number"
                min={0}
                max={28}
                value={settings.gstPercent}
                onChange={(e) =>
                  setSettings((s) => ({ ...s, gstPercent: Number(e.target.value) }))
                }
              />
              <Input
                label="Min Wallet Recharge (INR)"
                type="number"
                min={99}
                value={settings.minRechargeInr}
                onChange={(e) =>
                  setSettings((s) => ({ ...s, minRechargeInr: Number(e.target.value) }))
                }
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Select
                label="First-Time Seeker Free Intro Trial"
                value={settings.freeTrialEnabled ? 'ENABLED' : 'DISABLED'}
                onChange={(e) =>
                  setSettings((s) => ({
                    ...s,
                    freeTrialEnabled: e.target.value === 'ENABLED',
                  }))
                }
              >
                <option value="ENABLED">Enabled (2-Min Free Trial CTA)</option>
                <option value="DISABLED">Disabled</option>
              </Select>
              <Select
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
                <option value="ACTIVE">Maintenance Banner Active</option>
              </Select>
            </div>

            <Textarea
              label="Global Notice Banner (optional)"
              value={settings.maintenanceBanner}
              onChange={(e) =>
                setSettings((s) => ({ ...s, maintenanceBanner: e.target.value }))
              }
              rows={2}
              placeholder="Scheduled Panchang ephemeris maintenance Sunday 02:00–02:30 IST..."
            />

            <div className="flex justify-end">
              <Button type="submit">
                <MaterialIcon name="save" className="text-[18px]" />
                Save Configuration
              </Button>
            </div>
          </form>
        </Card>

        <Card className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-title font-bold text-on-surface">
              Backend Health Probe
            </h2>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => healthQuery.refetch()}
            >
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
            When PostgreSQL and Redis services are up, live analytics, refunds, customer pagination, and service CRUD execute directly against NestJS.
          </p>
        </Card>
      </div>
    </AdminShell>
  );
}
