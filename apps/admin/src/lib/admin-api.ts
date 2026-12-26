import {
  PaymentStatus,
  RefundTarget,
  ServiceCategory,
  UserRole,
  type AdminCustomerListResponse,
  type AdminCustomerStatusUpdateRequest,
  type AdminCustomerSummary,
  type AdminAstrologerUpdateRequest,
  type AdminBookingsFilterQuery,
  type AdminBookingStatusUpdateRequest,
  type AdminConsultationStats,
  type AdminConsultationsFilterQuery,
  type AdminForceEndConsultationRequest,
  type AdminModerateConsultationRequest,
  type AdminServicesFilterQuery,
  type AstrologerProfileSummary,
  type AdminRefundsFilterQuery,
  type PlatformSettingSummary,
  type PatchPlatformSettingsRequest,
  type AstrologerPayoutItem, type AdminUpdatePayoutStatusRequest, type PayoutStatus,
  type AdminReviewItem,
  type AdminReviewsFilterQuery,
  type AdminReviewSummaryStats,
  type AdminReviewListResponse,
  type AdminModerateReviewRequest,
  type ReviewPageMeta,
  type AdminSupportTicketItem,
  type AdminTicketFilterQuery,
  type AdminUpdateSupportTicketRequest,
  type ApiPaginationMeta,
} from '@astrodev/types';
import { AuthHttpError, createAuthFetchClient, type RefreshedSessionData } from '@astrodev/utils';

export const ADMIN_API_URL =
  process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1';

interface AdminAuthHandlers {
  getAccessToken?: () => string | null | undefined;
  onSessionRefreshed?: (session: RefreshedSessionData) => void;
  onRefreshFailed?: () => void;
}

let adminAuthHandlers: AdminAuthHandlers = {};

export function configureAdminAuthHandlers(handlers: AdminAuthHandlers): void {
  adminAuthHandlers = handlers;
}

const adminAuthClient = createAuthFetchClient({
  baseUrl: ADMIN_API_URL,
  getAccessToken: () => adminAuthHandlers.getAccessToken?.(),
  onSessionRefreshed: (session) => adminAuthHandlers.onSessionRefreshed?.(session),
  onRefreshFailed: () => adminAuthHandlers.onRefreshFailed?.(),
});

export interface AdminUser {
  id: string;
  fullName: string;
  email: string;
  phone?: string;
  role: UserRole;
}

export interface AdminAuditLogItem {
  id: string;
  action: string;
  entityType: string;
  entityId: string;
  beforeJson?: unknown;
  afterJson?: unknown;
  ipAddress?: string | null;
  createdAt: string;
  actor: { fullName: string; email?: string };
}

export interface AdminAnalyticsResponse {
  metrics: {
    totalUsers: number;
    totalBookings: number;
    grossRevenuePaise: number;
    capturedPaymentCount: number;
    totalRefundedPaise: number;
    refundCount: number;
  };
  recentLogs: AdminAuditLogItem[];
}

export interface AdminCustomerItem {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  isActive: boolean;
  deletedAt: string | null;
  createdAt: string;
  role: { code: string; name: string };
  wallet: { id: string; balancePaise: number; lockedPaise: number } | null;
}

export interface AdminBookingItem {
  id: string;
  bookingCode: string;
  format: 'CHAT' | 'AUDIO' | 'VIDEO';
  topic: string;
  notes?: string | null;
  status: string;
  scheduledStartAt: string;
  scheduledEndAt?: string;
  estimatedPaise: number;
  holdPaise?: number;
  isInstant?: boolean;
  isFreeTrial?: boolean;
  cancellationNote?: string | null;
  user: { id: string; fullName: string; phone: string };
  service: { id: string; name: string; slug: string };
  astrologer: { id: string; displayName: string };
  session?: {
    id: string;
    status: string;
    startedAt?: string | null;
    endedAt?: string | null;
    billedSeconds?: number;
    totalChargedPaise?: number;
    endReason?: string | null;
    remediesJson?: unknown;
    summaryNote?: string | null;
  } | null;
}

