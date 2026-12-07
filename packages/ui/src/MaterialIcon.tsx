import React from 'react';
import { clsx } from 'clsx';

export interface MaterialIconProps {
  name: string;
  filled?: boolean;
  className?: string;
}

export function MaterialIcon({ name, filled = false, className }: MaterialIconProps) {
  return (
    <span
      aria-hidden="true"
      className={clsx(
        'material-symbols-outlined select-none inline-flex items-center justify-center w-[1.15em] h-[1.15em] overflow-hidden whitespace-nowrap leading-none shrink-0 align-middle',
        className,
      )}
      style={
        filled
          ? { fontVariationSettings: "'FILL' 1, 'wght' 400, 'GRAD' 0, 'opsz' 24" }
          : undefined
      }
    >
      {name}
    </span>
  );
}
