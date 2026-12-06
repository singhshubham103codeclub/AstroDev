import React from 'react';
import { clsx } from 'clsx';

export interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  elevated?: boolean;
  interactive?: boolean;
}

export function Card({
  elevated = false,
  interactive = false,
  className,
  children,
  ...props
}: CardProps) {
  return (
    <div
      className={clsx(
        'rounded-xl border border-outline-variant/70 p-6',
        elevated ? 'bg-surface-container-high shadow-xl' : 'bg-surface-container-low',
        interactive && 'card-lift',
        className,
      )}
      {...props}
    >
      {children}
    </div>
  );
}

export type BadgeTone = 'gold' | 'saffron' | 'emerald' | 'neutral' | 'error';

const badgeTones: Record<BadgeTone, string> = {
  gold: 'bg-primary/15 text-primary border-primary/30',
  saffron: 'bg-secondary-container/20 text-secondary border-secondary-container/40',
  emerald: 'bg-tertiary/15 text-tertiary border-tertiary/30',
  neutral: 'bg-surface-container-high text-on-surface-variant border-outline-variant',
  error: 'bg-error-container/70 text-on-error-container border-error/40',
};

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  tone?: BadgeTone;
}

export function Badge({ tone = 'gold', className, children, ...props }: BadgeProps) {
  return (
    <span
      className={clsx(
        'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-label-sm uppercase tracking-wider font-semibold',
        badgeTones[tone],
        className,
      )}
      {...props}
    >
      {children}
    </span>
  );
}
