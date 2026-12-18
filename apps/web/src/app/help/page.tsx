'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { TicketStatus, type SupportTicketItem } from '@astrodev/types';
import { formatIstDateTime } from '@astrodev/utils';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  MaterialIcon,
  Pagination,
  Select,
  Textarea,
  useToast,
} from '@astrodev/ui';
import { PublicShell } from '@/components/layout/PublicShell';
import {
  formatTicketStatusLabel,
  getTicketStatusTone,
  validateSupportTicketDraft,
} from '@/lib/support-helpers';
import {
  createCustomerSupportTicket,
  fetchCustomerSupportTickets,
} from '@/services/sanctuary.service';
import { useAuthStore } from '@/store/auth.store';

const FAQS = [
  { id: '01', cat: 'Bookings', q: 'How does the First Chat FREE work?', a: 'When available, the booking page shows eligible seekers a one-time trial of up to five minutes on instant chat. Continuing at the paid rate requires authorization.' },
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
  const queryClient = useQueryClient();
  const { user, accessToken, hydrated } = useAuthStore();

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [fullName, setFullName] = useState('');
  const [mobile, setMobile] = useState('');
  const [category, setCategory] = useState('Booking & Slots');
  const [bookingRef, setBookingRef] = useState('');
  const [message, setMessage] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [submittedTicket, setSubmittedTicket] = useState<SupportTicketItem | null>(null);
  const [ticketStatusFilter, setTicketStatusFilter] = useState<'ALL' | TicketStatus>('ALL');
  const [ticketPage, setTicketPage] = useState(1);

  useEffect(() => {
    if (user?.fullName && !fullName) setFullName(user.fullName);
    if (user?.phone && !mobile) setMobile(user.phone);
  }, [user, fullName, mobile]);

  const ticketsQuery = useQuery({
    queryKey: ['support-tickets', accessToken, ticketStatusFilter, ticketPage],
    queryFn: () =>
      fetchCustomerSupportTickets(accessToken!, {
        page: ticketPage,
        limit: 5,
        status: ticketStatusFilter === 'ALL' ? undefined : ticketStatusFilter,
      }),
    enabled: Boolean(accessToken),
  });

  const submitMutation = useMutation({
    mutationFn: (payload: {
      fullName: string;
      mobile: string;
      category: string;
      bookingRef?: string;
      message: string;
    }) => createCustomerSupportTicket(accessToken!, payload),
    onSuccess: async (created) => {
      setSubmittedTicket(created);
      setFormError(null);
      setMessage('');
      setBookingRef('');
      setTicketPage(1);
      await queryClient.invalidateQueries({ queryKey: ['support-tickets'] });
      toast.success(`Support ticket ${created.ticketCode} submitted.`);
    },
    onError: (err) => {
      const msg = err instanceof Error ? err.message : 'Unable to submit support ticket right now.';
      setFormError(msg);
      toast.error(msg);
    },
  });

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
    setFormError(null);
    if (!accessToken) {
      setFormError('Please sign in to submit a tracked support ticket.');
      toast.error('Please sign in first.');
      return;
    }

    const normalizedMobile = mobile.trim().replace(/\s+/g, '');
    const draftError = validateSupportTicketDraft({
      fullName,
      mobile: normalizedMobile,
      category,
      bookingRef: bookingRef.trim() || undefined,
      message,
    });
    if (draftError) {
      setFormError(draftError);
      toast.error(draftError);
      return;
    }

    await submitMutation.mutateAsync({
      fullName: fullName.trim(),
      mobile: normalizedMobile,
      category,
      bookingRef: bookingRef.trim() || undefined,
      message: message.trim(),
    });
  }

  const tickets = ticketsQuery.data?.items ?? [];
  const ticketsMeta = ticketsQuery.data?.meta;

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
            {!accessToken && hydrated ? (
              <div className="rounded-xl bg-[#150d01] border border-[#f08a2c]/40 p-4 space-y-3 text-body-sm text-[#f3e0c4]">
                <p>
                  Sign in to your Sanctuary account to submit tracked support tickets, link your bookings
                  securely, and view official Sansthan replies.
                </p>
                <Link href="/login?next=/help">
                  <Button size="sm" variant="outline">
                    Sign In to Submit & Track Tickets
                  </Button>
                </Link>
              </div>
            ) : null}
            {submittedTicket ? (
              <div className="rounded-xl bg-[#34ba5e]/15 border border-[#5edf7e]/40 p-4 text-body-sm text-[#5edf7e]">
                Ticket <strong>{submittedTicket.ticketCode}</strong> registered cleanly in our desk
                queue! We will track updates here and notify you for {submittedTicket.mobile}.
              </div>
            ) : null}
            {formError ? (
              <div
                role="alert"
                className="rounded-xl bg-error/15 border border-error/40 px-4 py-3 text-body-sm text-error"
              >
                {formError}
              </div>
            ) : null}
            <form onSubmit={handleSubmitTicket} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Input
                  label="Full Name"
                  placeholder="Rahul Verma"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  disabled={!accessToken}
                  required
                />
                <Input
                  label="Mobile Number"
                  placeholder="+919876543210"
                  value={mobile}
                  onChange={(e) => setMobile(e.target.value)}
                  disabled={!accessToken}
                  required
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Select
                  label="Issue Category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  disabled={!accessToken}
                >
                  <option value="Booking & Slots">Booking & Slots</option>
                  <option value="Wallet & Refunds">Wallet & Refunds</option>
                  <option value="Kundli / Panchang">Kundli / Panchang</option>
                  <option value="Pooja & Prasad">Pooja & Prasad</option>
                </Select>
                <Input
                  label="Booking / Order ID (Optional)"
                  placeholder="AST-2026-8839"
                  value={bookingRef}
                  onChange={(e) => setBookingRef(e.target.value)}
                  disabled={!accessToken}
                />
              </div>
              <Textarea
                label="Message"
                placeholder="Describe your question or issue clearly..."
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                disabled={!accessToken}
                required
              />
              <Button
                type="submit"
                shimmer
                disabled={!accessToken || submitMutation.isPending}
                isLoading={submitMutation.isPending}
              >
                Submit Support Ticket →
              </Button>
            </form>

            {accessToken ? (
              <div className="pt-4 border-t border-[#3f301d] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-semibold text-[#c5b49d]">
                    Your Submitted Tickets {ticketsMeta ? `(${ticketsMeta.total})` : ''}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        { key: 'ALL', label: 'All' },
                        { key: TicketStatus.OPEN, label: 'Open' },
                        { key: TicketStatus.IN_PROGRESS, label: 'In Progress' },
                        { key: TicketStatus.RESOLVED, label: 'Resolved' },
                      ] as const
                    ).map((item) => (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() => {
                          setTicketStatusFilter(item.key);
                          setTicketPage(1);
                        }}
                        className={`px-2.5 py-1 rounded-full text-[11px] border ${
                          ticketStatusFilter === item.key
                            ? 'bg-[#f7ee7a] text-[#1c1304] border-[#f7ee7a] font-bold'
                            : 'bg-[#150d01] border-[#3f301d] text-[#c5b49d]'
                        }`}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                </div>

                {ticketsQuery.isLoading ? (
                  <p className="text-xs text-[#c5b49d]">Loading your support ticket history...</p>
                ) : ticketsQuery.isError ? (
                  <div className="rounded-lg bg-error/10 border border-error/40 p-3 flex items-center justify-between gap-2 text-xs text-error">
                    <span>
                      {ticketsQuery.error instanceof Error
                        ? ticketsQuery.error.message
                        : 'Could not load support tickets.'}
                    </span>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => void ticketsQuery.refetch()}
                    >
                      Retry
                    </Button>
                  </div>
                ) : tickets.length === 0 ? (
                  <p className="text-xs text-[#c5b49d]">
                    No support tickets found for the selected status filter.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {tickets.map((t) => (
                      <div
                        key={t.id}
                        className="rounded-xl bg-[#150d01] border border-[#3f301d] p-3.5 space-y-2 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="text-white">
                            <strong className="font-mono text-[#f7ee7a]">{t.ticketCode}</strong> •{' '}
                            {t.category}
                            {t.bookingRef ? (
                              <span className="ml-2 font-mono text-[#f08a2c]">
                                ({t.bookingRef})
                              </span>
                            ) : null}
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="text-[11px] text-[#c5b49d]">
                              {formatIstDateTime(t.createdAt)}
                            </span>
                            <Badge tone={getTicketStatusTone(t.status)}>
                              {formatTicketStatusLabel(t.status)}
                            </Badge>
                          </div>
                        </div>
                        <p className="text-[#c5b49d] whitespace-pre-line">{t.message}</p>
                        {t.adminReply ? (
                          <div className="rounded-lg bg-[#191004] border border-[#5edf7e]/40 p-2.5 space-y-1">
                            <div className="text-[11px] font-semibold text-[#5edf7e]">
                              Official Support Desk Reply
                              {t.resolvedAt ? ` • Resolved ${formatIstDateTime(t.resolvedAt)}` : ''}
                            </div>
                            <p className="text-[#f3e0c4] whitespace-pre-line">{t.adminReply}</p>
                          </div>
                        ) : null}
                      </div>
                    ))}
                    {ticketsMeta && ticketsMeta.totalPages > 1 ? (
                      <Pagination
                        page={ticketsMeta.page}
                        totalPages={ticketsMeta.totalPages}
                        onPageChange={setTicketPage}
                      />
                    ) : null}
                  </div>
                )}
              </div>
            ) : null}
          </Card>
        </div>
      </div>
    </PublicShell>
  );
}
