'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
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
import { ServiceCategory } from '@astrodev/types';
import { formatInrFromPaise } from '@astrodev/utils';
import { upsertServiceSchema, type UpsertServiceInput } from '@astrodev/validations';
import { AdminShell } from '@/components/AdminShell';
import { useAdminAuth } from '@/components/AdminProviders';
import {
  appendLocalAuditLog,
  fetchAdminServices,
  readAdapterJson,
  SEED_SERVICES,
  toggleAdminService,
  upsertAdminService,
  writeAdapterJson,
  type AdminServiceItem,
} from '@/lib/admin-api';

const LOCAL_SERVICES_KEY = 'astrodev_admin_services_cache';
const PAGE_SIZE = 20;

interface ServiceFormState {
  slug: string;
  name: string;
  category: ServiceCategory;
  description: string;
  durationMinutes: string;
  priceInr: string;
  ratePerMinInr: string;
}

interface PendingConfirm {
  title: string;
  description: string;
  danger?: boolean;
  confirmLabel?: string;
  summaryRows: Array<{ label: string; before: string; after: string }>;
  kind: 'upsert' | 'toggle';
  payload?: UpsertServiceInput;
  service?: AdminServiceItem;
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

function defaultCreateForm(): ServiceFormState {
  return {
    slug: '',
    name: '',
    category: ServiceCategory.CONSULTATION,
    description: '',
    durationMinutes: '30',
    priceInr: '999',
    ratePerMinInr: '',
  };
}

function toEditForm(svc: AdminServiceItem): ServiceFormState {
  return {
    slug: svc.slug,
    name: svc.name,
    category: svc.category as ServiceCategory,
    description: svc.description,
    durationMinutes: String(svc.durationMinutes),
    priceInr: paiseToInrInput(svc.pricePaise),
    ratePerMinInr:
      svc.ratePerMinPaise !== null && svc.ratePerMinPaise !== undefined
        ? paiseToInrInput(svc.ratePerMinPaise)
        : '',
  };
}

function isFormSame(a: ServiceFormState, b: ServiceFormState): boolean {
  return (
    a.slug.trim().toLowerCase() === b.slug.trim().toLowerCase() &&
    a.name.trim() === b.name.trim() &&
    a.category === b.category &&
    a.description.trim() === b.description.trim() &&
    a.durationMinutes.trim() === b.durationMinutes.trim() &&
    a.priceInr.trim() === b.priceInr.trim() &&
    a.ratePerMinInr.trim() === b.ratePerMinInr.trim()
  );
}

export default function AdminServicesPage() {
  const { user, previewMode, isLiveBackend } = useAdminAuth();

  if (!previewMode && !isLiveBackend) {
    return (
      <AdminShell
        title="Services & Pricing Catalog"
        subtitle="Configure consultations, Vedic Pooja ceremonies, Tarot spreads, and per-minute tariffs."
      >
        {null}
      </AdminShell>
    );
  }

  if (previewMode) {
    return <ServicesWorkspace key="preview" mode="preview" userId={user?.id} />;
  }

  return <ServicesWorkspace key={user?.id ?? 'live'} mode="live" userId={user?.id} />;
}

function ServicesWorkspace({ mode, userId }: { mode: 'live' | 'preview'; userId?: string }) {
  const { token, user } = useAdminAuth();
  const toast = useToast();
  const queryClient = useQueryClient();

  const [page, setPage] = useState(1);
  const [statusTab, setStatusTab] = useState<'ALL' | 'ACTIVE' | 'DISABLED'>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<string>('');
  const [searchInput, setSearchInput] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingService, setEditingService] = useState<AdminServiceItem | null>(null);
  const [baseForm, setBaseForm] = useState<ServiceFormState>(defaultCreateForm);
  const [form, setForm] = useState<ServiceFormState>(defaultCreateForm);
  const [formError, setFormError] = useState('');
  const [confirmState, setConfirmState] = useState<PendingConfirm | null>(null);
  const [confirmError, setConfirmError] = useState('');
  const [previewRows, setPreviewRows] = useState<AdminServiceItem[]>(() =>
    mode === 'preview' ? readAdapterJson<AdminServiceItem[]>(LOCAL_SERVICES_KEY, SEED_SERVICES) : [],
  );
  const submitting = useRef(false);

