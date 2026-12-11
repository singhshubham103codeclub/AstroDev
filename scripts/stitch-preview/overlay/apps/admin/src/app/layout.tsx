import React from 'react';
import type { Metadata } from 'next';
import { AdminProviders } from '@/components/AdminProviders';
import './globals.css';

export const metadata: Metadata = {
  robots: { index: false, follow: false },
  title: 'AstroDev Admin — Sansthan Operations & Audit Console',
  description:
    'Manage customers, Acharya operations, bookings, payments, refunds, services, and audit logs.',
};

export default function AdminRootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-background font-sans text-on-surface antialiased">
        <AdminProviders>{children}</AdminProviders>
      </body>
    </html>
  );
}
