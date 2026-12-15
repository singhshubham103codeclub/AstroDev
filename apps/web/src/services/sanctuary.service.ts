import type {
  ApiPaginationMeta,
  AuthUserSummary,
  AutoRechargeConfigResponse,
  AutoRechargeConfigUpdateRequest,
  WalletPolicySummary,
} from '@astrodev/types';
import { apiRequest, apiRequestWithMeta } from '@/lib/api';

export interface SupportTicket {
  id: string;
  fullName: string;
  mobile: string;
  category: string;
  bookingRef?: string;
  message: string;
  status: 'OPEN' | 'IN_PROGRESS' | 'RESOLVED';
  createdAt: string;
}

export interface AutoRechargeConfig {
  enabled: boolean;
  thresholdInr: number;
  topupInr: number;
  paymentMethod: 'UPI' | 'CARD';
}

export interface AstrologerProfilePatch {
  displayName: string;
  title: string;
  lineage: string;
  bio: string;
  experienceYears: number;
  languages: string[];
  specializations: string[];
  chatRatePaisePerMin: number;
  audioRatePaisePerMin: number;
  videoRatePaisePerMin: number;
}

export interface BookingSummaryItem {
  id: string;
  bookingCode: string;
  format: 'CHAT' | 'AUDIO' | 'VIDEO';
  topic: string;
  status: string;
  scheduledStartAt: string;
  scheduledEndAt?: string;
  estimatedPaise: number;
  isInstant?: boolean;
  isFreeTrial?: boolean;
  notes?: string | null;
  service: { id?: string; name: string; slug?: string };
  astrologer?: { displayName: string; slug?: string };
  session?: {
    id: string;
    status: string;
    billedSeconds?: number;
    totalChargedPaise?: number;
    remediesJson?: unknown;
    summaryNote?: string | null;
  } | null;
}

export interface WalletSummaryResponse {
  id: string;
  balancePaise: number;
  lockedPaise: number;
  availablePaise: number;
  recentTransactions: WalletTxItem[];
  policy?: WalletPolicySummary;
}

export interface WalletTxItem {
  id: string;
  type: string;
  amountPaise: number;
  balanceAfterPaise: number;
  description: string;
  createdAt: string;
}

const TICKETS_KEY = 'astrodev_support_tickets';
const ASTROLOGER_PROFILE_KEY = 'astrodev_mock_astrologer_profile';
const ASTROLOGER_BOOKING_STATUS_KEY = 'astrodev_mock_astrologer_booking_statuses';

export async function fetchMe(token?: string | null): Promise<AuthUserSummary> {
  return apiRequest<AuthUserSummary>('/auth/me', { token });
}

export async function fetchWalletSummary(token: string): Promise<WalletSummaryResponse> {
  return apiRequest<WalletSummaryResponse>('/wallet', { token });
}

export async function fetchWalletTransactions(
  token: string,
  page = 1,
  limit = 15,
  filter?: 'ALL' | 'CREDIT' | 'DEBIT' | 'REFUND',
): Promise<{ items: WalletTxItem[]; meta: ApiPaginationMeta }> {
  const params = new URLSearchParams({
    page: String(page),
    limit: String(limit),
  });
  if (filter && filter !== 'ALL') {
    params.set('filter', filter);
  }
  const res = await apiRequestWithMeta<WalletTxItem[]>(`/wallet/transactions?${params.toString()}`, {
    token,
  });
  return {
    items: res.data,
    meta: res.meta ?? { page, limit, total: res.data.length, totalPages: 1 },
  };
}

export async function fetchAutoRechargeConfig(token: string): Promise<AutoRechargeConfigResponse> {
  return apiRequest<AutoRechargeConfigResponse>('/wallet/auto-recharge', { token });
}

export async function updateAutoRechargeConfig(
  token: string,
  input: AutoRechargeConfigUpdateRequest,
): Promise<AutoRechargeConfigResponse> {
  return apiRequest<AutoRechargeConfigResponse>('/wallet/auto-recharge', {
    method: 'PUT',
    token,
    body: JSON.stringify(input),
  });
}

export async function fetchBookingsPage(
  token: string,
  page = 1,
  limit = 20,
): Promise<{ items: BookingSummaryItem[]; meta: ApiPaginationMeta }> {
  const res = await apiRequestWithMeta<BookingSummaryItem[]>(
    `/bookings?page=${page}&limit=${limit}`,
    { token },
  );
  return {
    items: res.data,
    meta: res.meta ?? { page, limit, total: res.data.length, totalPages: 1 },
  };
}

/**
 * Mock adapter for POST /api/v1/support/tickets (not yet exposed by backend).
 */
export async function submitSupportTicket(
  input: Omit<SupportTicket, 'id' | 'status' | 'createdAt'>,
): Promise<SupportTicket> {
  const ticket: SupportTicket = {
    id: `AST-${Math.floor(1000 + Math.random() * 9000)}`,
    ...input,
    status: 'OPEN',
    createdAt: new Date().toISOString(),
  };
  if (typeof window !== 'undefined') {
    try {
      const existing = listSupportTickets();
      window.localStorage.setItem(TICKETS_KEY, JSON.stringify([ticket, ...existing].slice(0, 20)));
    } catch {
      // Ignore storage error
    }
  }
  return ticket;
}

export function listSupportTickets(): SupportTicket[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(TICKETS_KEY);
    return raw ? (JSON.parse(raw) as SupportTicket[]) : [];
  } catch {
    return [];
  }
}

/**
 * @deprecated Stitch preview static fallback; live apps/web uses fetchAutoRechargeConfig/updateAutoRechargeConfig.
 */
export function getAutoRechargeConfig(): AutoRechargeConfig {
  return { enabled: false, thresholdInr: 100, topupInr: 499, paymentMethod: 'UPI' };
}

/**
 * @deprecated Stitch preview static fallback; live apps/web uses updateAutoRechargeConfig.
 */
export function saveAutoRechargeConfig(config: AutoRechargeConfig): AutoRechargeConfig {
  return config;
}

/**
 * Mock adapter for PATCH /api/v1/astrologer-panel/profile (backend currently exposes read-only overview).
 */
export function getAstrologerProfileOverride(): Partial<AstrologerProfilePatch> | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(ASTROLOGER_PROFILE_KEY);
    return raw ? (JSON.parse(raw) as Partial<AstrologerProfilePatch>) : null;
  } catch {
    return null;
  }
}

export async function saveAstrologerProfileOverride(
  patch: AstrologerProfilePatch,
): Promise<AstrologerProfilePatch> {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(ASTROLOGER_PROFILE_KEY, JSON.stringify(patch));
    } catch {
      // Ignore storage error
    }
  }
  return patch;
}

/**
 * Mock adapter for PATCH /api/v1/astrologer-panel/bookings/:id/status until backend adds endpoint.
 */
export function getAstrologerBookingStatusOverrides(): Record<string, string> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(ASTROLOGER_BOOKING_STATUS_KEY);
    return raw ? (JSON.parse(raw) as Record<string, string>) : {};
  } catch {
    return {};
  }
}

export function setAstrologerBookingStatusOverride(bookingId: string, status: string) {
  if (typeof window === 'undefined') return;
  try {
    const map = getAstrologerBookingStatusOverrides();
    map[bookingId] = status;
    window.localStorage.setItem(ASTROLOGER_BOOKING_STATUS_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage error
  }
}
