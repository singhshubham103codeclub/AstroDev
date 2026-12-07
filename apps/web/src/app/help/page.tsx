'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  MaterialIcon,
  Select,
  Textarea,
  useToast,
} from '@astrodev/ui';
import { PublicShell } from '@/components/layout/PublicShell';
import {
  listSupportTickets,
  submitSupportTicket,
  type SupportTicket,
} from '@/services/sanctuary.service';

const FAQS = [
  { id: '01', cat: 'Bookings', q: 'How does the First Chat FREE work?', a: 'Every newly verified seeker receives up to 5 minutes of complimentary 1-on-1 chat guidance with Acharya Dev Sharma before per-minute Dakshina billing begins.' },
  { id: '02', cat: 'Wallet', q: 'What happens if my call or chat disconnects?', a: 'Our workspace monitors live heartbeats and stops billing immediately on network loss. Unused balance remains safely in your Dakshina ledger.' },
  { id: '03', cat: 'Kundli', q: 'How are Kundli calculations performed?', a: 'All charts use Lahiri (Chitrapaksha) Ayanamsa with VSOP87/ELP2000 planetary ephemeris coordinates.' },
  { id: '04', cat: 'Bookings', q: 'Can I reschedule or cancel an upcoming slot?', a: 'Yes, open your Consultation Sanctuary Dashboard to reschedule to another open IST slot or cancel with automatic wallet hold release.' },
  { id: '05', cat: 'Wallet', q: 'How are payment refunds handled?', a: 'Eligible refunds are processed cleanly back to your wallet or original payment source with immutable audit logs.' },
  { id: '06', cat: 'Kundli', q: 'What if I do not know my exact birth time?', a: 'Toggle the unknown birth time option on Free Kundli or Book Consultation; Acharya Dev uses 12:00 noon Prashna reference charts.' },
  { id: '07', cat: 'Privacy', q: 'Who can view my birth details and chat transcript?', a: 'Only you and Acharya Dev Sharma during consultation. Data is isolated inside your Sanctuary account.' },
  { id: '08', cat: 'Bookings', q: 'How do Kashi Pooja Sankalp livestreams work?', a: 'After booking your Pooja, you receive your scheduled Muhurat link, live stream access, and Prasad tracking ID.' },
];

