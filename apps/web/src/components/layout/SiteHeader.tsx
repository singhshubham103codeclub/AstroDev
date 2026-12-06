'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { MaterialIcon } from '@astrodev/ui';
import { formatInrFromPaise } from '@astrodev/utils';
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
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const { user, language, toggleLanguage } = useAuthStore();

  return (
    <div className="fixed top-0 left-0 right-0 z-50 flex flex-col">
      {/* Top Announcement Bar */}
      <div className="w-full bg-[#f7ee7a] py-1.5 px-4 text-center text-[#1c1304] text-xs font-bold flex items-center justify-center gap-1.5 tracking-wide shadow-md">
        <MaterialIcon name="star" className="text-sm font-bold leading-none text-[#1c1304]" />
        <span>
          {language === 'hi'
            ? 'पहली चैट मुफ़्त है — वैदिक मार्गदर्शन का अनुभव करें'
            : 'First Chat is FREE — no payment needed to try Vedic Guidance'}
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

          <nav className="hidden xl:flex items-center gap-6">
            {NAV_ITEMS.map((item) => {
              const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={
                    active
                      ? 'transition-colors py-1 text-[#f7ee7a] font-bold font-label-md text-label-md'
                      : 'font-label-md text-label-md text-[#c5b49d] hover:text-white transition-colors py-1'
                  }
                >
                  {language === 'hi' ? item.labelHi : item.label}
                </Link>
              );
            })}
          </nav>

          <div className="flex items-center gap-2.5 md:gap-3.5 flex-shrink-0">
            <button
              type="button"
              onClick={toggleLanguage}
              aria-label="Toggle language"
              className="px-2.5 py-1.5 rounded-lg bg-[#241a09] border border-[#3f301d] text-[#f3e0c4] font-label-md text-label-md hover:bg-[#33240e] transition-colors"
            >
              {language === 'en' ? 'अ/A' : 'A/अ'}
            </button>

            <Link
              href="/wallet"
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#241a09] border border-[#3f301d] font-label-md text-label-md text-[#f3e0c4] shadow-inner hover:border-[#f08a2c]/60 transition-colors"
            >
              <MaterialIcon name="account_balance_wallet" className="text-base text-[#f08a2c]" />
              <span>{formatInrFromPaise(user?.walletBalancePaise ?? 0)}</span>
            </Link>

            {user ? (
              <Link
                href="/dashboard"
                className="hidden sm:inline-flex items-center gap-2 font-label-md text-label-md text-[#f3e0c4] font-semibold px-3 py-2 rounded-lg hover:bg-[#241a09] transition-colors"
              >
                <MaterialIcon name="space_dashboard" className="text-[18px] text-[#f7ee7a]" />
                <span>{user.fullName.split(' ')[0]}</span>
              </Link>
            ) : (
              <Link
                href="/login"
                className="hidden sm:inline-flex font-label-md text-label-md text-[#f3e0c4] font-semibold px-3 py-2 rounded-lg hover:bg-[#241a09] transition-colors"
              >
                Sign In
              </Link>
            )}

            <Link
              href="/book?instant=true"
              className="h-10 md:h-11 px-4 md:px-6 rounded-full bg-[#f7ee7a] text-[#1c1304] font-label-md text-label-md font-bold inline-flex items-center justify-center hover:brightness-105 active:scale-95 transition-all shadow-[0_0_18px_rgba(247,238,122,0.35)] btn-shimmer whitespace-nowrap"
            >
              First Chat FREE
            </Link>

            <button
              type="button"
              onClick={() => setMobileOpen((v) => !v)}
              aria-label="Toggle navigation menu"
              className="xl:hidden p-2 rounded-lg bg-[#241a09] border border-[#3f301d] text-[#f3e0c4]"
            >
              <MaterialIcon name={mobileOpen ? 'close' : 'menu'} className="text-[22px]" />
            </button>
          </div>
        </div>

        {/* Mobile / Tablet Drawer */}
        {mobileOpen ? (
          <div className="xl:hidden border-t border-[#3f301d] bg-[#150d01] px-4 py-4 space-y-2">
            {NAV_ITEMS.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className="block px-3 py-2.5 rounded-lg text-body-md text-[#f3e0c4] hover:bg-[#241a09]"
              >
                {language === 'hi' ? item.labelHi : item.label}
              </Link>
            ))}
            <div className="pt-2 border-t border-[#3f301d] flex items-center gap-3">
              <Link
                href={user ? '/dashboard' : '/login'}
                onClick={() => setMobileOpen(false)}
                className="flex-1 text-center py-2.5 rounded-lg bg-[#241a09] border border-[#3f301d] text-[#f3e0c4] font-semibold"
              >
                {user ? 'Dashboard' : 'Sign In'}
              </Link>
              <Link
                href="/astrologer-panel"
                onClick={() => setMobileOpen(false)}
                className="flex-1 text-center py-2.5 rounded-lg bg-[#241a09] border border-[#3f301d] text-[#f7ee7a] font-semibold"
              >
                Acharya Panel
              </Link>
            </div>
          </div>
        ) : null}
      </header>
    </div>
  );
}
