import { TicketStatus } from '@astrodev/types';

export interface SupportFormDraft {
  fullName: string;
  mobile: string;
  category: string;
  bookingRef?: string;
  message: string;
}

/** Validate customer support ticket form fields cleanly before API submission. */
export function validateSupportTicketDraft(draft: SupportFormDraft): string | null {
  const fullName = draft.fullName.trim();
  if (fullName.length < 2 || fullName.length > 100) {
    return 'Full name must be between 2 and 100 characters.';
  }

  const normalizedPhone = draft.mobile.trim().replace(/\s+/g, '');
  if (!/^\+?[1-9]\d{9,14}$/.test(normalizedPhone)) {
    return 'Enter a valid mobile number with 10 to 15 digits (e.g. +919876543210).';
  }

  const category = draft.category.trim();
  if (category.length < 2 || category.length > 60) {
    return 'Select a valid support category.';
  }

  const bookingRef = draft.bookingRef?.trim();
  if (bookingRef) {
    if (bookingRef.length > 40 || !/^[A-Za-z0-9_.:-]+$/.test(bookingRef)) {
      return 'Booking/Order reference may contain only letters, digits, hyphens, or dots (max 40 characters).';
    }
  }

  const message = draft.message.trim();
  if (message.length < 8) {
    return 'Please describe your issue in at least 8 characters.';
  }
  if (message.length > 2000) {
    return 'Message must not exceed 2000 characters.';
  }

  return null;
}

/** Map TicketStatus to Badge tone cleanly across Customer & Admin views. */
export function getTicketStatusTone(status: TicketStatus | string): 'saffron' | 'gold' | 'emerald' {
  if (status === TicketStatus.OPEN) return 'saffron';
  if (status === TicketStatus.IN_PROGRESS) return 'gold';
  return 'emerald';
}

/** Human-readable label for support ticket statuses. */
export function formatTicketStatusLabel(status: TicketStatus | string): string {
  if (status === TicketStatus.IN_PROGRESS) return 'In Progress';
  if (status === TicketStatus.RESOLVED) return 'Resolved';
  return 'Open';
}
