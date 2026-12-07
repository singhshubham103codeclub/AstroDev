'use client';

import React from 'react';
import { clsx } from 'clsx';
import { MaterialIcon } from './MaterialIcon';

export interface TabItem<T extends string = string> {
  key: T;
  label: string;
  icon?: string;
  count?: number | string;
}

export interface TabsProps<T extends string = string> {
  items: TabItem<T>[];
  value: T;
  onChange: (value: T) => void;
  variant?: 'pill' | 'underline';
  className?: string;
}

export function Tabs<T extends string>({
  items,
  value,
  onChange,
  variant = 'pill',
  className,
}: TabsProps<T>) {
  if (variant === 'underline') {
    return (
      <div
        role="tablist"
        className={clsx(
          'flex items-center gap-2 overflow-x-auto border-b border-outline-variant/60',
          className,
        )}
      >
        {items.map((item) => {
          const active = item.key === value;
          return (
            <button
              key={item.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onChange(item.key)}
              className={clsx(
                'inline-flex items-center gap-2 px-4 py-2.5 text-label-md whitespace-nowrap border-b-2 transition-colors',
                active
                  ? 'border-primary text-primary font-bold'
                  : 'border-transparent text-on-surface-variant hover:text-on-surface',
              )}
            >
              {item.icon ? <MaterialIcon name={item.icon} className="text-[18px]" /> : null}
              <span>{item.label}</span>
              {item.count !== undefined ? (
                <span className="rounded-full bg-surface-container-high px-2 py-0.5 text-[11px] text-on-surface-variant">
                  {item.count}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <div
      role="tablist"
      className={clsx('flex flex-wrap items-center gap-2', className)}
    >
      {items.map((item) => {
        const active = item.key === value;
        return (
          <button
            key={item.key}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(item.key)}
            className={clsx(
              'inline-flex items-center gap-2 rounded-full border px-4 py-2 text-label-md transition-all whitespace-nowrap',
              active
                ? 'bg-primary text-on-primary border-primary font-bold shadow-[0_0_12px_rgba(247,238,122,0.2)]'
                : 'bg-surface-container-low text-on-surface-variant border-outline-variant hover:text-on-surface hover:border-secondary-container/60',
            )}
          >
            {item.icon ? <MaterialIcon name={item.icon} className="text-[18px]" /> : null}
            <span>{item.label}</span>
            {item.count !== undefined ? (
              <span
                className={clsx(
                  'rounded-full px-2 py-0.5 text-[11px]',
                  active
                    ? 'bg-on-primary/15 text-on-primary'
                    : 'bg-surface-container-high text-on-surface-variant',
                )}
              >
                {item.count}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
