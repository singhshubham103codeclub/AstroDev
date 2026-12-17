'use client';

import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Badge, Button, Card, Input, MaterialIcon, StatCard, Textarea, useToast } from '@astrodev/ui';
import { formatInrFromPaise } from '@astrodev/utils';
import { AdminShell } from '@/components/AdminShell';
import { useAdminAuth } from '@/components/AdminProviders';
import {
  adminRequest,
  appendLocalAuditLog,
  readAdapterJson,
  SEED_ASTROLOGER,
  writeAdapterJson,
  type AdminAstrologerItem,
} from '@/lib/admin-api';

const ASTROLOGER_ADMIN_KEY = 'astrodev_admin_astrologer_override';

export default function AdminAstrologersPage() {
  const { user } = useAdminAuth();
  const toast = useToast();

  const [override, setOverride] = useState<Partial<AdminAstrologerItem>>(() =>
    readAdapterJson(ASTROLOGER_ADMIN_KEY, {}),
  );

  const primaryQuery = useQuery({
    queryKey: ['admin-primary-astrologer'],
    queryFn: async () => {
      try {
        return await adminRequest<AdminAstrologerItem>('/astrologers/primary', null);
      } catch {
        return SEED_ASTROLOGER;
      }
    },
  });

  const merged: AdminAstrologerItem = {
    ...(primaryQuery.data ?? SEED_ASTROLOGER),
    ...override,
  };

  const [form, setForm] = useState({
    displayName: merged.displayName,
    title: merged.title,
    bio: merged.bio,
    chatInr: String(Math.round(merged.chatRatePaisePerMin / 100)),
    audioInr: String(Math.round(merged.audioRatePaisePerMin / 100)),
    videoInr: String(Math.round(merged.videoRatePaisePerMin / 100)),
  });

  function handleToggleOnline() {
    const next = { ...override, isOnline: !merged.isOnline };
    setOverride(next);
    writeAdapterJson(ASTROLOGER_ADMIN_KEY, next);
    appendLocalAuditLog({
      action: 'ASTROLOGER_STATUS_OVERRIDDEN',
      entityType: 'ASTROLOGER',
      entityId: merged.id,
      afterJson: { isOnline: next.isOnline },
      actor: { fullName: user?.fullName ?? 'Admin', email: user?.email },
    });
    toast.success(`Acharya presence set to ${next.isOnline ? 'Online' : 'Offline'}.`);
  }

  function handleSaveAstrologer(e: React.FormEvent) {
    e.preventDefault();
    const chat = Math.round(Number(form.chatInr) * 100);
    const audio = Math.round(Number(form.audioInr) * 100);
    const video = Math.round(Number(form.videoInr) * 100);
    if (!form.displayName.trim() || chat <= 0 || audio <= 0 || video <= 0) {
      toast.error('Provide valid display name and positive tariffs.');
      return;
    }
    const next: Partial<AdminAstrologerItem> = {
      ...override,
      displayName: form.displayName.trim(),
      title: form.title.trim(),
      bio: form.bio.trim(),
      chatRatePaisePerMin: chat,
      audioRatePaisePerMin: audio,
      videoRatePaisePerMin: video,
    };
    setOverride(next);
    writeAdapterJson(ASTROLOGER_ADMIN_KEY, next);
    appendLocalAuditLog({
      action: 'ASTROLOGER_PROFILE_UPDATED',
      entityType: 'ASTROLOGER',
      entityId: merged.id,
      afterJson: next,
      actor: { fullName: user?.fullName ?? 'Admin', email: user?.email },
    });
    toast.success('Acharya configuration updated (admin override adapter).');
  }

  return (
    <AdminShell
      title="Astrologer Profile & Operations"
      subtitle="Single-astrologer platform governance for Acharya Dev Sharma: lineage verification, live presence, and rate cards."
    >
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          label="Live Status"
          value={merged.isOnline ? 'Online' : 'Offline'}
          subtitle="Instant Queue availability"
          icon="sensors"
          tone={merged.isOnline ? 'emerald' : 'neutral'}
        />
        <StatCard
          label="Average Rating"
          value={merged.ratingAvg > 0 ? `${merged.ratingAvg.toFixed(1)} ★` : 'Unrated'}
          subtitle="Verified seeker reviews"
          icon="star"
          tone="gold"
        />
        <StatCard
          label="Total Consultations"
          value={merged.totalConsultations.toLocaleString('en-IN')}
          subtitle={`${merged.experienceYears}+ years practice`}
          icon="workspace_premium"
          tone="saffron"
        />
        <StatCard
          label="Video / Audio / Chat"
          value={`${formatInrFromPaise(merged.videoRatePaisePerMin)}/m`}
          subtitle={`Audio ${formatInrFromPaise(merged.audioRatePaisePerMin)} • Chat ${formatInrFromPaise(merged.chatRatePaisePerMin)}`}
          icon="payments"
          tone="gold"
        />
      </section>

      <Card className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Badge tone="emerald">Kashi Parishad Verified</Badge>
            <Badge tone={merged.isOnline ? 'emerald' : 'neutral'}>
              {merged.isOnline ? 'Accepting Instant Consultations' : 'Scheduled Slots Only'}
            </Badge>
          </div>
          <Button type="button" variant="outline" size="sm" onClick={handleToggleOnline}>
            <MaterialIcon name="power_settings_new" className="text-[16px]" />
            Toggle Online State
          </Button>
        </div>

        <form onSubmit={handleSaveAstrologer} className="space-y-4 pt-2 border-t border-outline-variant/40">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Input
              label="Astrologer Display Name"
              value={form.displayName}
              onChange={(e) => setForm((p) => ({ ...p, displayName: e.target.value }))}
              required
            />
            <Input
              label="Sansthan Title"
              value={form.title}
              onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
              required
            />
          </div>

          <Textarea
            label="Public Lineage Bio"
            value={form.bio}
            onChange={(e) => setForm((p) => ({ ...p, bio: e.target.value }))}
            rows={3}
          />

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Input
              label="Chat Rate (₹ / min)"
              type="number"
              min={1}
              value={form.chatInr}
              onChange={(e) => setForm((p) => ({ ...p, chatInr: e.target.value }))}
              required
            />
            <Input
              label="Audio Rate (₹ / min)"
              type="number"
              min={1}
              value={form.audioInr}
              onChange={(e) => setForm((p) => ({ ...p, audioInr: e.target.value }))}
              required
            />
            <Input
              label="Video Rate (₹ / min)"
              type="number"
              min={1}
              value={form.videoInr}
              onChange={(e) => setForm((p) => ({ ...p, videoInr: e.target.value }))}
              required
            />
          </div>

          <div className="flex flex-wrap justify-between items-center gap-3">
            <span className="text-xs text-on-surface-variant">
              Languages: {merged.languages.join(', ')} • Specializations: {merged.specializations.join(', ')}
            </span>
            <Button type="submit">
              <MaterialIcon name="save" className="text-[18px]" />
              Save Astrologer Governance Settings
            </Button>
          </div>
        </form>
      </Card>
    </AdminShell>
  );
}
