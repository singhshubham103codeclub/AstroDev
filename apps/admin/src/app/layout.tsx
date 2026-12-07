import React from 'react';
import type { Metadata } from 'next';
import { AdminProviders } from '@/components/AdminProviders';
import './globals.css';

export const metadata: Metadata = {
  title: 'AstroDev Admin — Sansthan Operations & Audit Console',
  description:
    'Manage customers, Acharya operations, bookings, payments, refunds, services, and audit logs.',
};

export default function AdminRootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <head>
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Epilogue:wght@600;700&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap"
        />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:opsz,wght,FILL,GRAD@24,400,0,0"
        />
      </head>
      <body className="min-h-screen bg-background font-sans text-on-surface antialiased">
        <AdminProviders>{children}</AdminProviders>
      </body>
    </html>
  );
}
