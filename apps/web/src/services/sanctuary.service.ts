import type {
  ApiPaginationMeta,
  AuthUserSummary,
  AutoRechargeConfigResponse,
  AutoRechargeConfigUpdateRequest,
  CreateSupportTicketRequest,
  SupportTicketFilterQuery,
  SupportTicketItem,
  WalletPolicySummary,
} from '@astrodev/types';
import { apiRequest, apiRequestWithMeta } from '@/lib/api';

/**
 * @deprecated Legacy alias preserved for static Stitch runtime compatibility. Use SupportTicketItem from @astrodev/types.
 */
export type SupportTicket = SupportTicketItem;

export interface AutoRechargeConfig {
  enabled: boolean;
  thresholdInr: number;
  topupInr: number;
  paymentMethod: 'UPI' | 'CARD';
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

export async function createCustomerSupportTicket(
  token: string,
  input: CreateSupportTicketRequest,
): Promise<SupportTicketItem> {
  return apiRequest<SupportTicketItem>('/support/tickets', {
    method: 'POST',
    token,
    body: JSON.stringify(input),
  });
}

export async function fetchCustomerSupportTickets(
  token: string,
  query: SupportTicketFilterQuery = {},
): Promise<{ items: SupportTicketItem[]; meta: ApiPaginationMeta }> {
  const params = new URLSearchParams();
  if (query.page) params.set('page', String(query.page));
  if (query.limit) params.set('limit', String(query.limit));
  if (query.status) params.set('status', query.status);
  const qs = params.toString();
  const res = await apiRequestWithMeta<SupportTicketItem[]>(
    `/support/tickets${qs ? `?${qs}` : ''}`,
    { token },
  );
  return {
    items: res.data,
    meta: res.meta ?? {
      page: query.page ?? 1,
      limit: query.limit ?? 20,
      total: res.data.length,
      totalPages: 1,
    },
  };
}

/**
 * @deprecated Retained strictly for static Stitch HTML export script (`scripts/stitch-preview/scripts/stitch/runtime.ts`).
 * Production customer workflows MUST call `createCustomerSupportTicket(token, input)`.
 */
export async function submitSupportTicket(
  input: CreateSupportTicketRequest,
  token?: string | null,
): Promise<SupportTicketItem> {
  if (token) {
    return createCustomerSupportTicket(token, input);
  }
  if (process.env.NEXT_PUBLIC_ASTRODEV_PREVIEW === '1') {
    const now = new Date().toISOString();
    return {
      id: `preview_tkt_${Date.now()}`,
      ticketCode: `TKT-PREVIEW-${Math.floor(1000 + Math.random() * 9000)}`,
      userId: null,
      fullName: input.fullName,
      mobile: input.mobile,
      category: input.category,
      bookingRef: input.bookingRef ?? null,
      bookingId: null,
      message: input.message,
      status: 'OPEN' as SupportTicketItem['status'],
      adminReply: null,
      resolvedBy: null,
      resolvedAt: null,
      createdAt: now,
      updatedAt: now,
    };
  }
  throw new Error('Authentication required to submit a support ticket.');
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
