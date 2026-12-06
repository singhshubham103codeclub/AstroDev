import React from 'react';
import type { Metadata } from 'next';
import { Epilogue, Plus_Jakarta_Sans } from 'next/font/google';
import { Providers } from '@/components/Providers';
import '@/styles/globals.css';

const epilogue = Epilogue({
  subsets: ['latin'],
  weight: ['500', '600', '700', '800'],
  variable: '--font-epilogue',
});

const jakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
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
