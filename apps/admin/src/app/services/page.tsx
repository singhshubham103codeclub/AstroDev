'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Badge,
  Button,
  Input,
  MaterialIcon,
  Modal,
  Select,
  SkeletonCard,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
  Textarea,
  useToast,
} from '@astrodev/ui';
import { ServiceCategory } from '@astrodev/types';
import { formatInrFromPaise } from '@astrodev/utils';
import { AdminShell } from '@/components/AdminShell';
import { useAdminAuth } from '@/components/AdminProviders';
import {
  adminRequest,
  appendLocalAuditLog,
  readAdapterJson,
  SEED_SERVICES,
  writeAdapterJson,
  type AdminServiceItem,
} from '@/lib/admin-api';

const LOCAL_SERVICES_KEY = 'astrodev_admin_services_cache';

export default function AdminServicesPage() {
  const { token, user, isLiveBackend } = useAdminAuth();
  const toast = useToast();
  const queryClient = useQueryClient();

  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({
    slug: '',
    name: '',
    category: ServiceCategory.CONSULTATION as string,
    description: '',
    durationMinutes: '15',
    priceInr: '499',
    ratePerMinInr: '31',
  });

  const servicesQuery = useQuery({
    queryKey: ['admin-services', isLiveBackend],
    queryFn: async () => {
      try {
        const rows = await adminRequest<AdminServiceItem[]>('/services', token);
        return rows.length > 0 ? rows : SEED_SERVICES;
      } catch {
        return readAdapterJson<AdminServiceItem[]>(LOCAL_SERVICES_KEY, SEED_SERVICES);
      }
    },
  });

  const services = servicesQuery.data ?? SEED_SERVICES;

  const upsertMutation = useMutation({
    mutationFn: async () => {
      const pricePaise = Math.round(Number(form.priceInr) * 100);
      const ratePerMinPaise = form.ratePerMinInr.trim()
        ? Math.round(Number(form.ratePerMinInr) * 100)
        : undefined;
      const payload = {
        slug: form.slug.trim().toLowerCase(),
        name: form.name.trim(),
        category: form.category,
        description: form.description.trim(),
        durationMinutes: Number(form.durationMinutes),
        pricePaise,
        ratePerMinPaise,
      };
      if (isLiveBackend && token) {
        return adminRequest<AdminServiceItem>('/admin/services', token, {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
      const next: AdminServiceItem = {
        id: `svc-${Date.now()}`,
        ...payload,
        ratePerMinPaise: ratePerMinPaise ?? null,
        isActive: true,
      };
      const existing = readAdapterJson<AdminServiceItem[]>(LOCAL_SERVICES_KEY, SEED_SERVICES);
      const filtered = existing.filter((s) => s.slug !== next.slug);
      writeAdapterJson(LOCAL_SERVICES_KEY, [next, ...filtered]);
      appendLocalAuditLog({
        action: 'SERVICE_UPSERTED',
        entityType: 'SERVICE',
        entityId: next.id,
        afterJson: next,
        actor: { fullName: user?.fullName ?? 'Admin', email: user?.email },
      });
      return next;
    },
    onSuccess: () => {
      setModalOpen(false);
      queryClient.invalidateQueries({ queryKey: ['admin-services'] });
      toast.success('Service saved to Sansthan catalog.');
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : 'Unable to save service.');
    },
  });

  const toggleMutation = useMutation({
    mutationFn: async (service: AdminServiceItem) => {
      if (isLiveBackend && token) {
        return adminRequest<AdminServiceItem>(`/admin/services/${service.id}/toggle`, token, {
          method: 'PATCH',
        });
      }
      const existing = readAdapterJson<AdminServiceItem[]>(LOCAL_SERVICES_KEY, SEED_SERVICES);
      const updated = existing.map((s) =>
        s.id === service.id ? { ...s, isActive: !s.isActive } : s,
      );
      writeAdapterJson(LOCAL_SERVICES_KEY, updated);
      appendLocalAuditLog({
        action: 'SERVICE_TOGGLED',
        entityType: 'SERVICE',
        entityId: service.id,
        beforeJson: { isActive: service.isActive },
        afterJson: { isActive: !service.isActive },
        actor: { fullName: user?.fullName ?? 'Admin', email: user?.email },
      });
      return updated;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-services'] });
      toast.success('Service active status updated.');
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : 'Unable to toggle service.');
    },
  });

  function openCreateModal() {
    setForm({
      slug: '',
      name: '',
      category: ServiceCategory.CONSULTATION,
      description: '',
      durationMinutes: '30',
      priceInr: '999',
      ratePerMinInr: '',
    });
    setModalOpen(true);
  }

  function openEditModal(svc: AdminServiceItem) {
    setForm({
      slug: svc.slug,
      name: svc.name,
      category: svc.category,
      description: svc.description,
      durationMinutes: String(svc.durationMinutes),
      priceInr: String(Math.round(svc.pricePaise / 100)),
      ratePerMinInr: svc.ratePerMinPaise ? String(Math.round(svc.ratePerMinPaise / 100)) : '',
    });
    setModalOpen(true);
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!/^[a-z0-9-]+$/.test(form.slug.trim().toLowerCase())) {
      toast.error('Slug must use lowercase letters, numbers, and hyphens only.');
      return;
    }
    if (!form.name.trim() || Number(form.priceInr) <= 0 || Number(form.durationMinutes) <= 0) {
      toast.error('Fill all service fields with valid values.');
      return;
    }
    upsertMutation.mutate();
  }

  return (
    <AdminShell
      title="Services & Pricing Catalog"
      subtitle="Configure consultations, Vedic Pooja ceremonies, Tarot spreads, and per-minute tariffs."
      actions={
        <Button type="button" size="sm" onClick={openCreateModal}>
          <MaterialIcon name="add" className="text-[18px]" />
          New Service
        </Button>
      }
    >
      {servicesQuery.isLoading ? (
        <SkeletonCard />
      ) : (
        <Table>
          <TableHead>
            <TableRow>
              <TableHeaderCell>Service Name & Slug</TableHeaderCell>
              <TableHeaderCell>Category</TableHeaderCell>
              <TableHeaderCell>Duration</TableHeaderCell>
              <TableHeaderCell>Base Price</TableHeaderCell>
              <TableHeaderCell>Per-Min Rate</TableHeaderCell>
              <TableHeaderCell>Status</TableHeaderCell>
              <TableHeaderCell className="text-right">Actions</TableHeaderCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {services.map((svc) => (
              <TableRow key={svc.id}>
                <TableCell>
                  <div className="font-semibold text-on-surface">{svc.name}</div>
                  <div className="font-mono text-xs text-primary">{svc.slug}</div>
                </TableCell>
                <TableCell>
                  <Badge tone="neutral">{svc.category}</Badge>
                </TableCell>
                <TableCell>{svc.durationMinutes} mins</TableCell>
                <TableCell className="font-semibold text-primary">
                  {formatInrFromPaise(svc.pricePaise)}
                </TableCell>
                <TableCell>
                  {svc.ratePerMinPaise ? `${formatInrFromPaise(svc.ratePerMinPaise)}/min` : 'Fixed'}
                </TableCell>
                <TableCell>
                  <Badge tone={svc.isActive ? 'emerald' : 'error'}>
                    {svc.isActive ? 'ACTIVE' : 'DISABLED'}
                  </Badge>
                </TableCell>
                <TableCell className="text-right space-x-2 whitespace-nowrap">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => openEditModal(svc)}
                  >
                    Edit
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={toggleMutation.isPending}
                    onClick={() => toggleMutation.mutate(svc)}
                  >
                    {svc.isActive ? 'Disable' : 'Enable'}
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        size="lg"
        title="Create or Update Catalog Service"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label="Unique Slug (kebab-case)"
              value={form.slug}
              onChange={(e) => setForm((p) => ({ ...p, slug: e.target.value }))}
              placeholder="navagraha-shanti-pooja"
              required
            />
            <Select
              label="Category"
              value={form.category}
              onChange={(e) => setForm((p) => ({ ...p, category: e.target.value }))}
            >
              <option value={ServiceCategory.CONSULTATION}>CONSULTATION</option>
              <option value={ServiceCategory.POOJA}>POOJA</option>
              <option value={ServiceCategory.DOSSIER}>DOSSIER</option>
              <option value={ServiceCategory.TAROT}>TAROT</option>
            </Select>
          </div>

          <Input
            label="Service Title"
            value={form.name}
            onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
            required
          />

          <Textarea
            label="Description"
            value={form.description}
            onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
            rows={3}
            required
          />

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Input
              label="Duration (Minutes)"
              type="number"
              min={5}
              value={form.durationMinutes}
              onChange={(e) => setForm((p) => ({ ...p, durationMinutes: e.target.value }))}
              required
            />
            <Input
              label="Total Price (INR)"
              type="number"
              min={1}
              value={form.priceInr}
              onChange={(e) => setForm((p) => ({ ...p, priceInr: e.target.value }))}
              required
            />
            <Input
              label="Per-Min Rate (INR, optional)"
              type="number"
              min={1}
              value={form.ratePerMinInr}
              onChange={(e) => setForm((p) => ({ ...p, ratePerMinInr: e.target.value }))}
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={upsertMutation.isPending}>
              {upsertMutation.isPending ? 'Saving...' : 'Save Service'}
            </Button>
          </div>
        </form>
      </Modal>
    </AdminShell>
  );
}
