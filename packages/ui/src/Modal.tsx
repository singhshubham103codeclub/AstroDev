'use client';

import React, { useEffect } from 'react';
import { clsx } from 'clsx';
import { Button } from './Button';
import { MaterialIcon } from './MaterialIcon';

const modalSizes = {
  sm: 'max-w-md',
  md: 'max-w-lg',
  lg: 'max-w-2xl',
  xl: 'max-w-4xl',
};

export interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  size?: keyof typeof modalSizes;
  children: React.ReactNode;
}

export function Modal({ open, onClose, title, size = 'md', children }: ModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className={clsx(
          'w-full rounded-2xl bg-surface-container border border-outline-variant p-6 shadow-2xl my-auto max-h-[90vh] overflow-y-auto',
          modalSizes[size],
        )}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-4 mb-4">
          <h3 className="font-headline-md text-headline-md text-on-surface">{title}</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-1.5 text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface"
          >
            <MaterialIcon name="close" className="text-[20px]" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export interface ConfirmDialogProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  isLoading?: boolean;
  children?: React.ReactNode;
}

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  danger = false,
  isLoading = false,
  children,
}: ConfirmDialogProps) {
  return (
    <Modal open={open} onClose={onClose} title={title} size="sm">
      <div className="space-y-4">
        <p className="text-body-md text-on-surface-variant">{description}</p>
        {children}
        <div className="flex items-center justify-end gap-3 pt-2">
          <Button type="button" variant="outline" size="sm" onClick={onClose} disabled={isLoading}>
            {cancelLabel}
          </Button>
          <Button
            type="button"
            variant={danger ? 'danger' : 'primary'}
            size="sm"
            onClick={onConfirm}
            isLoading={isLoading}
          >
            {confirmLabel}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

export interface DrawerProps {
  open: boolean;
  onClose: () => void;
  title: string;
  side?: 'left' | 'right';
  children: React.ReactNode;
}

export function Drawer({ open, onClose, title, side = 'right', children }: DrawerProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-50 flex bg-black/75 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className={clsx(
          'relative h-full w-full max-w-md bg-surface-container-lowest border-outline-variant p-6 shadow-2xl overflow-y-auto flex flex-col',
          side === 'right' ? 'ml-auto border-l' : 'mr-auto border-r',
        )}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-4 pb-4 mb-4 border-b border-outline-variant/60">
          <h3 className="font-headline-md text-headline-md text-on-surface">{title}</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close drawer"
            className="rounded-lg p-1.5 text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface"
          >
            <MaterialIcon name="close" className="text-[20px]" />
          </button>
        </div>
        <div className="flex-1">{children}</div>
      </div>
    </div>
  );
}

export function EmptyState({
  icon = 'auto_awesome',
  title,
  description,
  action,
}: {
  icon?: string;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center text-center rounded-xl border border-dashed border-outline-variant bg-surface-container-low/60 py-12 px-6">
      <div className="w-12 h-12 rounded-full bg-surface-container-high flex items-center justify-center text-primary mb-4">
        <MaterialIcon name={icon} className="text-[24px]" />
      </div>
      <h4 className="font-headline-md text-title text-on-surface mb-1">{title}</h4>
      <p className="text-body-sm text-on-surface-variant max-w-md mb-4">{description}</p>
      {action}
    </div>
  );
}

export function LoadingState({ label = 'Aligning planetary ephemeris...' }: { label?: string }) {
  return (
    <div className="flex flex-col items-center justify-center py-12 gap-3 text-on-surface-variant">
      <div className="w-8 h-8 rounded-full border-2 border-primary border-t-transparent animate-spin" />
      <span className="text-body-sm">{label}</span>
    </div>
  );
}

export function ErrorState({
  title = 'Unable to load sanctuary data',
  description = 'Please verify your connection or try again in a moment.',
  onRetry,
}: {
  title?: string;
  description?: string;
  onRetry?: () => void;
}) {
  return (
    <div className="flex flex-col items-center justify-center text-center rounded-xl border border-error/40 bg-error-container/25 py-10 px-6">
      <div className="w-12 h-12 rounded-full bg-error-container/60 flex items-center justify-center text-error mb-3">
        <MaterialIcon name="error_outline" className="text-[24px]" />
      </div>
      <h4 className="font-headline-md text-title text-on-surface mb-1">{title}</h4>
      <p className="text-body-sm text-on-surface-variant max-w-md mb-4">{description}</p>
      {onRetry ? (
        <Button type="button" variant="outline" size="sm" onClick={onRetry}>
          <MaterialIcon name="refresh" className="text-[16px]" />
          Retry
        </Button>
      ) : null}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={clsx('animate-pulse rounded-lg bg-surface-container-high/70', className)}
    />
  );
}

export function SkeletonCard() {
  return (
    <div className="rounded-xl border border-outline-variant/60 bg-surface-container-low p-6 space-y-3">
      <Skeleton className="h-4 w-28" />
      <Skeleton className="h-7 w-48" />
      <Skeleton className="h-4 w-full" />
      <Skeleton className="h-4 w-2/3" />
    </div>
  );
}
