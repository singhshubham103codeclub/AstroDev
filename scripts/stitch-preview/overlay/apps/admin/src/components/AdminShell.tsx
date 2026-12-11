'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Badge, Button, Card, Drawer, Input, MaterialIcon, useToast } from '@astrodev/ui';
import { useAdminAuth } from './AdminProviders';

interface NavGroup {
  label: string;
  items: Array<{ href: string; label: string; icon: string }>;
}

const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Sansthan Core',
    items: [
      { href: '/', label: 'Overview', icon: 'space_dashboard' },
      { href: '/astrologers', label: 'Astrologer Profile', icon: 'verified_user' },
      { href: '/services', label: 'Services & Pricing', icon: 'design_services' },
    ],
  },
  {
    label: 'Seekers & Consultations',
    items: [
      { href: '/customers', label: 'Customers', icon: 'group' },
      { href: '/bookings', label: 'Bookings', icon: 'event_note' },
      { href: '/consultations', label: 'Live Consultations', icon: 'videocam' },
      { href: '/reviews', label: 'Reviews', icon: 'reviews' },
      { href: '/tickets', label: 'Support Tickets', icon: 'support_agent' },
    ],
  },
  {
    label: 'Finance & Governance',
    items: [
      { href: '/payments', label: 'Payments', icon: 'payments' },
      { href: '/wallets', label: 'Wallets', icon: 'account_balance_wallet' },
      { href: '/refunds', label: 'Refunds', icon: 'currency_rupee' },
      { href: '/notifications', label: 'Notifications', icon: 'campaign' },
      { href: '/reports', label: 'Reports & Analytics', icon: 'analytics' },
      { href: '/audit-logs', label: 'Audit Logs', icon: 'history_edu' },
      { href: '/settings', label: 'Settings & Health', icon: 'settings' },
    ],
  },
];

