import React from 'react';
import { clsx } from 'clsx';
import { Button } from './Button';
import { MaterialIcon } from './MaterialIcon';

export function Table({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="w-full overflow-x-auto rounded-xl border border-outline-variant/60 bg-surface-container-low">
      <table className={clsx('w-full text-left border-collapse text-body-sm', className)}>
        {children}
      </table>
    </div>
  );
}

export function TableHead({ children }: { children: React.ReactNode }) {
  return (
    <thead className="bg-surface-container-lowest/80 text-label-sm uppercase tracking-wider text-on-surface-variant border-b border-outline-variant/60">
      {children}
    </thead>
  );
}

export function TableBody({ children }: { children: React.ReactNode }) {
  return <tbody className="divide-y divide-outline-variant/40">{children}</tbody>;
}

export function TableRow({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <tr className={clsx('hover:bg-surface-container/60 transition-colors', className)}>
      {children}
    </tr>
  );
}

export function TableHeaderCell({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return <th className={clsx('py-3 px-4 font-semibold whitespace-nowrap', className)}>{children}</th>;
}

export function TableCell({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return <td className={clsx('py-3 px-4 align-middle text-on-surface', className)}>{children}</td>;
}

export function Pagination({
  page,
  totalPages,
  total,
  onPageChange,
}: {
  page: number;
  totalPages: number;
  total?: number;
  onPageChange: (nextPage: number) => void;
}) {
  if (totalPages <= 1 && !total) return null;
  const safeTotalPages = Math.max(1, totalPages);
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
      <span className="text-body-sm text-on-surface-variant">
        Page <strong className="text-on-surface">{page}</strong> of{' '}
        <strong className="text-on-surface">{safeTotalPages}</strong>
        {total !== undefined ? ` (${total} total)` : ''}
      </span>
      <div className="flex items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
        >
          <MaterialIcon name="chevron_left" className="text-[18px]" />
          Prev
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={page >= safeTotalPages}
          onClick={() => onPageChange(page + 1)}
        >
          Next
          <MaterialIcon name="chevron_right" className="text-[18px]" />
        </Button>
      </div>
    </div>
  );
}
