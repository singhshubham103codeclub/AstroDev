import React from 'react';
import Link from 'next/link';
import { MaterialIcon } from '@astrodev/ui';

const FOOTER_COLUMNS = [
  {
    title: 'Horoscope',
    links: [
      { label: 'Daily Horoscope', href: '/horoscope?period=DAILY' },
      { label: 'Weekly Predictions', href: '/horoscope?period=WEEKLY' },
      { label: 'Monthly Forecast', href: '/horoscope?period=MONTHLY' },
      { label: 'Yearly 2026 Overview', href: '/horoscope?period=YEARLY' },
      { label: 'Kundli Matching (Guna Milan)', href: '/kundli-matching' },
    ],
  },
  {
    title: 'Free Services',
    links: [
      { label: 'Free Janam Kundli', href: '/free-kundli' },
      { label: 'Love & Compatibility Calculator', href: '/love-calculator' },
      { label: 'Moon Sign & Nakshatra Finder', href: '/calculators' },
      { label: 'Today’s Shubh Muhurat & Panchang', href: '/panchang' },
      { label: 'All Services & Sacred Catalog', href: '/services' },
    ],
  },
  {
    title: 'Consultations',
    links: [
      { label: 'Chat with Acharya Dev Sharma', href: '/book?format=CHAT' },
      { label: 'Instant Voice Consultation', href: '/book?format=AUDIO' },
      { label: '1-on-1 Video Kundli Session', href: '/book?format=VIDEO' },
      { label: 'Tarot & Love Guidance', href: '/tarot' },
      { label: 'Book Personal Vedic Pooja', href: '/pooja' },
    ],
  },
  {
    title: 'Corporate & Support',
    links: [
      { label: 'About Acharya Dev Sharma', href: '/astrologer' },
      { label: 'Client Experiences & Reviews', href: '/reviews' },
      { label: 'Terms & Conditions', href: '/terms' },
      { label: 'Privacy & Data Security', href: '/terms#sec-4' },
      { label: '24x7 Vedic Care Support', href: '/help' },
    ],
  },
];

const TRUST_SIGNALS = [
  {
    icon: 'lock',
    title: 'Private & Confidential',
    desc: 'Encrypted birth charts & strict seeker privacy',
  },
  {
    icon: 'verified',
    title: 'Verified Vedic Scholar',
    desc: 'Direct consultations with Acharya Dev Sharma',
  },
  {
    icon: 'verified_user',
    title: '100% Secure Payments',
    desc: 'Double-entry Dakshina ledger & audited refunds',
  },
];

export function SiteFooter() {
  return (
    <footer className="w-full bg-[#0d0701] text-[#c5b49d] border-t border-[#382813]">
      <div className="max-w-[1440px] mx-auto px-4 md:px-8 pt-14 pb-10">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-[#382813] pb-4 text-sm"><span>Private demo environment. All transactions and communications are simulated.</span><div className="flex gap-4"><Link href="/astrologer-panel/">Acharya workspace</Link><a href="/admin/">Admin console</a></div></div>
        {/* Trust Banner matching Stitch Mega Footer */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-12 rounded-2xl bg-[#150d01] border border-[#3f301d]/70 p-5">
          {TRUST_SIGNALS.map((sig) => (
            <div key={sig.title} className="flex items-center gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-[#241a09] border border-[#3f301d] flex items-center justify-center text-[#f7ee7a] flex-shrink-0">
                <MaterialIcon name={sig.icon} className="text-[20px]" />
              </div>
              <div>
                <div className="font-headline-md text-body-md font-bold text-white">{sig.title}</div>
                <div className="text-body-sm text-[#c5b49d]">{sig.desc}</div>
              </div>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8 mb-12">
          {FOOTER_COLUMNS.map((col) => (
            <div key={col.title}>
              <h4 className="font-headline-md text-headline-md text-white mb-4 flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-[#f08a2c]" />
                {col.title}
              </h4>
              <ul className="space-y-2.5">
                {col.links.map((item) => (
                  <li key={item.label} className="font-body-sm text-body-sm">
                    <Link
                      href={item.href}
                      className="text-[#c5b49d] hover:text-[#f7ee7a] transition-colors"
                    >
                      {item.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div className="pt-8 border-t border-[#382813] flex flex-col md:flex-row items-center justify-between gap-4 text-body-sm text-[#7e6c55]">
          <p>© 2026 AstroDev. All Rights Reserved. Consultations with Acharya Dev Sharma.</p>
          <div className="flex flex-wrap items-center gap-4">
            <Link href="/dashboard" className="hover:text-[#f7ee7a]">
              Sanctuary Dashboard
            </Link>
            <span>•</span>
            <Link href="/astrologer-panel" className="hover:text-[#f7ee7a]">
              Acharya Console
            </Link>
            <span>•</span>
            <Link href="/terms" className="hover:text-[#f7ee7a]">
              Terms
            </Link>
            <span>•</span>
            <Link href="/help" className="hover:text-[#f7ee7a]">
              24x7 Support
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
