'use client';

import { TrialText } from '@/components/PlatformConfig';
import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Drawer, MaterialIcon } from '@astrodev/ui';
import { UserRole } from '@astrodev/types';
import { formatInrFromPaise } from '@astrodev/utils';
import { useAuthStore } from '@/store/auth.store';

export interface SidebarNavItem {
  href: string;
  label: string;
  icon: string;
}

const CUSTOMER_SIDEBAR_LINKS: SidebarNavItem[] = [
  { href: '/dashboard', label: 'Dashboard', icon: 'space_dashboard' },
  { href: '/book', label: 'Consultations', icon: 'chat' },
  { href: '/free-kundli', label: 'Kundli & Horoscope', icon: 'auto_awesome' },
  { href: '/dashboard#archives', label: 'Order History', icon: 'receipt_long' },
  { href: '/wallet', label: 'Wallet & Passbook', icon: 'account_balance_wallet' },
  { href: '/dashboard#birth-profiles', label: 'Family Profiles', icon: 'family_restroom' },
  { href: '/dashboard#settings', label: 'Account Settings', icon: 'settings' },
];

const ASTROLOGER_SIDEBAR_LINKS: SidebarNavItem[] = [
  { href: '/astrologer-panel', label: 'Acharya Overview', icon: 'insights' },
  { href: '/astrologer-panel#consultations', label: 'Consultations Queue', icon: 'forum' },
  { href: '/astrologer-panel#availability', label: 'Availability (IST)', icon: 'calendar_month' },
  { href: '/astrologer-panel#profile', label: 'Profile & Rates', icon: 'badge' },
  { href: '/astrologer-panel#earnings', label: 'Earnings & Wallet', icon: 'payments' },
  { href: '/astrologer-panel#customers', label: 'Seekers & Alerts', icon: 'group' },
];

