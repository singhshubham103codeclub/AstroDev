import React from 'react';
import Link from 'next/link';

const FOOTER_COLUMNS = [
  {
    title: 'Horoscope',
    links: [
      { label: 'Daily Horoscope', href: '/horoscope' },
      { label: 'Weekly Predictions', href: '/horoscope?period=WEEKLY' },
      { label: 'Monthly Forecast', href: '/horoscope?period=MONTHLY' },
      { label: 'Today’s Panchang', href: '/panchang' },
      { label: 'Kundli Matching (Guna Milan)', href: '/kundli-matching' },
    ],
  },
  {
    title: 'Sacred Services',
    links: [
      { label: 'Book Live Consultation', href: '/book' },
      { label: 'Acharya Dev Sharma Profile', href: '/astrologer' },
      { label: 'Tarot Card Reading', href: '/tarot' },
      { label: 'Love & Relationship Guidance', href: '/love-guidance' },
      { label: 'Vedic Pooja & Anushthan', href: '/pooja' },
    ],
  },
  {
    title: 'Free Vedic Tools',
    links: [
      { label: 'Free Janam Kundli', href: '/free-kundli' },
      { label: 'All Astrology Calculators', href: '/calculators' },
      { label: 'Love Compatibility Calculator', href: '/love-calculator' },
      { label: 'All Offerings Catalog', href: '/services' },
      { label: 'Vedic Dakshina Wallet', href: '/wallet' },
    ],
  },
  {
    title: 'Sansthan & Governance',
    links: [
      { label: 'Client Experiences & Reviews', href: '/reviews' },
      { label: 'Help Center & Support', href: '/help' },
      { label: 'Terms & Shastric Policy', href: '/terms' },
      { label: 'Customer Dashboard', href: '/dashboard' },
      { label: 'Acharya Console', href: '/astrologer-panel' },
    ],
  },
];

export function SiteFooter() {
  return (
    <footer className="w-full bg-[#0d0701] text-[#c5b49d] border-t border-[#382813]">
      <div className="max-w-[1440px] mx-auto px-4 md:px-8 pt-16 pb-12">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-8 mb-12">
          {FOOTER_COLUMNS.map((col) => (
            <div key={col.title}>
              <h4 className="font-headline-md text-headline-md text-white mb-4 flex items-center gap-1.5">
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

        <div className="pt-8 border-t border-[#382813] flex flex-col sm:flex-row items-center justify-between gap-4 text-body-sm text-[#7e6c55]">
          <p>© 2026 AstroDev Vedic Sanctuary. Direct consultations with Acharya Dev Sharma.</p>
          <div className="flex items-center gap-4">
            <Link href="/terms" className="hover:text-[#f7ee7a]">
              Terms of Service
            </Link>
            <span>•</span>
            <Link href="/help" className="hover:text-[#f7ee7a]">
              Support
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
