'use client';

import { usePlatform } from '@/components/PlatformConfig';
import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Drawer, MaterialIcon } from '@astrodev/ui';
import { UserRole } from '@astrodev/types';
import { formatInrFromPaise } from '@astrodev/utils';
import { apiRequest } from '@/lib/api';
import { useAuthStore } from '@/store/auth.store';

const NAV_ITEMS = [
  { href: '/book', label: 'Consultations', labelHi: 'परामर्श' },
  { href: '/horoscope', label: 'Horoscope', labelHi: 'राशिफल' },
  { href: '/services', label: 'Free Services', labelHi: 'सेवाएँ' },
  { href: '/calculators', label: 'Calculators', labelHi: 'कैलकुलेटर' },
  { href: '/panchang', label: 'Panchang', labelHi: 'पंचांग' },
  { href: '/astrologer', label: 'About', labelHi: 'आचार्य' },
  { href: '/reviews', label: 'Reviews', labelHi: 'समीक्षाएँ' },
];

export function SiteHeader() {
  const { config, offerTrial, retry, notice } = usePlatform();
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const { user, accessToken, language, toggleLanguage, clearSession } = useAuthStore();

  async function handleLogout() {
    await apiRequest('/auth/logout', { method: 'POST', token: accessToken }).catch(() => undefined);
    clearSession();
    setMobileOpen(false);
    router.push('/');
  }

  return (
    <div className="sticky top-0 z-50 flex flex-col">
      {/* Top Announcement Bar matching Stitch web_standard */}
      <div className="w-full bg-[#f7ee7a] py-1.5 px-4 text-center text-[#1c1304] text-xs font-bold flex items-center justify-center gap-1.5 tracking-wide shadow-md">
        <MaterialIcon name="star" className="text-sm font-bold leading-none text-[#1c1304]" />
        <span className="min-w-0 break-words" role="status">
          {config?.maintenanceBanner || (config?.maintenanceMode ? notice : offerTrial
            ? language === 'hi' ? 'पहली चैट के 5 मिनट मुफ़्त' : 'First instant chat • 5 minutes FREE'
            : 'AstroDev • Vedic Guidance')}
          {retry && <button className="ml-2 underline" onClick={() => retry()}>Retry availability</button>}
        </span>
        <MaterialIcon name="star" className="text-sm font-bold leading-none text-[#1c1304]" />
      </div>

      {/* Main Header */}
      <header className="w-full bg-[#150d01]/95 backdrop-blur-md border-b border-[#3f301d]/60 shadow-[0_4px_20px_rgba(0,0,0,0.5)]">
        <div className="h-20 max-w-[1440px] mx-auto px-4 md:px-8 flex items-center justify-between gap-4">
          <Link href="/" className="flex items-center gap-3 flex-shrink-0">
            <img
              src="/images/astrodev-logo.png"
              alt="AstroDev Brand Logo"
              className="h-8 w-auto object-contain brightness-110 drop-shadow-[0_0_8px_rgba(247,238,122,0.3)]"
            />
            <span className="font-headline-md text-headline-md font-extrabold tracking-tight text-white flex items-center">
              Astro<span className="text-[#f08a2c]">Dev</span>
            </span>
          </Link>

          <nav aria-label="Primary Navigation" className="hidden xl:flex items-center gap-6">
            {NAV_ITEMS.map((item) => {
              const active =
                pathname === item.href ||
                pathname.startsWith(`${item.href}/`) ||
                (item.href === '/astrologer' && pathname === '/about');
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={
                    active
                      ? 'transition-colors py-1 text-[#f7ee7a] font-bold font-label-md text-label-md border-b-2 border-[#f7ee7a]'
                      : 'font-label-md text-label-md text-[#c5b49d] hover:text-white transition-colors py-1'
                  }
                >
                  {language === 'hi' ? item.labelHi : item.label}
                </Link>
              );
            })}
          </nav>

          <div className="flex items-center gap-1.5 sm:gap-2 md:gap-3 flex-shrink-0">
            <button
              type="button"
              onClick={toggleLanguage}
              aria-label="Toggle language"
              className="px-2 sm:px-2.5 py-1.5 rounded-lg bg-[#241a09] border border-[#3f301d] text-[#f3e0c4] font-label-md text-xs sm:text-label-md hover:bg-[#33240e] transition-colors"
            >
              {language === 'en' ? 'अ/A' : 'A/अ'}
            </button>

            <Link
              href="/wallet"
              aria-label="Vedic Dakshina Wallet"
              className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#241a09] border border-[#3f301d] font-label-md text-label-md text-[#f3e0c4] shadow-inner hover:border-[#f08a2c]/60 transition-colors"
            >
              <MaterialIcon name="account_balance_wallet" className="text-base text-[#f08a2c]" />
              <span>{formatInrFromPaise(user?.walletBalancePaise ?? 0)}</span>
            </Link>

            {user ? (
              <div className="hidden sm:flex items-center gap-1.5">
                <Link
                  href="/dashboard"
                  className="inline-flex items-center gap-1.5 font-label-md text-label-md text-[#f3e0c4] font-semibold px-3 py-2 rounded-lg hover:bg-[#241a09] transition-colors"
                >
                  <MaterialIcon name="space_dashboard" className="text-[18px] text-[#f7ee7a]" />
                  <span>{user.fullName.split(' ')[0]}</span>
                </Link>
                {(user.role === UserRole.ASTROLOGER || user.role === UserRole.ADMIN) ? (
                  <Link
                    href="/astrologer-panel"
                    className="inline-flex items-center gap-1 font-label-md text-label-md text-[#ffba49] font-semibold px-2.5 py-2 rounded-lg hover:bg-[#241a09] transition-colors"
                  >
                    Acharya
                  </Link>
                ) : null}
              </div>
            ) : (
              <Link
                href="/login"
                className="hidden sm:inline-flex font-label-md text-label-md text-[#f3e0c4] font-semibold px-3 py-2 rounded-lg hover:bg-[#241a09] transition-colors"
              >
                {language === 'hi' ? 'साइन इन' : 'Sign In'}
              </Link>
            )}

            <Link
              href="/book?instant=true"
              className="h-10 md:h-11 px-4 md:px-5 rounded-full bg-[#f7ee7a] text-[#1c1304] font-label-md text-label-md font-bold inline-flex items-center justify-center hover:brightness-105 active:scale-95 transition-all shadow-[0_0_18px_rgba(247,238,122,0.35)] btn-shimmer whitespace-nowrap"
            >
              {offerTrial ? (language === 'hi' ? 'पहली चैट मुफ़्त' : 'First Chat FREE') : (language === 'hi' ? 'परामर्श' : 'Consultations')}
            </Link>

            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="xl:hidden p-2 rounded-lg bg-[#241a09] border border-[#3f301d] text-[#f3e0c4]"
            >
              <MaterialIcon name="menu" className="text-[22px]" />
            </button>
          </div>
        </div>
      </header>

      <Drawer
        open={mobileOpen}
        onClose={() => setMobileOpen(false)}
        title="AstroDev Sanctuary"
        side="right"
      >
        <div className="space-y-2">
          {NAV_ITEMS.map((item) => {
            const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className={
                  active
                    ? 'block px-3.5 py-2.5 rounded-lg bg-[#281b0a] text-[#f7ee7a] font-bold text-body-md'
                    : 'block px-3.5 py-2.5 rounded-lg text-body-md text-[#f3e0c4] hover:bg-[#241a09]'
                }
              >
                {language === 'hi' ? item.labelHi : item.label}
              </Link>
            );
          })}

          <div className="pt-4 mt-4 border-t border-[#3f301d] space-y-2.5">
            <Link
              href="/free-kundli"
              onClick={() => setMobileOpen(false)}
              className="block px-3.5 py-2.5 rounded-lg text-body-md text-[#c5b49d] hover:bg-[#241a09]"
            >
              Free Janam Kundli
            </Link>
            <Link
              href="/kundli-matching"
              onClick={() => setMobileOpen(false)}
              className="block px-3.5 py-2.5 rounded-lg text-body-md text-[#c5b49d] hover:bg-[#241a09]"
            >
              Kundli Matching (36-Guna)
            </Link>
            <Link
              href="/tarot"
              onClick={() => setMobileOpen(false)}
              className="block px-3.5 py-2.5 rounded-lg text-body-md text-[#c5b49d] hover:bg-[#241a09]"
            >
              Tarot Reading
            </Link>
            <Link
              href="/pooja"
              onClick={() => setMobileOpen(false)}
              className="block px-3.5 py-2.5 rounded-lg text-body-md text-[#c5b49d] hover:bg-[#241a09]"
            >
              Vedic Pooja & Anushthan
            </Link>
            <Link
              href="/help"
              onClick={() => setMobileOpen(false)}
              className="block px-3.5 py-2.5 rounded-lg text-body-md text-[#c5b49d] hover:bg-[#241a09]"
            >
              Help Center & Support
            </Link>
          </div>

          <div className="pt-4 mt-4 border-t border-[#3f301d] flex flex-col gap-2.5">
            <Link
              href={user ? '/dashboard' : '/login'}
              onClick={() => setMobileOpen(false)}
              className="w-full text-center py-2.5 rounded-lg bg-[#241a09] border border-[#3f301d] text-[#f3e0c4] font-semibold"
            >
              {user ? 'Customer Dashboard' : 'Sign In / OTP'}
            </Link>
            <Link
              href="/astrologer-panel"
              onClick={() => setMobileOpen(false)}
              className="w-full text-center py-2.5 rounded-lg bg-[#241a09] border border-[#3f301d] text-[#f7ee7a] font-semibold"
            >
              Acharya Panel
            </Link>
            {user ? (
              <button
                type="button"
                onClick={handleLogout}
                className="w-full text-center py-2.5 rounded-lg bg-error-container/50 text-on-error-container font-semibold"
              >
                Logout
              </button>
            ) : null}
          </div>
        </div>
      </Drawer>
    </div>
  );
}
