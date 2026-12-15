import { afterEach, describe, expect, it, vi } from 'vitest';
import { TicketStatus } from '@astrodev/types';
import {
  formatTicketStatusLabel,
  getTicketStatusTone,
  validateSupportTicketDraft,
} from './support-helpers';
import {
  createCustomerSupportTicket,
  fetchCustomerSupportTickets,
  submitSupportTicket,
} from '@/services/sanctuary.service';

describe('support-helpers & customer support client', () => {
  const originalFetch = globalThis.fetch;
  const originalPreviewEnv = process.env.NEXT_PUBLIC_ASTRODEV_PREVIEW;

  afterEach(() => {
    globalThis.fetch = originalFetch;
    if (originalPreviewEnv === undefined) {
      delete process.env.NEXT_PUBLIC_ASTRODEV_PREVIEW;
    } else {
      process.env.NEXT_PUBLIC_ASTRODEV_PREVIEW = originalPreviewEnv;
    }
    vi.restoreAllMocks();
  });

  it('validates support ticket drafts across valid, malformed, and boundary inputs', () => {
    expect(
      validateSupportTicketDraft({
        fullName: 'Rahul Verma',
        mobile: '+91 98765 43210',
        category: 'Booking & Slots',
        bookingRef: 'AST-2026-8839',
        message: 'Need help rescheduling my slot for tomorrow morning.',
      }),
    ).toBeNull();

    expect(
      validateSupportTicketDraft({
        fullName: 'A',
        mobile: '+919876543210',
        category: 'Wallet & Refunds',
        message: 'Valid length inquiry text here.',
      }),
    ).toContain('Full name');

    expect(
      validateSupportTicketDraft({
        fullName: 'Rahul Verma',
        mobile: 'invalid-phone',
        category: 'Wallet & Refunds',
        message: 'Valid length inquiry text here.',
      }),
    ).toContain('valid mobile');

    expect(
      validateSupportTicketDraft({
        fullName: 'Rahul Verma',
        mobile: '+919876543210',
        category: 'Wallet & Refunds',
        bookingRef: '../bad ref!',
        message: 'Valid length inquiry text here.',
      }),
    ).toContain('Booking/Order reference');

    expect(
      validateSupportTicketDraft({
        fullName: 'Rahul Verma',
        mobile: '+919876543210',
        category: 'Wallet & Refunds',
        message: 'short',
      }),
    ).toContain('at least 8 characters');
  });

  it('maps TicketStatus values to expected badge tones and labels', () => {
    expect(getTicketStatusTone(TicketStatus.OPEN)).toBe('saffron');
    expect(getTicketStatusTone(TicketStatus.IN_PROGRESS)).toBe('gold');
    expect(getTicketStatusTone(TicketStatus.RESOLVED)).toBe('emerald');

    expect(formatTicketStatusLabel(TicketStatus.OPEN)).toBe('Open');
    expect(formatTicketStatusLabel(TicketStatus.IN_PROGRESS)).toBe('In Progress');
    expect(formatTicketStatusLabel(TicketStatus.RESOLVED)).toBe('Resolved');
  });

  it('submits and loads authenticated customer tickets via backend API and surfaces backend errors without fake fallbacks', async () => {
    delete process.env.NEXT_PUBLIC_ASTRODEV_PREVIEW;
    const sampleTicket = {
      id: 'tkt_1',
      ticketCode: 'TKT-2026-AB12CD34',
      userId: 'cust_1',
      fullName: 'Rahul Verma',
      mobile: '+919876543210',
      category: 'Wallet & Refunds',
      bookingRef: null,
      bookingId: null,
      message: 'Where is my promo credit?',
      status: TicketStatus.RESOLVED,
      adminReply: 'Credited to your Dakshina wallet.',
      resolvedBy: null,
      resolvedAt: '2026-12-15T10:00:00.000Z',
      createdAt: '2026-12-15T09:00:00.000Z',
      updatedAt: '2026-12-15T10:00:00.000Z',
    };

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 201,
        json: async () => ({ success: true, data: sampleTicket }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          success: true,
          data: [sampleTicket],
          meta: { page: 1, limit: 5, total: 1, totalPages: 1 },
        }),
      })
      .mockResolvedValueOnce({
        ok: false,
        status: 403,
        json: async () => ({
          success: false,
          error: {
            code: 'BOOKING_FORBIDDEN',
            message: 'You cannot associate a support ticket with another customer booking.',
          },
        }),
      });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const created = await createCustomerSupportTicket('tok_123', {
      fullName: 'Rahul Verma',
      mobile: '+919876543210',
      category: 'Wallet & Refunds',
      message: 'Where is my promo credit?',
    });
    expect(created.ticketCode).toBe('TKT-2026-AB12CD34');

    const listed = await fetchCustomerSupportTickets('tok_123', {
      page: 1,
      limit: 5,
      status: TicketStatus.RESOLVED,
    });
    expect(listed.items).toHaveLength(1);
    expect(listed.items[0]?.adminReply).toBe('Credited to your Dakshina wallet.');
    expect(listed.meta.total).toBe(1);
    expect(fetchMock.mock.calls[1]?.[0]).toContain('/support/tickets?page=1&limit=5&status=RESOLVED');

    await expect(
      createCustomerSupportTicket('tok_123', {
        fullName: 'Rahul Verma',
        mobile: '+919876543210',
        category: 'Booking & Slots',
        bookingRef: 'AST-OTHER-99',
        message: 'Trying foreign booking ref.',
      }),
    ).rejects.toThrow('You cannot associate a support ticket with another customer booking.');

    // Live runtime must never silently write fake localStorage tickets without authentication
    await expect(
      submitSupportTicket({
        fullName: 'Rahul Verma',
        mobile: '+919876543210',
        category: 'Wallet & Refunds',
        message: 'No token submission test.',
      }),
    ).rejects.toThrow('Authentication required');
  });
});
