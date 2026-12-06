import React from 'react';
import { clsx } from 'clsx';

export type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger' | 'tertiary';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  shimmer?: boolean;
  isLoading?: boolean;
}

const variantClasses: Record<ButtonVariant, string> = {
  primary:
    'bg-primary text-on-primary font-bold shadow-[0_0_18px_rgba(247,238,122,0.3)] hover:brightness-105 active:scale-95',
  secondary:
    'bg-secondary-container text-on-secondary-container font-bold hover:brightness-110 active:scale-95 shadow-md',
  outline:
    'bg-surface-container-low border border-outline-variant text-on-surface hover:bg-surface-container-high hover:border-primary/50',
  ghost: 'bg-transparent text-on-surface-variant hover:text-on-surface hover:bg-surface-container',
  danger: 'bg-error-container text-on-error-container font-semibold hover:brightness-110',
  tertiary: 'bg-tertiary-container text-on-tertiary-container font-bold hover:brightness-110',
};

const sizeClasses: Record<ButtonSize, string> = {
  sm: 'h-9 px-4 text-body-sm rounded-lg',
  md: 'h-11 px-6 text-label-md rounded-full',
  lg: 'h-12 px-7 text-title rounded-full',
};

export function Button({
  variant = 'primary',
  size = 'md',
  shimmer = false,
  isLoading = false,
  className,
  disabled,
  children,
  ...props
}: ButtonProps) {
  return (
    <button
      disabled={disabled || isLoading}
      className={clsx(
        'inline-flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed',
        variantClasses[variant],
        sizeClasses[size],
        shimmer && 'btn-shimmer',
        className,
      )}
      {...props}
    >
      {isLoading ? (
        <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
      ) : null}
      {children}
    </button>
  );
}
