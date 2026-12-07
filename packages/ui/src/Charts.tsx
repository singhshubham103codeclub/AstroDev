import React from 'react';
import { clsx } from 'clsx';
import { Card } from './Card';
import { MaterialIcon } from './MaterialIcon';

export type StatTone = 'gold' | 'emerald' | 'saffron' | 'neutral';

const statToneColor: Record<StatTone, string> = {
  gold: 'text-primary',
  emerald: 'text-tertiary',
  saffron: 'text-secondary',
  neutral: 'text-on-surface',
};

export function StatCard({
  label,
  value,
  subtitle,
  icon,
  tone = 'gold',
}: {
  label: string;
  value: string | number;
  subtitle?: string;
  icon?: string;
  tone?: StatTone;
}) {
  return (
    <Card className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-label-sm uppercase tracking-wider text-on-surface-variant">{label}</span>
        {icon ? <MaterialIcon name={icon} className={clsx('text-[20px]', statToneColor[tone])} /> : null}
      </div>
      <div className={clsx('font-display text-headline-lg font-bold', statToneColor[tone])}>
        {value}
      </div>
      {subtitle ? <div className="text-body-sm text-on-surface-variant">{subtitle}</div> : null}
    </Card>
  );
}

export function ProgressBar({
  label,
  value,
  max = 100,
  barClassName = 'bg-primary',
  valueLabel,
}: {
  label: string;
  value: number;
  max?: number;
  barClassName?: string;
  valueLabel?: string;
}) {
  const pct = Math.max(0, Math.min(100, max > 0 ? (value / max) * 100 : 0));
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-body-sm">
        <span className="text-on-surface font-medium">{label}</span>
        <span className="text-on-surface-variant font-semibold">{valueLabel ?? `${Math.round(pct)}%`}</span>
      </div>
      <div className="h-2.5 w-full rounded-full bg-surface-container-lowest overflow-hidden border border-outline-variant/40">
        <div
          className={clsx('h-full rounded-full transition-all duration-500', barClassName)}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

export function RingGauge({
  value,
  max = 100,
  label,
  sublabel,
  size = 132,
}: {
  value: number;
  max?: number;
  label?: string;
  sublabel?: string;
  size?: number;
}) {
  const stroke = 10;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const ratio = Math.max(0, Math.min(1, max > 0 ? value / max : 0));
  const offset = circumference * (1 - ratio);

  return (
    <div className="inline-flex flex-col items-center gap-2">
      <div className="relative flex items-center justify-center" style={{ width: size, height: size }}>
        <svg width={size} height={size} className="-rotate-90">
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="currentColor"
            strokeWidth={stroke}
            className="text-surface-container-highest"
          />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="currentColor"
            strokeWidth={stroke}
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            strokeLinecap="round"
            className="text-primary transition-all duration-500"
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="font-display text-headline-md font-bold text-on-surface">
            {label ?? `${value}`}
          </span>
          {sublabel ? <span className="text-[11px] text-on-surface-variant">{sublabel}</span> : null}
        </div>
      </div>
    </div>
  );
}

export function MiniBarChart({
  data,
  height = 140,
}: {
  data: Array<{ label: string; value: number; formattedValue?: string }>;
  height?: number;
}) {
  const maxVal = Math.max(1, ...data.map((d) => d.value));
  return (
    <div className="w-full space-y-2">
      <div
        className="flex items-end gap-2 sm:gap-3 pt-4 px-2 rounded-xl bg-surface-container-lowest/60 border border-outline-variant/40"
        style={{ height }}
      >
        {data.map((item) => {
          const pct = Math.max(6, Math.round((item.value / maxVal) * 100));
          return (
            <div key={item.label} className="flex-1 flex flex-col items-center justify-end h-full gap-1.5 group">
              <span className="text-[10px] text-primary opacity-80 group-hover:opacity-100 whitespace-nowrap">
                {item.formattedValue ?? item.value}
              </span>
              <div
                className="w-full max-w-[36px] rounded-t-md bg-gradient-to-t from-secondary-container to-primary transition-all duration-300 group-hover:brightness-110"
                style={{ height: `${pct}%` }}
                title={`${item.label}: ${item.formattedValue ?? item.value}`}
              />
              <span className="text-[11px] text-on-surface-variant pb-1.5 truncate max-w-full">
                {item.label}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