function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  const { user, isLiveBackend, logout } = useAdminAuth();

  return (
    <div className="flex flex-col h-full">
      <Link href="/" onClick={onNavigate} className="flex items-center gap-2.5 px-3 mb-6">
        <div className="w-9 h-9 rounded-xl bg-primary-container flex items-center justify-center text-on-primary-container shadow-[0_2px_10px_rgba(217,150,26,0.35)]">
          <MaterialIcon name="flare" className="text-[22px]" />
        </div>
        <div>
          <div className="font-display text-headline-md text-primary leading-tight">AstroDev</div>
          <div className="text-[11px] uppercase tracking-widest text-secondary font-semibold">
            Sansthan Admin
          </div>
        </div>
      </Link>

      <nav className="flex-1 space-y-5 overflow-y-auto pr-1">
        {NAV_GROUPS.map((group) => (
          <div key={group.label} className="space-y-1">
            <div className="px-3 text-[11px] uppercase tracking-widest text-outline font-semibold">
              {group.label}
            </div>
            {group.items.map((item) => {
              const active =
                item.href === '/'
                  ? pathname === '/'
                  : pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={onNavigate}
                  className={`flex items-center gap-3 px-3 py-2 rounded-lg text-body-sm transition-colors ${
                    active
                      ? 'bg-primary text-on-primary font-semibold'
                      : 'text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface'
                  }`}
                >
                  <MaterialIcon name={item.icon} className="text-[19px]" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </div>
        ))}
      </nav>

      <div className="mt-4 pt-4 border-t border-outline-variant/50 px-2 space-y-3">
        <div className="rounded-xl bg-surface-container-low border border-outline-variant/40 p-3 space-y-1">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-on-surface truncate">
              {user?.fullName ?? 'Admin'}
            </span>
            <Badge tone={isLiveBackend ? 'emerald' : 'saffron'}>
              {isLiveBackend ? 'Live' : 'Preview'}
            </Badge>
          </div>
          <div className="text-[11px] text-on-surface-variant truncate">{user?.email}</div>
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          className="w-full"
          onClick={logout}
        >
          <MaterialIcon name="logout" className="text-[16px]" />
          Sign Out
        </Button>
      </div>
    </div>
  );
}

function AdminLoginGate() {
  const { login, enterPreview } = useAdminAuth();
  const toast = useToast();
  const [identifier, setIdentifier] = useState('admin@astrodev.in');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await login(identifier, password);
      toast.success('Authenticated into Sansthan Operations Console.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to authenticate admin account.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="min-h-screen flex items-center justify-center p-4 bg-background">
      <Card elevated className="max-w-md w-full space-y-6">
        <div className="text-center space-y-2">
          <div className="mx-auto w-12 h-12 rounded-2xl bg-primary-container flex items-center justify-center text-on-primary-container shadow-lg">
            <MaterialIcon name="flare" className="text-[28px]" />
          </div>
          <Badge tone="gold">Restricted Operations Portal</Badge>
          <h1 className="font-display text-headline-lg text-on-surface font-bold">
            AstroDev Sansthan Admin
          </h1>
          <p className="text-body-sm text-on-surface-variant">
            This private deployment uses fictional operational data. Open Interactive Preview Mode; do not enter real administrator credentials.
          </p>
        </div>

        {process.env.NEXT_PUBLIC_ASTRODEV_PREVIEW !== '1' ? <form onSubmit={handleSubmit} className="space-y-4">
          <Input
            label="Admin Email or Identifier"
            value={identifier}
            onChange={(e) => setIdentifier(e.target.value)}
            required
          />
          <Input
            label="Password"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••••••"
            required
          />

          {error ? (
            <div className="rounded-lg bg-error-container/60 border border-error/40 px-3 py-2 text-xs text-on-error-container">
              {error}
            </div>
          ) : null}

          <Button type="submit" className="w-full" disabled={loading}>
            {loading ? 'Verifying Credentials...' : 'Sign In to Admin Console'}
          </Button>
        </form> : null}

        <div className="pt-4 border-t border-outline-variant/50 space-y-2 text-center">
          <p className="text-xs text-on-surface-variant">
            Explore the admin console with simulated records and actions.
          </p>
          <Button
            type="button"
            variant="outline"
            className="w-full"
            onClick={() => {
              enterPreview();
              toast.info('Entered Interactive Sandbox Preview mode.');
            }}
          >
            <MaterialIcon name="visibility" className="text-[18px]" />
            Open Interactive Preview Mode
          </Button>
        </div>
      </Card>
    </main>
  );
}

export function AdminShell({
  title,
  subtitle,
  actions,
  children,
}: {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  const { hydrated, isAuthorized, isLiveBackend, enterPreview, logout } = useAdminAuth();
  const [drawerOpen, setDrawerOpen] = useState(false);

  if (!hydrated) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background text-on-surface-variant text-body-md">
        Initializing Sansthan Operations Console...
      </div>
    );
  }

  if (!isAuthorized) {
    return <AdminLoginGate />;
  }

  return (
    <div className="min-h-screen flex bg-background text-on-surface">
      <aside className="hidden lg:flex lg:w-72 flex-col bg-surface-container-lowest border-r border-outline-variant/50 p-4 sticky top-0 h-screen">
        <SidebarContent />
      </aside>

      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 border-b border-outline-variant/50 bg-background/90 backdrop-blur-md px-4 lg:px-8 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open admin menu"
              className="lg:hidden p-2 rounded-lg bg-surface-container border border-outline-variant text-on-surface"
            >
              <MaterialIcon name="menu" className="text-[20px]" />
            </button>
            <div className="min-w-0">
              <h1 className="font-display text-title lg:text-headline-md text-on-surface font-bold truncate">
                {title}
              </h1>
              {subtitle ? (
                <p className="hidden sm:block text-xs text-on-surface-variant truncate">{subtitle}</p>
              ) : null}
            </div>
          </div>

          <div className="flex items-center gap-2 flex-shrink-0">
            {actions ? <div className="hidden sm:flex items-center gap-2">{actions}</div> : null}
            <Badge tone={isLiveBackend ? 'emerald' : 'saffron'}>
              {isLiveBackend ? 'Live' : 'Preview'}
            </Badge>
            {!isLiveBackend ? (
              <Button type="button" size="sm" variant="ghost" onClick={logout} className="hidden sm:inline-flex">
                Switch Account
              </Button>
            ) : (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={enterPreview}
                className="hidden sm:inline-flex"
              >
                Demo
              </Button>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 md:p-8 max-w-7xl w-full space-y-6">
          {actions ? <div className="sm:hidden flex justify-end">{actions}</div> : null}
          {children}
        </main>
      </div>

      <Drawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title="Sansthan Admin"
        side="left"
      >
        <SidebarContent onNavigate={() => setDrawerOpen(false)} />
      </Drawer>
    </div>
  );
}
