import React from 'react';
import { clsx } from 'clsx';

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  hint?: string;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(function Input(
  { label, error, hint, className, id, ...props },
  ref,
) {
  const inputId = id ?? props.name;
  return (
    <div className="flex flex-col gap-1.5 w-full">
      {label ? (
        <label htmlFor={inputId} className="text-label-md text-on-surface font-semibold">
          {label}
        </label>
      ) : null}
      <input
        ref={ref}
        id={inputId}
        className={clsx(
          'h-11 w-full rounded-lg bg-surface-container-lowest border px-3.5 text-body-md text-on-surface placeholder:text-outline focus:outline-none focus:ring-2 focus:ring-primary/50 transition-colors',
          error ? 'border-error' : 'border-outline-variant focus:border-primary',
          className,
        )}
        {...props}
      />
      {error ? (
        <p className="text-body-sm text-error">{error}</p>
      ) : hint ? (
        <p className="text-body-sm text-on-surface-variant">{hint}</p>
      ) : null}
    </div>
  );
});

export interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  error?: string;
}

export const Select = React.forwardRef<HTMLSelectElement, SelectProps>(function Select(
  { label, error, className, id, children, ...props },
  ref,
) {
  const selectId = id ?? props.name;
  return (
    <div className="flex flex-col gap-1.5 w-full">
      {label ? (
        <label htmlFor={selectId} className="text-label-md text-on-surface font-semibold">
          {label}
        </label>
      ) : null}
      <select
        ref={ref}
        id={selectId}
        className={clsx(
          'h-11 w-full rounded-lg bg-surface-container-lowest border px-3.5 text-body-md text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/50',
          error ? 'border-error' : 'border-outline-variant focus:border-primary',
          className,
        )}
        {...props}
      >
        {children}
      </select>
      {error ? <p className="text-body-sm text-error">{error}</p> : null}
    </div>
  );
});