  const isActiveParam =
    statusTab === 'ACTIVE' ? true : statusTab === 'DISABLED' ? false : undefined;
  const searchParam = searchInput.trim() || undefined;
  const categoryParam = categoryFilter ? (categoryFilter as ServiceCategory) : undefined;

  const liveQueryKey = useMemo(
    () => ['admin-services', userId, page, statusTab, categoryFilter, searchParam ?? ''],
    [userId, page, statusTab, categoryFilter, searchParam],
  );

  const servicesQuery = useQuery({
    queryKey: liveQueryKey,
    enabled: mode === 'live' && Boolean(token),
    queryFn: () =>
      fetchAdminServices(token!, {
        page,
        limit: PAGE_SIZE,
        category: categoryParam,
        isActive: isActiveParam,
        search: searchParam,
      }),
    retry: 1,
  });

  const filteredPreview = useMemo(() => {
    if (mode !== 'preview') return [];
    return previewRows.filter((svc) => {
      if (isActiveParam !== undefined && svc.isActive !== isActiveParam) return false;
      if (categoryParam && svc.category !== categoryParam) return false;
      if (searchParam) {
        const q = searchParam.toLowerCase();
        const hay = `${svc.name} ${svc.slug} ${svc.description}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [mode, previewRows, isActiveParam, categoryParam, searchParam]);

  const services = mode === 'live' ? (servicesQuery.data?.items ?? []) : filteredPreview;
  const meta =
    mode === 'live'
      ? servicesQuery.data?.meta
      : {
          page: 1,
          limit: PAGE_SIZE,
          total: filteredPreview.length,
          totalPages: 1,
        };

  const formDirty = modalOpen && !isFormSame(baseForm, form);

  useEffect(() => {
    if (!formDirty) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [formDirty]);

  const upsertMutation = useMutation({
    mutationFn: (payload: UpsertServiceInput) => upsertAdminService(token!, payload),
    retry: false,
    onSuccess: async () => {
      setConfirmState(null);
      setConfirmError('');
      setModalOpen(false);
      setEditingService(null);
      setFormError('');
      toast.success('Service saved to Sansthan catalog.');
      await queryClient.invalidateQueries({ queryKey: ['admin-services'] });
    },
    onError: (err) => {
      const message = err instanceof Error ? err.message : 'Unable to save service.';
      if (confirmState) {
        setConfirmError(message);
      } else {
        setFormError(message);
      }
      toast.error(message);
    },
    onSettled: () => {
      submitting.current = false;
    },
  });

  const toggleMutation = useMutation({
    mutationFn: (service: AdminServiceItem) => toggleAdminService(token!, service.id),
    retry: false,
    onSuccess: async (updated) => {
      setConfirmState(null);
      setConfirmError('');
      toast.success(
        updated.isActive ? 'Service activated in catalog.' : 'Service disabled in catalog.',
      );
      await queryClient.invalidateQueries({ queryKey: ['admin-services'] });
    },
    onError: (err) => {
      const message = err instanceof Error ? err.message : 'Unable to update service status.';
      setConfirmError(message);
      toast.error(message);
    },
    onSettled: () => {
      submitting.current = false;
    },
  });

  const isMutating = upsertMutation.isPending || toggleMutation.isPending;

  function openCreateModal() {
    const initial = defaultCreateForm();
    setEditingService(null);
    setBaseForm(initial);
    setForm(initial);
    setFormError('');
    setModalOpen(true);
  }

  function openEditModal(svc: AdminServiceItem) {
    const initial = toEditForm(svc);
    setEditingService(svc);
    setBaseForm(initial);
    setForm(initial);
    setFormError('');
    setModalOpen(true);
  }

  function handleCloseModal() {
    if (isMutating || submitting.current) return;
    if (formDirty && !window.confirm('Discard unsaved service changes?')) {
      return;
    }
    setModalOpen(false);
    setEditingService(null);
    setFormError('');
  }

  function executeUpsert(payload: UpsertServiceInput) {
    if (submitting.current || isMutating) return;

    if (mode === 'preview') {
      const existing = previewRows.find((s) => s.slug === payload.slug);
      const next: AdminServiceItem = {
        id: existing?.id ?? `svc-${Date.now()}`,
        slug: payload.slug,
        name: payload.name,
        category: payload.category,
        description: payload.description,
        durationMinutes: payload.durationMinutes,
        pricePaise: payload.pricePaise,
        ratePerMinPaise:
          payload.ratePerMinPaise !== undefined
            ? payload.ratePerMinPaise
            : (existing?.ratePerMinPaise ?? null),
        isActive: existing ? existing.isActive : true,
      };
      const updated = existing
        ? previewRows.map((s) => (s.slug === payload.slug ? next : s))
        : [next, ...previewRows];
      setPreviewRows(updated);
      writeAdapterJson(LOCAL_SERVICES_KEY, updated);
      appendLocalAuditLog({
        action: 'SERVICE_UPSERTED',
        entityType: 'SERVICE',
        entityId: next.id,
        afterJson: next,
        actor: { fullName: user?.fullName ?? 'Admin', email: user?.email },
      });
      setConfirmState(null);
      setModalOpen(false);
      setEditingService(null);
      setFormError('');
      toast.success('Service saved to Sansthan catalog (preview mode).');
      return;
    }

    submitting.current = true;
    upsertMutation.mutate(payload);
  }

  function executeToggle(service: AdminServiceItem) {
    if (submitting.current || isMutating) return;

    if (mode === 'preview') {
      const updated = previewRows.map((s) =>
        s.id === service.id ? { ...s, isActive: !s.isActive } : s,
      );
      setPreviewRows(updated);
      writeAdapterJson(LOCAL_SERVICES_KEY, updated);
      appendLocalAuditLog({
        action: 'SERVICE_TOGGLED',
        entityType: 'SERVICE',
        entityId: service.id,
        beforeJson: { isActive: service.isActive },
        afterJson: { isActive: !service.isActive },
        actor: { fullName: user?.fullName ?? 'Admin', email: user?.email },
      });
      setConfirmState(null);
      toast.success(
        !service.isActive
          ? 'Service activated in catalog (preview mode).'
          : 'Service disabled in catalog (preview mode).',
      );
      return;
    }

    submitting.current = true;
    toggleMutation.mutate(service);
  }

  function handleRequestToggle(service: AdminServiceItem) {
    if (isMutating || submitting.current) return;
    const nextActive = !service.isActive;
    setConfirmError('');
    setConfirmState({
      kind: 'toggle',
      service,
      title: nextActive ? 'Activate Catalog Service?' : 'Disable Catalog Service?',
      description: nextActive
        ? `Activating "${service.name}" will make it visible and purchasable on the public catalog immediately.`
        : `Disabling "${service.name}" hides it from public listings and blocks new purchases. It will remain visible here and existing confirmed orders stay unaffected.`,
      danger: !nextActive,
      confirmLabel: nextActive ? 'Activate Service' : 'Disable Service',
      summaryRows: [
        { label: 'Service', before: service.slug, after: service.name },
        {
          label: 'Status',
          before: service.isActive ? 'ACTIVE' : 'DISABLED',
          after: nextActive ? 'ACTIVE' : 'DISABLED',
        },
      ],
    });
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (isMutating || submitting.current) return;

    const pricePaise = parseInrToPaise(form.priceInr);
    if (pricePaise === null) {
      setFormError('Enter a valid price in INR (non-negative, up to 2 decimal places).');
      return;
    }

    let ratePerMinPaise: number | null | undefined;
    const rateTrimmed = form.ratePerMinInr.trim();
    if (rateTrimmed.length === 0) {
      ratePerMinPaise = editingService ? null : undefined;
    } else {
      const parsedRate = parseInrToPaise(rateTrimmed);
      if (parsedRate === null) {
        setFormError('Enter a valid per-minute rate in INR (up to 2 decimal places) or leave blank.');
        return;
      }
      ratePerMinPaise = parsedRate;
    }

    const durTrimmed = form.durationMinutes.trim();
    const durationMinutes = Number(durTrimmed);
    if (!durTrimmed || !/^\d+$/.test(durTrimmed) || !Number.isSafeInteger(durationMinutes)) {
      setFormError('Duration must be a whole number of minutes (5–480).');
      return;
    }

    const rawPayload = {
      slug: (editingService ? editingService.slug : form.slug).trim().toLowerCase(),
      name: form.name.trim(),
      category: form.category,
      description: form.description.trim(),
      durationMinutes,
      pricePaise,
      ...(ratePerMinPaise !== undefined ? { ratePerMinPaise } : {}),
    };

    const parsed = upsertServiceSchema.safeParse(rawPayload);
    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? 'Please review the service fields.');
      return;
    }

    setFormError('');

    if (editingService) {
      const summaryRows: PendingConfirm['summaryRows'] = [];
      if (parsed.data.pricePaise !== editingService.pricePaise) {
        summaryRows.push({
          label: 'Base Price',
          before: formatInrFromPaise(editingService.pricePaise),
          after: formatInrFromPaise(parsed.data.pricePaise),
        });
      }
      const nextRate = parsed.data.ratePerMinPaise ?? null;
      const prevRate = editingService.ratePerMinPaise ?? null;
      if (nextRate !== prevRate) {
        summaryRows.push({
          label: 'Per-Min Rate',
          before: prevRate !== null ? `${formatInrFromPaise(prevRate)}/min` : 'Fixed',
          after: nextRate !== null ? `${formatInrFromPaise(nextRate)}/min` : 'Fixed',
        });
      }
      if (parsed.data.durationMinutes !== editingService.durationMinutes) {
        summaryRows.push({
          label: 'Duration',
          before: `${editingService.durationMinutes} mins`,
          after: `${parsed.data.durationMinutes} mins`,
        });
      }

      if (summaryRows.length > 0) {
        setConfirmError('');
        setConfirmState({
          kind: 'upsert',
          payload: parsed.data,
          title: 'Confirm Service Pricing Update?',
          description:
            'Updated pricing applies to new orders only. Existing confirmed bookings, paid orders, and historical records remain unchanged.',
          confirmLabel: 'Confirm Update',
          summaryRows,
        });
        return;
      }
    }

    executeUpsert(parsed.data);
  }

  return (
    <AdminShell
      title="Services & Pricing Catalog"
      subtitle="Configure consultations, Vedic Pooja ceremonies, Tarot spreads, and per-minute tariffs."
      actions={
        <div className="flex items-center gap-2">
          {mode === 'preview' ? <Badge tone="saffron">Preview Mode</Badge> : null}
          <Button type="button" size="sm" onClick={openCreateModal}>
            <MaterialIcon name="add" className="text-[18px]" />
            New Service
          </Button>
        </div>
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs
          value={statusTab}
          onChange={(next) => {
            setStatusTab(next as 'ALL' | 'ACTIVE' | 'DISABLED');
            setPage(1);
          }}
          items={[
            { key: 'ALL', label: 'All Services' },
            { key: 'ACTIVE', label: 'Active' },
            { key: 'DISABLED', label: 'Disabled' },
          ]}
        />

        <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto">
          <div className="w-full sm:w-44">
            <Select
              aria-label="Filter by category"
              value={categoryFilter}
              onChange={(e) => {
                setCategoryFilter(e.target.value);
                setPage(1);
              }}
              className="h-10 text-sm"
            >
              <option value="">All Categories</option>
              <option value={ServiceCategory.CONSULTATION}>CONSULTATION</option>
              <option value={ServiceCategory.POOJA}>POOJA</option>
              <option value={ServiceCategory.DOSSIER}>DOSSIER</option>
              <option value={ServiceCategory.TAROT}>TAROT</option>
            </Select>
          </div>

          <div className="relative w-full sm:w-72">
            <MaterialIcon
              name="search"
              className="text-[18px] text-outline absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            />
            <Input
              aria-label="Search services"
              value={searchInput}
              onChange={(e) => {
                setSearchInput(e.target.value);
                setPage(1);
              }}
              placeholder="Search name, slug, description..."
              className="pl-10 h-10"
            />
          </div>
        </div>
      </div>

      {mode === 'live' && servicesQuery.isError ? (
        <ErrorState
          title="Unable to load service catalog"
          description={
            servicesQuery.error instanceof Error
              ? servicesQuery.error.message
              : 'Please verify your connection and try again.'
          }
          onRetry={() => servicesQuery.refetch()}
        />
      ) : mode === 'live' && servicesQuery.isLoading ? (
        <div className="space-y-4">
          <SkeletonCard />
          <SkeletonCard />
        </div>
      ) : services.length === 0 ? (
        <EmptyState
          icon="design_services"
          title="No matching services found"
          description="Try adjusting your filters or create a new catalog offering."
          action={
            <Button type="button" size="sm" onClick={openCreateModal}>
              <MaterialIcon name="add" className="text-[18px]" />
              New Service
            </Button>
          }
        />
      ) : (
        <div className="space-y-4">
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
                    {svc.ratePerMinPaise !== null && svc.ratePerMinPaise !== undefined
                      ? `${formatInrFromPaise(svc.ratePerMinPaise)}/min`
                      : 'Fixed'}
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
                      disabled={isMutating}
                      onClick={() => openEditModal(svc)}
                    >
                      Edit
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={isMutating}
                      onClick={() => handleRequestToggle(svc)}
                    >
                      {svc.isActive ? 'Disable' : 'Enable'}
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>

          <Pagination
            page={meta?.page ?? page}
            totalPages={meta?.totalPages ?? 1}
            total={meta?.total ?? services.length}
            onPageChange={setPage}
          />
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={handleCloseModal}
        size="lg"
        title={editingService ? `Edit Service: ${editingService.name}` : 'Create Catalog Service'}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <fieldset disabled={isMutating} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                id="service-slug"
                label="Unique Slug (kebab-case)"
                value={form.slug}
                onChange={(e) => setForm((p) => ({ ...p, slug: e.target.value }))}
                placeholder="navagraha-shanti-pooja"
                disabled={Boolean(editingService)}
                hint={editingService ? 'Slug is immutable while editing.' : undefined}
                required
              />
              <Select
                id="service-category"
                label="Category"
                value={form.category}
                onChange={(e) =>
                  setForm((p) => ({ ...p, category: e.target.value as ServiceCategory }))
                }
              >
                <option value={ServiceCategory.CONSULTATION}>CONSULTATION</option>
                <option value={ServiceCategory.POOJA}>POOJA</option>
                <option value={ServiceCategory.DOSSIER}>DOSSIER</option>
                <option value={ServiceCategory.TAROT}>TAROT</option>
              </Select>
            </div>

            <Input
              id="service-name"
              label="Service Title"
              value={form.name}
              onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
              minLength={2}
              maxLength={150}
              required
            />

            <Textarea
              id="service-description"
              label="Description"
              value={form.description}
              onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
              rows={3}
              minLength={5}
              maxLength={1000}
              required
            />

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <Input
                id="service-duration"
                label="Duration (Minutes)"
                type="number"
                step={1}
                min={5}
                max={480}
                value={form.durationMinutes}
                onChange={(e) => setForm((p) => ({ ...p, durationMinutes: e.target.value }))}
                required
              />
              <Input
                id="service-price"
                label="Total Price (INR)"
                type="number"
                step="0.01"
                min="0"
                max="1000000"
                value={form.priceInr}
                onChange={(e) => setForm((p) => ({ ...p, priceInr: e.target.value }))}
                required
              />
              <Input
                id="service-rate"
                label="Per-Min Rate (INR, optional)"
                type="number"
                step="0.01"
                min="0"
                max="1000000"
                value={form.ratePerMinInr}
                onChange={(e) => setForm((p) => ({ ...p, ratePerMinInr: e.target.value }))}
              />
            </div>

            {formError ? (
              <p role="alert" className="text-body-sm text-error">
                {formError}
              </p>
            ) : null}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
              <div className="text-xs text-on-surface-variant">
                {formDirty ? <Badge tone="saffron">Unsaved Changes</Badge> : null}
              </div>
              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  disabled={isMutating}
                  onClick={handleCloseModal}
                >
                  Cancel
                </Button>
                <Button type="submit" isLoading={upsertMutation.isPending} disabled={isMutating}>
                  Save Service
                </Button>
              </div>
            </div>
          </fieldset>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(confirmState)}
        onClose={() => {
          if (!submitting.current && !isMutating) {
            setConfirmState(null);
            setConfirmError('');
          }
        }}
        onConfirm={() => {
          if (!confirmState) return;
          if (confirmState.kind === 'toggle' && confirmState.service) {
            executeToggle(confirmState.service);
          } else if (confirmState.kind === 'upsert' && confirmState.payload) {
            executeUpsert(confirmState.payload);
          }
        }}
        isLoading={isMutating}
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
