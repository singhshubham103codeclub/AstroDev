'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { MaterialIcon } from '@astrodev/ui';
import { formatInrFromPaise } from '@astrodev/utils';
import { useAuthStore } from '@/store/auth.store';

const SIDEBAR_LINKS = [
  { href: '/dashboard', label: 'Dashboard', icon: 'space_dashboard' },
  { href: '/book', label: 'Consultations', icon: 'chat' },
  { href: '/free-kundli', label: 'Kundli & Horoscope', icon: 'auto_awesome' },
  { href: '/dashboard#archives', label: 'Order History', icon: 'receipt_long' },
  { href: '/wallet', label: 'Wallet & Passbook', icon: 'account_balance_wallet' },
  { href: '/dashboard#birth-profiles', label: 'Family Profiles', icon: 'family_restroom' },
  { href: '/dashboard#settings', label: 'Account Settings', icon: 'settings' },
];

export function DashboardSidebar() {
  const pathname = usePathname();
  const user = useAuthStore((s) => s.user);

  return (
    <aside className="hidden lg:flex fixed left-0 top-0 h-full w-64 bg-surface-container-lowest z-40 flex-col pt-6 pb-6 shadow-[2px_0_12px_rgba(0,0,0,0.5)] border-r border-outline-variant/40">
      <Link href="/" className="px-6 mb-6 flex items-center gap-2.5">
        <div className="w-9 h-9 rounded-xl bg-primary-container flex items-center justify-center text-on-primary-container shadow-[0_2px_10px_rgba(217,150,26,0.35)]">
          <MaterialIcon name="flare" className="text-[22px]" />
        </div>
        <div className="flex flex-col">
          <span className="font-headline-md text-headline-md text-primary leading-tight">
            AstroDev
          </span>
          <span className="font-label-sm text-label-sm text-secondary tracking-widest uppercase">
            Sanctuary
          </span>
        </div>
      </Link>

      <div className="mx-4 mb-6 p-4 rounded-xl bg-surface-container-low border border-outline-variant/40">
        <div className="flex items-center justify-between mb-1">
          <span className="font-label-sm text-label-sm text-outline">Balance</span>
          <Link href="/wallet" className="font-label-sm text-label-sm text-primary hover:underline">
            + Recharge
          </Link>
        </div>
        <div className="flex items-center gap-2">
          <span className="font-headline-md text-headline-md text-on-surface font-bold">
            {formatInrFromPaise(user?.walletBalancePaise ?? 49900)}
          </span>
          <span className="w-2 h-2 rounded-full bg-tertiary animate-pulse" />
        </div>
      </div>

      <nav className="flex-1 px-3 space-y-1">
        {SIDEBAR_LINKS.map((item) => {
          const active = pathname === item.href;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={
                active
                  ? 'flex items-center px-3 py-2.5 rounded-lg bg-surface-container-high text-primary font-bold font-label-md text-label-md transition-colors'
                  : 'flex items-center px-3 py-2.5 rounded-lg text-on-surface-variant hover:bg-surface-container hover:text-on-surface transition-colors font-label-md text-label-md'
              }
            >
              <MaterialIcon name={item.icon} className="mr-3 text-[20px]" />
              {item.label}
            </Link>
          );
        })}
      </nav>

      <div className="px-4 pt-4">
        <Link
          href="/book?instant=true"
          className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-tertiary-container text-on-tertiary-container font-bold text-label-md hover:brightness-110 transition-all"
        >
          <MaterialIcon name="support_agent" className="text-[18px]" />
          Live Acharya Now
        </Link>
      </div>
    </aside>
  );
}
