import React from 'react';
import { SiteHeader } from './SiteHeader';
import { SiteFooter } from './SiteFooter';

export function PublicShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="theme-standard min-h-screen flex flex-col bg-[#110b02] text-[#f3e0c4]">
      <SiteHeader />
      <main className="w-full pt-[112px] flex-1">{children}</main>
      <SiteFooter />
    </div>
  );
}