export interface AdminRefundRecord {
  id: string;
  paymentId: string | null;
  userId?: string;
  amountPaise: number;
  reason: string;
  status: string;
  refundTarget?: RefundTarget | string;
  gatewayRefundId?: string | null;
  createdAt: string;
  updatedAt?: string;
  payment?: { id: string; gatewayOrderId: string; amountPaise: number } | null;
  user?: { id: string; fullName: string; email: string | null };
}

export interface AdminPaymentItem {
  id: string;
  userId: string;
  provider: string;
  gatewayOrderId: string;
  gatewayPaymentId?: string | null;
  amountPaise: number;
  bonusPaise: number;
  status: PaymentStatus | string;
  paymentMethod?: string | null;
  createdAt: string;
  user: { id: string; fullName: string; email: string };
  refunds: AdminRefundRecord[];
}

export interface AdminServiceItem {
  id: string;
  slug: string;
  name: string;
  category: ServiceCategory | string;
  description: string;
  durationMinutes: number;
  pricePaise: number;
  ratePerMinPaise?: number | null;
  isActive: boolean;
}

export interface AdminAstrologerItem {
  id: string;
  slug: string;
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
  ratingAvg: number;
  totalConsultations: number;
  isOnline: boolean;
  verifiedStatus: 'VERIFIED' | 'REVIEW';
}

export interface AdminSupportTicket {
  id: string;
  fullName: string;
  mobile: string;
  category: string;
  bookingRef?: string;
  message: string;
  status: 'OPEN' | 'IN_PROGRESS' | 'RESOLVED';
  adminReply?: string;
  createdAt: string;
}

export interface AdminBroadcastItem {
  id: string;
  title: string;
  audience: 'ALL' | 'SEEKERS' | 'ASTROLOGER';
  channel: 'IN_APP' | 'EMAIL' | 'PUSH';
  body: string;
  sentAt: string;
  recipientCount: number;
}

export interface WalletAdjustmentEntry {
  id: string;
  userId: string;
  userName: string;
  direction: 'CREDIT' | 'DEBIT';
  amountPaise: number;
  reason: string;
  createdAt: string;
}

export async function fetchCustomers(token: string, page: number): Promise<AdminCustomerListResponse> {
  const { data, meta } = await adminRequestWithMeta<AdminCustomerSummary[], ApiPaginationMeta>(
    `/admin/customers?page=${page}&limit=20`, token, { cache: 'no-store' },
  );
  if (!meta || !Array.isArray(data)) throw new Error('Customer directory unavailable.');
  return { items: data, meta };
}

export function updateCustomerStatus(token: string, id: string, changes: AdminCustomerStatusUpdateRequest) {
  return adminRequest<AdminCustomerSummary>(`/admin/customers/${encodeURIComponent(id)}/status`, token, {
    method: 'PATCH',
    body: JSON.stringify(changes),
  });
}

export function fetchPrimaryAstrologer(token: string) {
  return adminRequest<AdminAstrologerItem>('/astrologers/primary', token, { cache: 'no-store' });
}

export function updateAdminAstrologer(
  token: string,
  id: string,
  changes: AdminAstrologerUpdateRequest,
) {
  return adminRequest<AstrologerProfileSummary>(
    `/admin/astrologers/${encodeURIComponent(id)}`,
    token,
    {
      method: 'PATCH',
      body: JSON.stringify(changes),
    },
  );
}

