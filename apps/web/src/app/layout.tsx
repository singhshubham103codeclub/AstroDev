import React from 'react';
import type { Metadata } from 'next';
import localFont from 'next/font/local';
import { Providers } from '@/components/Providers';
import '@/styles/globals.css';

const epilogue = localFont({
  src: './fonts/epilogue-latin.woff2',
  weight: '100 900',
  style: 'normal',
  display: 'swap',
  variable: '--font-epilogue',
});

const jakarta = localFont({
  src: './fonts/plus-jakarta-sans-latin.woff2',
  weight: '200 800',
  style: 'normal',
  display: 'swap',
  variable: '--font-jakarta',
});

export const metadata: Metadata = {
  title: 'AstroDev — India’s Vedic Astrology Sanctuary with Acharya Dev Sharma',
  description:
    'Consult directly with Acharya Dev Sharma. Generate Free Janam Kundli, Ashtakoot Kundli Matching, Daily Panchang, Tarot, and Vedic Pooja.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`dark ${epilogue.variable} ${jakarta.variable}`}>
      <head>
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:opsz,wght,FILL,GRAD@20..48,100..700,0..1,-50..200&display=swap"
        />
      </head>
      <body className="bg-background font-body-md text-on-surface antialiased selection:bg-secondary-container/30 selection:text-white">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