export default function HelpPage() {
  const toast = useToast();
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [fullName, setFullName] = useState('');
  const [mobile, setMobile] = useState('');
  const [category, setCategory] = useState('Booking & Slots');
  const [bookingRef, setBookingRef] = useState('');
  const [message, setMessage] = useState('');
  const [submittedTicket, setSubmittedTicket] = useState<SupportTicket | null>(null);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);

  useEffect(() => {
    setTickets(listSupportTickets());
  }, []);

  const filteredFaqs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return FAQS.filter((item) => {
      const matchCat = categoryFilter === 'All' || item.cat === categoryFilter;
      const matchQ =
        !q || item.q.toLowerCase().includes(q) || item.a.toLowerCase().includes(q);
      return matchCat && matchQ;
    });
  }, [search, categoryFilter]);

  async function handleSubmitTicket(e: React.FormEvent) {
    e.preventDefault();
    if (!fullName.trim() || !mobile.trim() || message.trim().length < 8) {
      toast.error('Please enter your name, mobile number, and inquiry details.');
      return;
    }
    const created = await submitSupportTicket({
      fullName: fullName.trim(),
      mobile: mobile.trim(),
      category,
      bookingRef: bookingRef.trim() || undefined,
      message: message.trim(),
    });
    setSubmittedTicket(created);
    setTickets(listSupportTickets());
    setMessage('');
    setBookingRef('');
    toast.success(`Support ticket #${created.id} submitted.`);
  }

  return (
    <PublicShell>
      <div className="max-w-[1200px] mx-auto px-4 md:px-8 py-8 space-y-10">
        {/* Hero Search Card matching index.html_18 */}
        <Card elevated className="space-y-5">
          <Badge tone="emerald">24×7 Sansthan Support Active</Badge>
          <h1 className="font-display text-display-mobile md:text-display text-white">
            How can we guide you today?
          </h1>
          <div className="flex flex-col sm:flex-row gap-3 max-w-2xl">
            <Input
              placeholder="Search FAQs (e.g. Refund, Kundli, Reschedule)..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            {search ? (
              <Button type="button" variant="outline" onClick={() => setSearch('')}>
                Clear
              </Button>
            ) : null}
          </div>
          <div className="flex flex-wrap gap-2">
            {['All', 'Bookings', 'Wallet', 'Kundli', 'Privacy'].map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setCategoryFilter(c)}
                className={`px-3.5 py-1.5 rounded-full text-xs border ${
                  categoryFilter === c
                    ? 'bg-[#f7ee7a] text-[#1c1304] border-[#f7ee7a] font-bold'
                    : 'bg-[#150d01] border-[#3f301d] text-[#c5b49d]'
                }`}
              >
                {c}
              </button>
            ))}
          </div>
        </Card>

        {/* Numbered FAQ Accordion */}
        <section className="space-y-4">
          <h2 className="font-headline-lg text-headline-lg text-white">
            Frequently Asked Questions ({filteredFaqs.length})
          </h2>
          {filteredFaqs.length > 0 ? (
            <div className="space-y-3">
              {filteredFaqs.map((f, idx) => (
                <details
                  key={f.id}
                  open={idx === 0}
                  className="group rounded-2xl bg-[#191004] border border-[#3f301d] p-5"
                >
                  <summary className="cursor-pointer list-none flex items-center justify-between gap-4 font-headline-md text-title text-[#f7ee7a]">
                    <span>
                      <span className="text-[#f08a2c] mr-2">{f.id}.</span>
                      {f.q}
                    </span>
                    <MaterialIcon
                      name="expand_more"
                      className="text-[#c5b49d] group-open:rotate-180 transition-transform"
                    />
                  </summary>
                  <p className="text-body-md text-[#c5b49d] mt-3">{f.a}</p>
                </details>
              ))}
            </div>
          ) : (
            <EmptyState
              icon="help_outline"
              title="No matching FAQ articles"
              description="Submit an inquiry ticket below and our Varanasi desk will assist you within minutes."
            />
          )}
        </section>

        {/* 2-Col Support Helpline + Ticket Form */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <Card className="lg:col-span-5 space-y-4">
            <Badge tone="gold">24×7 Sansthan Helpline</Badge>
            <h2 className="font-headline-md text-headline-md text-white">
              Direct Sanctuary Care Desk
            </h2>
            <p className="text-body-sm text-[#c5b49d]">
              Average chat response: ~90 seconds • Email grievance resolution: under 2 hours.
            </p>
            <div className="rounded-xl bg-[#150d01] border border-[#3f301d] p-4 space-y-1 text-body-sm">
              <div className="text-xs text-[#c5b49d]">Toll-Free Care Line</div>
              <div className="font-headline-md text-title text-[#f7ee7a]">+91 8000-DEV-ASTRO</div>
              <div className="text-xs text-[#c5b49d]">grievance@astrodev.com</div>
            </div>
            <div className="flex flex-wrap gap-3">
              <Link href="/book?instant=true">
                <Button size="sm" variant="tertiary">Chat With Sanctuary</Button>
              </Link>
              <Link href="/terms">
                <Button size="sm" variant="outline">Terms & Refund Policy</Button>
              </Link>
            </div>
          </Card>

          <Card elevated className="lg:col-span-7 space-y-4">
            <h2 className="font-headline-md text-headline-md text-white">
              Submit an Inquiry Ticket
            </h2>
            {submittedTicket ? (
              <div className="rounded-xl bg-[#34ba5e]/15 border border-[#5edf7e]/40 p-4 text-body-sm text-[#5edf7e]">
                Ticket <strong>#{submittedTicket.id}</strong> registered! Our support team will
                reach out on {submittedTicket.mobile}.
              </div>
            ) : null}
            <form onSubmit={handleSubmitTicket} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Input
                  label="Full Name"
                  placeholder="Rahul Verma"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  required
                />
                <Input
                  label="Mobile Number"
                  placeholder="+91 98765 43210"
                  value={mobile}
                  onChange={(e) => setMobile(e.target.value)}
                  required
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Select
                  label="Issue Category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                >
                  <option value="Booking & Slots">Booking & Slots</option>
                  <option value="Wallet & Refunds">Wallet & Refunds</option>
                  <option value="Kundli / Panchang">Kundli / Panchang</option>
                  <option value="Pooja & Prasad">Pooja & Prasad</option>
                </Select>
                <Input
                  label="Booking / Order ID (Optional)"
                  placeholder="#ASTRO-9482"
                  value={bookingRef}
                  onChange={(e) => setBookingRef(e.target.value)}
                />
              </div>
              <Textarea
                label="Message"
                placeholder="Describe your question or issue clearly..."
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                required
              />
              <Button type="submit" shimmer>
                Submit Support Ticket →
              </Button>
            </form>

            {tickets.length > 0 ? (
              <div className="pt-4 border-t border-[#3f301d] space-y-2">
                <div className="text-xs font-semibold text-[#c5b49d]">Your Submitted Tickets</div>
                {tickets.slice(0, 3).map((t) => (
                  <div
                    key={t.id}
                    className="rounded-lg bg-[#150d01] border border-[#3f301d] px-3 py-2 flex items-center justify-between text-xs"
                  >
                    <span className="text-white">
                      <strong>#{t.id}</strong> • {t.category}
                    </span>
                    <Badge tone="gold">{t.status}</Badge>
                  </div>
                ))}
              </div>
            ) : null}
          </Card>
        </div>
      </div>
    </PublicShell>
  );
}