export async function fetchAdminServices(
  token: string,
  query: AdminServicesFilterQuery = {},
): Promise<{ items: AdminServiceItem[]; meta: ApiPaginationMeta }> {
  const params = new URLSearchParams();
  if (query.page) params.set('page', String(query.page));
  if (query.limit) params.set('limit', String(query.limit));
  if (query.category) params.set('category', query.category);
  if (query.isActive !== undefined) params.set('isActive', String(query.isActive));
  if (query.search) params.set('search', query.search);
  const qs = params.toString();
  const res = await adminRequestWithMeta<AdminServiceItem[], ApiPaginationMeta>(
    `/admin/services${qs ? `?${qs}` : ''}`,
    token,
    { cache: 'no-store' },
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

export function upsertAdminService(
  token: string,
  payload: {
    slug: string;
    name: string;
    category: ServiceCategory | string;
    description: string;
    durationMinutes: number;
    pricePaise: number;
    ratePerMinPaise?: number | null;
  },
) {
  return adminRequest<AdminServiceItem>('/admin/services', token, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function toggleAdminService(token: string, id: string) {
  return adminRequest<AdminServiceItem>(`/admin/services/${encodeURIComponent(id)}/toggle`, token, {
    method: 'PATCH',
  });
}

export async function fetchAdminBookings(
  token: string,
  query: AdminBookingsFilterQuery = {},
): Promise<{ items: AdminBookingItem[]; meta: ApiPaginationMeta }> {
  const params = new URLSearchParams();
  if (query.page) params.set('page', String(query.page));
  if (query.limit) params.set('limit', String(query.limit));
  if (query.status) params.set('status', query.status);
  if (query.format) params.set('format', query.format);
  if (query.search) params.set('search', query.search);
  if (query.from) params.set('from', query.from);
  if (query.to) params.set('to', query.to);
  const qs = params.toString();
  const res = await adminRequestWithMeta<AdminBookingItem[], ApiPaginationMeta>(
    `/admin/bookings${qs ? `?${qs}` : ''}`,
    token,
    { cache: 'no-store' },
  );
  if (!res.meta || !Array.isArray(res.data)) {
    throw new Error('Booking directory unavailable.');
  }
  return { items: res.data, meta: res.meta };
}

export function updateAdminBookingStatus(
  token: string,
  id: string,
  input: AdminBookingStatusUpdateRequest,
) {
  return adminRequest<AdminBookingItem>(
    `/admin/bookings/${encodeURIComponent(id)}/status`,
    token,
    {
      method: 'PATCH',
      body: JSON.stringify(input),
    },
  );
}

export interface AdminConsultationItem {
  id: string;
  bookingId: string;
  astrologerId: string;
  format: 'CHAT' | 'AUDIO' | 'VIDEO';
  status: string;
  ratePaisePerMin: number;
  startedAt: string | null;
  endedAt: string | null;
  pausedAt: string | null;
  totalPausedSeconds: number;
  freeTrialSeconds: number;
  billedSeconds: number;
  totalChargedPaise: number;
  endReason: string | null;
  isFlagged: boolean;
  moderatorNote: string | null;
  remediesJson?: unknown;
  summaryNote?: string | null;
  createdAt: string;
  updatedAt: string;
  booking: {
    id: string;
    bookingCode: string;
    topic: string;
    status: string;
    scheduledStartAt: string;
    scheduledEndAt: string;
    estimatedPaise: number;
    holdPaise: number;
    isFreeTrial: boolean;
    user: { id: string; fullName: string; phone: string | null };
  };
  astrologer: { id: string; displayName: string };
}

export interface AdminConsultationsPageMeta extends ApiPaginationMeta {
  stats: AdminConsultationStats;
}

export async function fetchAdminConsultations(
  token: string,
  query: AdminConsultationsFilterQuery = {},
): Promise<{ items: AdminConsultationItem[]; meta: ApiPaginationMeta; stats: AdminConsultationStats }> {
  const params = new URLSearchParams();
  if (query.page) params.set('page', String(query.page));
  if (query.limit) params.set('limit', String(query.limit));
  if (query.status) params.set('status', query.status);
  if (query.flaggedOnly !== undefined) params.set('flaggedOnly', String(query.flaggedOnly));
  if (query.search) params.set('search', query.search);
  const qs = params.toString();
  const res = await adminRequestWithMeta<AdminConsultationItem[], AdminConsultationsPageMeta>(
    `/admin/consultations${qs ? `?${qs}` : ''}`,
    token,
    { cache: 'no-store' },
  );
  if (!res.meta || !Array.isArray(res.data)) {
    throw new Error('Consultation monitor unavailable.');
  }
  return {
    items: res.data,
    meta: {
      page: res.meta.page,
      limit: res.meta.limit,
      total: res.meta.total,
      totalPages: res.meta.totalPages,
    },
    stats: res.meta.stats ?? {
      activeCount: 0,
      waitingCount: 0,
      completedCount: 0,
      flaggedCount: 0,
    },
  };
}

export function moderateAdminConsultation(
  token: string,
  id: string,
  input: AdminModerateConsultationRequest,
) {
  return adminRequest<AdminConsultationItem>(
    `/admin/consultations/${encodeURIComponent(id)}/moderation`,
    token,
    {
      method: 'PATCH',
      body: JSON.stringify(input),
    },
  );
}

export function forceEndAdminConsultation(
  token: string,
  id: string,
  input: AdminForceEndConsultationRequest,
) {
  return adminRequest<AdminConsultationItem>(
    `/admin/consultations/${encodeURIComponent(id)}/force-end`,
    token,
    {
      method: 'POST',
      body: JSON.stringify(input),
    },
  );
}

export function fetchSettings(token: string) {
  return adminRequest<PlatformSettingSummary>('/admin/settings', token, { cache: 'no-store' });
}

export function saveSettings(token: string, changes: PatchPlatformSettingsRequest) {
  return adminRequest<PlatformSettingSummary>('/admin/settings', token, {
    method: 'PATCH',
    body: JSON.stringify(changes),
  });
}

export async function adminRequest<T>(
  path: string,
  token?: string | null,
  init?: RequestInit,
): Promise<T> {
  const result = await adminRequestWithMeta<T>(path, token, init);
  return result.data;
}

export async function adminRequestWithMeta<T, M = Record<string, unknown>>(
  path: string,
  token?: string | null,
  init?: RequestInit,
): Promise<{ data: T; meta?: M }> {
  try {
    return await adminAuthClient.requestWithMeta<T, M>(path, {
      ...init,
      token,
    });
  } catch (err) {
    if (err instanceof AuthHttpError) {
      throw err;
    }
    throw err instanceof Error ? err : new Error('Admin request failed.');
  }
}

export async function fetchAdminRefunds(
  token: string,
  query: AdminRefundsFilterQuery = {},
): Promise<{ items: AdminRefundRecord[]; meta: ApiPaginationMeta }> {
  const params = new URLSearchParams();
  if (query.page) params.set('page', String(query.page));
  if (query.limit) params.set('limit', String(query.limit));
  if (query.status) params.set('status', query.status);
  if (query.paymentId) params.set('paymentId', query.paymentId);
  if (query.refundTarget) params.set('refundTarget', query.refundTarget);
  const qs = params.toString();
  const res = await adminRequestWithMeta<AdminRefundRecord[], ApiPaginationMeta>(
    `/admin/refunds${qs ? `?${qs}` : ''}`,
    token,
  );
  return {
    items: res.data,
    meta: res.meta ?? { page: query.page ?? 1, limit: query.limit ?? 20, total: res.data.length, totalPages: 1 },
  };
}

export async function fetchAdminReviews(
  token: string, query: AdminReviewsFilterQuery,
): Promise<AdminReviewListResponse> {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined) params.set(key, String(value));
  }
  const { data, meta } = await adminRequestWithMeta<AdminReviewItem[], ReviewPageMeta<AdminReviewSummaryStats>>(
    `/admin/reviews?${params}`, token, { cache: 'no-store' },
  );
  if (!meta?.summary) throw new Error('Review statistics are unavailable.');
  return { items: data, meta, summary: meta.summary };
}

export function moderateAdminReview(token: string, id: string, input: AdminModerateReviewRequest) {
  return adminRequest<AdminReviewItem>(`/admin/reviews/${id}/moderation`, token, {
    method: 'PATCH', body: JSON.stringify(input),
  });
}

export async function fetchAdminTickets(
  token: string,
  query: AdminTicketFilterQuery = {},
): Promise<{ items: AdminSupportTicketItem[]; meta: ApiPaginationMeta }> {
  const params = new URLSearchParams();
  if (query.page) params.set('page', String(query.page));
  if (query.limit) params.set('limit', String(query.limit));
  if (query.status) params.set('status', query.status);
  if (query.category) params.set('category', query.category);
  if (query.search) params.set('search', query.search);
  const qs = params.toString();
  const res = await adminRequestWithMeta<AdminSupportTicketItem[], ApiPaginationMeta>(
    `/admin/tickets${qs ? `?${qs}` : ''}`,
    token,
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

export async function updateAdminTicket(
  token: string,
  ticketId: string,
  input: AdminUpdateSupportTicketRequest,
): Promise<AdminSupportTicketItem> {
  return adminRequest<AdminSupportTicketItem>(`/admin/tickets/${ticketId}`, token, {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
}

// ---------- Fallback Seed Dataset (used cleanly in Sandbox Preview or offline mode) ----------

export const SEED_CUSTOMERS: AdminCustomerItem[] = [
  {
    id: 'cust-1',
    fullName: 'Aarav Kulkarni',
    email: 'aarav.k@example.in',
    phone: '+91 98204 51209',
    isActive: true,
    deletedAt: null,
    createdAt: '2026-08-14T10:15:00.000Z',
    role: { code: 'USER', name: 'Seeker' },
    wallet: { id: 'wal-1', balancePaise: 149800, lockedPaise: 31500 },
  },
  {
    id: 'cust-2',
    fullName: 'Meera Krishnan',
    email: 'meera.krishnan@example.in',
    phone: '+91 98451 22310',
    isActive: true,
    deletedAt: null,
    createdAt: '2026-09-02T14:20:00.000Z',
    role: { code: 'USER', name: 'Seeker' },
    wallet: { id: 'wal-2', balancePaise: 84500, lockedPaise: 0 },
  },
  {
    id: 'cust-3',
    fullName: 'Rohan Joshi',
    email: 'rohan.joshi@example.in',
    phone: '+91 98114 78102',
    isActive: true,
    deletedAt: null,
    createdAt: '2026-09-18T08:00:00.000Z',
    role: { code: 'USER', name: 'Seeker' },
    wallet: { id: 'wal-3', balancePaise: 245000, lockedPaise: 0 },
  },
  {
    id: 'cust-4',
    fullName: 'Acharya Dev Sharma',
    email: 'acharya@astrodev.in',
    phone: '+91 94152 00108',
    isActive: true,
    deletedAt: null,
    createdAt: '2026-01-10T06:00:00.000Z',
    role: { code: 'ASTROLOGER', name: 'Jyotish Acharya' },
    wallet: { id: 'wal-4', balancePaise: 482000, lockedPaise: 0 },
  },
];

export const SEED_BOOKINGS: AdminBookingItem[] = [
  {
    id: 'bk-101',
    bookingCode: 'AST-2026-8841',
    format: 'VIDEO',
    topic: 'Career Growth & Foreign Relocation Timing',
    status: 'CONFIRMED',
    scheduledStartAt: new Date(Date.now() + 40 * 60 * 1000).toISOString(),
    estimatedPaise: 61500,
    user: { id: 'cust-1', fullName: 'Aarav Kulkarni', phone: '+91 98204 51209' },
    service: { id: 'svc-3', name: '1-on-1 Video Call Consultation', slug: 'video-consultation' },
    astrologer: { id: 'ast-1', displayName: 'Acharya Dev Sharma' },
    session: { id: 'sess-101', status: 'WAITING' },
  },
  {
    id: 'bk-102',
    bookingCode: 'AST-2026-8839',
    format: 'CHAT',
    topic: 'Marriage Timing & Kundli Manglik Check',
    status: 'LIVE',
    scheduledStartAt: new Date(Date.now() - 8 * 60 * 1000).toISOString(),
    estimatedPaise: 31500,
    user: { id: 'cust-2', fullName: 'Meera Krishnan', phone: '+91 98451 22310' },
    service: { id: 'svc-1', name: '1-on-1 Live Chat Consultation', slug: 'chat-consultation' },
    astrologer: { id: 'ast-1', displayName: 'Acharya Dev Sharma' },
    session: { id: 'sess-102', status: 'ACTIVE', billedSeconds: 480 },
  },
  {
    id: 'bk-103',
    bookingCode: 'AST-2026-8812',
    format: 'AUDIO',
    topic: 'Business Partnership & Shani Dasha Remedies',
    status: 'COMPLETED',
    scheduledStartAt: new Date(Date.now() - 28 * 3600 * 1000).toISOString(),
    estimatedPaise: 46500,
    user: { id: 'cust-3', fullName: 'Rohan Joshi', phone: '+91 98114 78102' },
    service: { id: 'svc-2', name: 'Private Audio Call Consultation', slug: 'audio-consultation' },
    astrologer: { id: 'ast-1', displayName: 'Acharya Dev Sharma' },
    session: {
      id: 'sess-103',
      status: 'COMPLETED',
      billedSeconds: 1080,
      totalChargedPaise: 55800,
      remediesJson: ['Recite Shani Stotram every Saturday evening'],
      summaryNote: 'Recommended Jupiter remedy prior to Q3 expansion.',
    },
  },
];

export const SEED_PAYMENTS: AdminPaymentItem[] = [
  {
    id: 'pay-9001',
    userId: 'cust-1',
    provider: 'RAZORPAY',
    gatewayOrderId: 'order_QzA11094K',
    gatewayPaymentId: 'pay_QzA12881P',
    amountPaise: 149900,
    bonusPaise: 20000,
    status: 'CAPTURED',
    paymentMethod: 'UPI (GPay)',
    createdAt: new Date(Date.now() - 4 * 3600 * 1000).toISOString(),
    user: { id: 'cust-1', fullName: 'Aarav Kulkarni', email: 'aarav.k@example.in' },
    refunds: [],
  },
  {
    id: 'pay-9002',
    userId: 'cust-2',
    provider: 'RAZORPAY',
    gatewayOrderId: 'order_QzA10811M',
    gatewayPaymentId: 'pay_QzA10992D',
    amountPaise: 49900,
    bonusPaise: 5000,
    status: 'PARTIALLY_REFUNDED',
    paymentMethod: 'UPI (PhonePe)',
    createdAt: new Date(Date.now() - 32 * 3600 * 1000).toISOString(),
    user: { id: 'cust-2', fullName: 'Meera Krishnan', email: 'meera.krishnan@example.in' },
    refunds: [
      {
        id: 'ref-101',
        paymentId: 'pay-9002',
        amountPaise: 10000,
        reason: 'Dropped call bandwidth credit',
        status: 'PROCESSED',
        createdAt: new Date(Date.now() - 28 * 3600 * 1000).toISOString(),
      },
    ],
  },
  {
    id: 'pay-9003',
    userId: 'cust-3',
    provider: 'RAZORPAY',
    gatewayOrderId: 'order_QzA10440R',
    gatewayPaymentId: 'pay_QzA10512K',
    amountPaise: 249900,
    bonusPaise: 40000,
    status: 'CAPTURED',
    paymentMethod: 'HDFC NetBanking',
    createdAt: new Date(Date.now() - 72 * 3600 * 1000).toISOString(),
    user: { id: 'cust-3', fullName: 'Rohan Joshi', email: 'rohan.joshi@example.in' },
    refunds: [],
  },
];

export const SEED_SERVICES: AdminServiceItem[] = [
  {
    id: 'svc-1',
    slug: 'chat-consultation',
    name: '1-on-1 Live Chat Consultation',
    category: 'CONSULTATION',
    description: 'Real-time encrypted Vedic astrology chat with Acharya Dev Sharma.',
    durationMinutes: 15,
    pricePaise: 31500,
    ratePerMinPaise: 2100,
    isActive: true,
  },
  {
    id: 'svc-2',
    slug: 'audio-consultation',
    name: 'Private Audio Call Consultation',
    category: 'CONSULTATION',
    description: 'Direct Opus HD voice consultation for marriage, career & financial guidance.',
    durationMinutes: 15,
    pricePaise: 46500,
    ratePerMinPaise: 3100,
    isActive: true,
  },
  {
    id: 'svc-3',
    slug: 'video-consultation',
    name: '1-on-1 Video Call Consultation',
    category: 'CONSULTATION',
    description: 'Face-to-face video session with live Lagna & Navamsha chart walkthrough.',
    durationMinutes: 15,
    pricePaise: 61500,
    ratePerMinPaise: 4100,
    isActive: true,
  },
  {
    id: 'svc-4',
    slug: 'kashi-rudrabhishek-pooja',
    name: 'Kashi Vishwanath Rudrabhishek Sankalp',
    category: 'POOJA',
    description: 'Personalized Vedic Sankalp Pooja in Varanasi with live stream & prasad dispatch.',
    durationMinutes: 60,
    pricePaise: 210000,
    ratePerMinPaise: null,
    isActive: true,
  },
];

export const SEED_ASTROLOGER: AdminAstrologerItem = {
  id: 'ast-1',
  slug: 'acharya-dev-sharma',
  displayName: 'Acharya Dev Sharma',
  title: 'Jyotish Acharya • Kashi Vidvat Parishad Lineage',
  lineage: 'Traditional Varanasi Parashari Jyotish & Navamsha Specialist',
  bio: '18+ years guiding seekers across marriage matching, career transitions, and classical Vedic remedies.',
  experienceYears: 18,
  languages: ['English', 'Hindi', 'Sanskrit'],
  specializations: ['Vedic Jyotish', 'Kundli Matching', 'Career & Finance', 'Vedic Pooja'],
  chatRatePaisePerMin: 2100,
  audioRatePaisePerMin: 3100,
  videoRatePaisePerMin: 4100,
  ratingAvg: 0,
  totalConsultations: 12480,
  isOnline: true,
  verifiedStatus: 'VERIFIED',
};

export const SEED_TICKETS: AdminSupportTicket[] = [
  {
    id: 'TKT-4019',
    fullName: 'Meera Krishnan',
    mobile: '+91 98451 22310',
    category: 'Wallet & Recharge',
    bookingRef: 'AST-2026-8839',
    message: 'Checking if the ₹50 recharge promo bonus applies to Video Consultation holds as well.',
    status: 'OPEN',
    createdAt: new Date(Date.now() - 2 * 3600 * 1000).toISOString(),
  },
  {
    id: 'TKT-4012',
    fullName: 'Rohan Joshi',
    mobile: '+91 98114 78102',
    category: 'Remedies & PDF',
    bookingRef: 'AST-2026-8812',
    message: 'Could not locate my post-call Shani Stotram attachment in email.',
    status: 'IN_PROGRESS',
    adminReply: 'Remedy PDF re-shared in Dashboard Archives.',
    createdAt: new Date(Date.now() - 18 * 3600 * 1000).toISOString(),
  },
];

export const SEED_AUDIT_LOGS: AdminAuditLogItem[] = [
  {
    id: 'log-1',
    action: 'REFUND_ISSUED',
    entityType: 'PAYMENT',
    entityId: 'pay-9002',
    beforeJson: { status: 'CAPTURED', refundedPaise: 0 },
    afterJson: { status: 'PARTIALLY_REFUNDED', refundedPaise: 10000, reason: 'Dropped call bandwidth credit' },
    ipAddress: '103.24.51.18',
    createdAt: new Date(Date.now() - 28 * 3600 * 1000).toISOString(),
    actor: { fullName: 'Sansthan Admin', email: 'admin@astrodev.in' },
  },
  {
    id: 'log-2',
    action: 'SERVICE_UPSERTED',
    entityType: 'SERVICE',
    entityId: 'svc-4',
    afterJson: { slug: 'kashi-rudrabhishek-pooja', pricePaise: 210000, isActive: true },
    ipAddress: '103.24.51.18',
    createdAt: new Date(Date.now() - 56 * 3600 * 1000).toISOString(),
    actor: { fullName: 'Sansthan Admin', email: 'admin@astrodev.in' },
  },
];

// LocalStorage adapter helpers for endpoints missing in apps/api
export function readAdapterJson<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function writeAdapterJson<T>(key: string, value: T): T {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // Ignore storage error
    }
  }
  return value;
}

export function appendLocalAuditLog(entry: Omit<AdminAuditLogItem, 'id' | 'createdAt'>) {
  const current = readAdapterJson<AdminAuditLogItem[]>('astrodev_admin_local_logs', []);
  const next: AdminAuditLogItem = {
    ...entry,
    id: `local-log-${Date.now()}`,
    createdAt: new Date().toISOString(),
  };
  writeAdapterJson('astrodev_admin_local_logs', [next, ...current].slice(0, 50));
}

export async function fetchPayouts(token: string, page: number, status: PayoutStatus | '') {
  const params = new URLSearchParams({ page: String(page), limit: '15' });
  if (status) params.set('status', status);
  const { data, meta } = await adminRequestWithMeta<AstrologerPayoutItem[], ApiPaginationMeta>(
    '/admin/payouts?' + params,
    token,
    { cache: 'no-store' },
  );
  if (!meta) throw new Error('Missing payout pagination.');
  return { items: data, meta };
}
export function decidePayout(token: string, id: string, input: AdminUpdatePayoutStatusRequest) {
  return adminRequest<AstrologerPayoutItem>('/admin/payouts/' + id, token, {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
}