function SidebarNavContent({
  mode,
  onNavigate,
}: {
  mode: 'customer' | 'astrologer';
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  const { user } = useAuthStore();
  const links = mode === 'astrologer' ? ASTROLOGER_SIDEBAR_LINKS : CUSTOMER_SIDEBAR_LINKS;
  const isStaff = user?.role === UserRole.ASTROLOGER || user?.role === UserRole.ADMIN;

  return (
    <div className="flex flex-col h-full">
      <Link href="/" onClick={onNavigate} className="px-4 mb-6 flex items-center gap-2.5">
        <div className="w-9 h-9 rounded-xl bg-primary-container flex items-center justify-center text-on-primary-container shadow-[0_2px_10px_rgba(217,150,26,0.35)]">
          <MaterialIcon name="flare" className="text-[22px]" />
        </div>
        <div className="flex flex-col">
          <span className="font-headline-md text-headline-md text-primary leading-tight">
            AstroDev
          </span>
          <span className="font-label-sm text-label-sm text-secondary tracking-widest uppercase">
            {mode === 'astrologer' ? 'Acharya Console' : 'Sanctuary'}
          </span>
        </div>
      </Link>

      <div className="mx-2 mb-6 p-4 rounded-xl bg-surface-container-low border border-outline-variant/40">
        <div className="flex items-center justify-between mb-1">
          <span className="font-label-sm text-label-sm text-outline">
            {mode === 'astrologer' ? 'Signed In As' : 'Balance'}
          </span>
          {mode === 'customer' ? (
            <Link
              href="/wallet"
              onClick={onNavigate}
              className="font-label-sm text-label-sm text-primary hover:underline"
            >
              + Recharge
            </Link>
          ) : null}
        </div>
        <div className="flex items-center gap-2">
          <span className="font-headline-md text-title text-on-surface font-bold truncate">
            {mode === 'astrologer'
              ? (user?.fullName ?? 'Signed out')
              : formatInrFromPaise(user?.walletBalancePaise ?? 0)}
          </span>
          <span className="w-2 h-2 rounded-full bg-tertiary animate-pulse flex-shrink-0" />
        </div>
      </div>

      <nav className="flex-1 space-y-1">
        {links.map((item) => {
          const active = pathname === item.href;
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={onNavigate}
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

      <div className="pt-4 space-y-2 border-t border-outline-variant/40 mt-4">
        {isStaff || mode === 'astrologer' ? (
          <Link
            href={mode === 'astrologer' ? '/dashboard' : '/astrologer-panel'}
            onClick={onNavigate}
            className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-lg bg-surface-container border border-outline-variant text-on-surface text-label-md hover:border-primary/50 transition-colors"
          >
            <MaterialIcon name="swap_horiz" className="text-[18px]" />
            {mode === 'astrologer' ? 'Customer Sanctuary' : 'Acharya Console'}
          </Link>
        ) : null}
        <Link
          href="/book?instant=true"
          onClick={onNavigate}
          className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-tertiary-container text-on-tertiary-container font-bold text-label-md hover:brightness-110 transition-all"
        >
          <MaterialIcon name="support_agent" className="text-[18px]" />
          <TrialText fallback="Book a Chat">First Chat FREE</TrialText>
        </Link>
      </div>
    </div>
  );
}

export function DashboardSidebar({ mode = 'customer' }: { mode?: 'customer' | 'astrologer' }) {
  return (
    <aside className="hidden lg:flex fixed left-0 top-0 h-full w-64 bg-surface-container-lowest z-40 flex-col pt-6 pb-6 px-3 shadow-[2px_0_12px_rgba(0,0,0,0.5)] border-r border-outline-variant/40">
      <SidebarNavContent mode={mode} />
    </aside>
  );
}

export function DashboardShell({
  mode = 'customer',
  children,
}: {
  mode?: 'customer' | 'astrologer';
  children: React.ReactNode;
}) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const { user, language, toggleLanguage } = useAuthStore();

  return (
    <div className="theme-dashboard min-h-screen bg-background text-on-surface flex flex-col lg:flex-row">
      <DashboardSidebar mode={mode} />

      <div className="flex-1 lg:ml-64 flex flex-col min-w-0">
        {/* Top bar matching Stitch Dashboard Shell */}
        <header className="sticky top-0 z-30 h-16 bg-surface-container-lowest/95 backdrop-blur-md border-b border-outline-variant/40 px-4 md:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open dashboard menu"
              className="lg:hidden p-2 rounded-lg bg-surface-container border border-outline-variant text-on-surface"
            >
              <MaterialIcon name="menu" className="text-[20px]" />
            </button>
            <div className="hidden sm:flex items-center gap-5 text-label-md text-on-surface-variant">
              <Link href="/book" className="hover:text-primary transition-colors">
                Consultations
              </Link>
              <Link href="/horoscope" className="hover:text-primary transition-colors">
                Horoscope
              </Link>
              <Link href="/free-kundli" className="hover:text-primary transition-colors">
                Free Kundli
              </Link>
              <Link href="/panchang" className="hover:text-primary transition-colors">
                Panchang
              </Link>
              <Link href="/help" className="hover:text-primary transition-colors">
                Support
              </Link>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={toggleLanguage}
              className="px-2.5 py-1 rounded-lg bg-surface-container border border-outline-variant text-xs font-semibold text-on-surface"
            >
              {language === 'en' ? 'EN / हिं' : 'हिं / EN'}
            </button>
            {mode === 'customer' && (
              <Link
                href="/wallet"
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-surface-container border border-outline-variant text-xs font-bold text-primary"
              >
                <MaterialIcon name="account_balance_wallet" className="text-[16px]" />
                <span>{formatInrFromPaise(user?.walletBalancePaise ?? 0)}</span>
                <span className="text-tertiary ml-0.5">+ Add</span>
              </Link>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 md:p-8 max-w-6xl w-full">{children}</main>
      </div>

      <Drawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title={mode === 'astrologer' ? 'Acharya Console' : 'Vedic Sanctuary'}
        side="left"
      >
        <SidebarNavContent mode={mode} onNavigate={() => setDrawerOpen(false)} />
      </Drawer>
    </div>
  );
}
