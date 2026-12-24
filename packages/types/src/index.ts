export enum UserRole {
  CUSTOMER = 'CUSTOMER',
  ASTROLOGER = 'ASTROLOGER',
  ADMIN = 'ADMIN',
}

export enum ConsultationFormat {
  CHAT = 'CHAT',
  AUDIO = 'AUDIO',
  VIDEO = 'VIDEO',
}

export enum BookingStatus {
  PENDING_PAYMENT = 'PENDING_PAYMENT',
  CONFIRMED = 'CONFIRMED',
  IN_PROGRESS = 'IN_PROGRESS',
  COMPLETED = 'COMPLETED',
  CANCELLED = 'CANCELLED',
  RESCHEDULED = 'RESCHEDULED',
  NO_SHOW = 'NO_SHOW',
}

export enum ConsultationStatus {
  SCHEDULED = 'SCHEDULED',
  WAITING = 'WAITING',
  ACTIVE = 'ACTIVE',
  PAUSED = 'PAUSED',
  COMPLETED = 'COMPLETED',
  CANCELLED = 'CANCELLED',
}

export enum WalletTransactionType {
  RECHARGE_CREDIT = 'RECHARGE_CREDIT',
  PROMO_BONUS = 'PROMO_BONUS',
  CONSULTATION_DEBIT = 'CONSULTATION_DEBIT',
  BOOKING_HOLD = 'BOOKING_HOLD',
  BOOKING_CAPTURE = 'BOOKING_CAPTURE',
  BOOKING_RELEASE = 'BOOKING_RELEASE',
  POOJA_DEBIT = 'POOJA_DEBIT',
  TAROT_DEBIT = 'TAROT_DEBIT',
  DOSSIER_DEBIT = 'DOSSIER_DEBIT',
  REFUND_CREDIT = 'REFUND_CREDIT',
  ADMIN_ADJUSTMENT = 'ADMIN_ADJUSTMENT',
}

export enum PaymentStatus {
  INITIATED = 'INITIATED',
  AUTHORIZED = 'AUTHORIZED',
  CAPTURED = 'CAPTURED',
  FAILED = 'FAILED',
  REFUNDED = 'REFUNDED',
  PARTIALLY_REFUNDED = 'PARTIALLY_REFUNDED',
}

export enum ServiceCategory {
  CONSULTATION = 'CONSULTATION',
  POOJA = 'POOJA',
  TAROT = 'TAROT',
  DOSSIER = 'DOSSIER',
}

export enum AstrologerVerificationStatus {
  VERIFIED = 'VERIFIED',
  REVIEW = 'REVIEW',
}

export enum TicketStatus {
  OPEN = 'OPEN',
  IN_PROGRESS = 'IN_PROGRESS',
  RESOLVED = 'RESOLVED',
}

export enum AdjustmentStatus {
  PENDING = 'PENDING',
  APPLIED = 'APPLIED',
}

export enum PayoutStatus {
  PROCESSING = 'PROCESSING',
  SETTLED = 'SETTLED',
  REJECTED = 'REJECTED',
}

export enum DossierOrderStatus {
  PENDING = 'PENDING',
  PROCESSING = 'PROCESSING',
  DELIVERED = 'DELIVERED',
  FAILED = 'FAILED',
  CANCELLED = 'CANCELLED',
}

export enum BroadcastAudience {
  ALL = 'ALL',
  SEEKERS = 'SEEKERS',
  ASTROLOGER = 'ASTROLOGER',
}

export enum BroadcastChannel {
  IN_APP = 'IN_APP',
  EMAIL = 'EMAIL',
  PUSH = 'PUSH',
}

export enum BroadcastStatus {
  QUEUED = 'QUEUED',
  SENT = 'SENT',
  FAILED = 'FAILED',
}

export enum PromoBonusType {
  FLAT = 'FLAT',
  PERCENT = 'PERCENT',
}

export enum RefundTarget {
  WALLET = 'WALLET',
  SOURCE_GATEWAY = 'SOURCE_GATEWAY',
}

export enum ReviewModerationStatus {
  VISIBLE = 'VISIBLE',
  FLAGGED = 'FLAGGED',
  HIDDEN = 'HIDDEN',
}

export type ProviderMode = 'real' | 'development' | 'unconfigured';

export interface ApiPaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface ApiSuccessResponse<T> {
  success: true;
  data: T;
  meta?: ApiPaginationMeta;
  timestamp: string;
}

export interface ApiErrorResponse {
  success: false;
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
  timestamp: string;
}

export interface AuthUserSummary {
  id: string;
  fullName: string;
  email: string | null;
  phone: string | null;
  role: UserRole;
  walletBalancePaise: number;
  isFirstChatFreeUsed: boolean;
  preferredLanguage: 'en' | 'hi';
}

export interface PlanetaryPosition {
  planet: string;
  sanskritName: string;
  longitude: number;
  sign: string;
  signIndex: number;
  degreeInSign: number;
  nakshatra: string;
  pada: number;
  house: number;
  isRetrograde: boolean;
}

export interface DashaPeriod {
  planet: string;
  startDate: string;
  endDate: string;
  durationYears: number;
  isCurrent: boolean;
}

export interface KundliCalculationResult {
  calculatedAt: string;
  ayanamsaName: 'Lahiri (Chitrapaksha)';
  ayanamsaDegrees: number;
  ascendant: {
    longitude: number;
    sign: string;
    signIndex: number;
    degreeInSign: number;
    nakshatra: string;
    pada: number;
  };
  moonSign: string;
  sunSign: string;
  nakshatra: string;
  nakshatraPada: number;
  planets: PlanetaryPosition[];
  dashas: DashaPeriod[];
  doshas: {
    manglik: { present: boolean; severity: 'NONE' | 'MILD' | 'STRONG'; reason: string };
    kaalSarp: { present: boolean; type: string | null; reason: string };
    sadeSati: { active: boolean; phase: string | null };
  };
  methodologyNote: string;
}

export interface AshtakootItem {
  koot: string;
  maxPoints: number;
  obtainedPoints: number;
  boyValue: string;
  girlValue: string;
  description: string;
}

export interface KundliMatchingResult {
  totalPoints: number;
  maxPoints: 36;
  verdict: string;
  nadiDosha: boolean;
  bhakootDosha: boolean;
  manglikCompatible: boolean;
  breakdown: AshtakootItem[];
  methodologyNote: string;
}

export interface PanchangResult {
  date: string;
  location: string;
  sunrise: string;
  sunset: string;
  moonrise: string;
  tithi: { name: string; paksha: 'Shukla' | 'Krishna'; percentRemaining: number };
  nakshatra: { name: string; lord: string; pada: number };
  yoga: { name: string };
  karana: { name: string };
  rahuKaal: { start: string; end: string };
  yamaganda: { start: string; end: string };
  abhijitMuhurat: { start: string; end: string };
  shubhChoghadiya: Array<{ name: string; start: string; end: string; quality: 'Best' | 'Good' | 'Neutral' }>;
}

// ---------- Shared Pagination & Platform Contracts ----------

/** Standard pagination query parameters. */
export interface PaginationQuery {
  page?: number;
  limit?: number;
}

/** Standard paginated list payload wrapped by ResponseEnvelopeInterceptor. */
export interface PaginatedResponse<T> {
  items: T[];
  meta: ApiPaginationMeta;
}

/** Standard paginated HTTP response envelope consumed by web and admin clients. */
export interface ApiPaginatedResponse<T> extends ApiSuccessResponse<T[]> {
  meta: ApiPaginationMeta;
}

/** Public recharge pack definition exposed via platform configuration. */
export interface RechargePackConfig {
  amountInr: number;
  bonusPaise: number;
  tag: string;
  featured: boolean;
}

/** Public promo rule summary exposed via platform configuration. */
export interface PublicPromoSummary {
  code: string;
  minAmountPaise: number;
  bonusType?: PromoBonusType;
  bonusValue?: number;
  maxBonusPaise?: number | null;
  description: string | null;
}

/** Public runtime configuration returned by GET /api/v1/platform/config. */
export interface PlatformConfigResponse {
  maintenanceMode: boolean;
  maintenanceBanner: string;
  freeTrialEnabled: boolean;
  minRechargeInr: number;
  rechargePacks: RechargePackConfig[];
  activePromos: PublicPromoSummary[];
}

// ---------- Customer Contracts ----------

/** Query filters for customer notification inbox listing. */
export interface NotificationListQuery extends PaginationQuery {
  unreadOnly?: boolean;
  channel?: BroadcastChannel;
}

/** Customer notification record returned by notification inbox endpoints. */
export interface NotificationItem {
  id: string;
  userId: string;
  broadcastId: string | null;
  title: string;
  body: string;
  channel: BroadcastChannel | string;
  readAt: string | null;
  isRead: boolean;
  createdAt: string;
}

/** Paginated notification list with unread count summary. */
export interface NotificationListResponse extends PaginatedResponse<NotificationItem> {
  unreadCount: number;
}

/** Response returned when marking a single notification as read. */
export interface NotificationMarkReadResponse {
  id: string;
  read: boolean;
  readAt: string;
}

/** Response returned when marking all customer notifications as read. */
export interface NotificationMarkAllReadResponse {
  updatedCount: number;
  readAt: string;
}

export type AutoRechargePaymentMethod = 'UPI' | 'CARD';

export type AutoRechargeExecutionStatus = 'PREFERENCE_ONLY_UNCONFIGURED' | 'ACTIVE';

/** Dynamic wallet recharge policy hydrated from PlatformSetting and active PromoCode rules. */
export interface WalletPolicySummary {
  minRechargeInr: number;
  activePromos: PublicPromoSummary[];
}

/** Customer low-balance auto-recharge preference summary. */
export interface AutoRechargeConfigSummary {
  enabled: boolean;
  thresholdInr: number;
  topupInr: number;
  paymentMethod: AutoRechargePaymentMethod;
  executionAvailable?: boolean;
  executionStatus?: AutoRechargeExecutionStatus;
  updatedAt?: string;
}

/** Request payload to update low-balance auto-recharge settings. */
export interface AutoRechargeConfigUpdateRequest {
  enabled: boolean;
  thresholdInr: number;
  topupInr: number;
  paymentMethod: AutoRechargePaymentMethod;
}

/** Persisted auto-recharge configuration returned after PUT /wallet/auto-recharge. */
export interface AutoRechargeConfigResponse extends AutoRechargeConfigSummary {
  thresholdPaise: number;
  topupPaise: number;
  updatedAt: string;
}

/** Request payload for creating a customer support ticket. */
export interface CreateSupportTicketRequest {
  fullName: string;
  mobile: string;
  category: string;
  bookingRef?: string;
  message: string;
}

/** Query filters for customer support ticket history. */
export interface SupportTicketFilterQuery extends PaginationQuery {
  status?: TicketStatus;
}

/** Persisted customer support ticket summary. */
export interface SupportTicketItem {
  id: string;
  ticketCode: string;
  userId: string | null;
  fullName: string;
  mobile: string;
  category: string;
  bookingRef: string | null;
  bookingId: string | null;
  message: string;
  status: TicketStatus;
  adminReply: string | null;
  resolvedBy: string | null;
  resolvedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Paginated support ticket list response. */
export type SupportTicketListResponse = PaginatedResponse<SupportTicketItem>;

/** Catalog service summary shared across bookings, poojas, and dossiers. */
export interface ServiceSummary {
  id: string;
  slug: string;
  name: string;
  category: ServiceCategory;
  description?: string;
  durationMinutes: number;
  pricePaise: number;
  ratePerMinPaise?: number | null;
  isActive?: boolean;
}

/** Birth chart subject details used across kundli and dossier contracts. */
export interface BirthDetailsPayload {
  label: string;
  fullName: string;
  gender: 'MALE' | 'FEMALE' | 'OTHER';
  birthDate: string;
  birthTime: string;
  birthPlace: string;
  latitude: number;
  longitude: number;
  timezoneOffsetMinutes: number;
}

/** Request payload for placing a paid Vedic Dossier order. */
export interface CreateDossierOrderRequest {
  serviceId: string;
  birthProfileId?: string;
  birthDetails?: BirthDetailsPayload;
  idempotencyKey: string;
}

/** Persisted personalized Vedic Dossier order record. */
export interface DossierOrderItem {
  id: string;
  orderCode: string;
  userId: string;
  serviceId: string;
  birthProfileId: string | null;
  subjectName: string;
  birthSnapshot: BirthDetailsPayload | Record<string, unknown>;
  status: DossierOrderStatus;
  amountPaise: number;
  pdfStorageKey: string | null;
  deliveredAt: string | null;
  createdAt: string;
  updatedAt: string;
  service?: Pick<ServiceSummary, 'id' | 'name' | 'slug' | 'category' | 'durationMinutes' | 'pricePaise'>;
}

/** Paginated customer dossier order history response. */
export type DossierOrderListResponse = PaginatedResponse<DossierOrderItem>;

export type PoojaOrderStatus = 'CONFIRMED' | 'STREAM_SCHEDULED' | 'COMPLETED' | 'CANCELLED';

/** Persisted Kashi Pooja Anushthan order summary. */
export interface PoojaOrderItem {
  id: string;
  orderCode: string;
  userId: string;
  serviceId: string;
  sankalpName: string;
  gotra: string | null;
  preferredDate: string;
  specialIntention: string | null;
  amountPaise: number;
  status: PoojaOrderStatus | string;
  livestreamUrl: string | null;
  prasadTrackingId: string | null;
  deliveryAddress: string | null;
  createdAt: string;
  updatedAt: string;
  service?: Pick<ServiceSummary, 'id' | 'name' | 'slug'>;
  user?: { id: string; fullName: string; email: string | null };
}

/** Paginated Pooja order list response. */
export type PoojaOrderListResponse = PaginatedResponse<PoojaOrderItem>;

export type TarotSpreadType = 'THREE_CARD' | 'CELTIC_CROSS' | 'LOVE_INSIGHT' | 'CAREER_CLARITY';

/** Drawn tarot card entry stored on a Tarot reading order. */
export interface TarotCardSnapshot {
  position: string;
  name: string;
  arcana?: string;
  upright: string;
}

/** Persisted Tarot reading order summary. */
export interface TarotOrderItem {
  id: string;
  userId: string;
  spreadType: TarotSpreadType;
  question: string;
  cardsJson: TarotCardSnapshot[];
  status: string;
  amountPaise: number;
  createdAt: string;
}

/** Paginated Tarot reading history response. */
export type TarotOrderListResponse = PaginatedResponse<TarotOrderItem>;

/** Lightweight Kundli report summary returned by list endpoints. */
export interface KundliReportSummary {
  id: string;
  userId: string | null;
  birthProfileId: string | null;
  subjectName: string;
  pdfStorageKey: string | null;
  createdAt: string;
}

/** Full Kundli report detail payload returned by GET /astrology/kundli/:id. */
export interface KundliReportDetail {
  reportId: string;
  subjectName: string;
  birthSnapshot: BirthDetailsPayload | Record<string, unknown>;
  calculation: KundliCalculationResult;
  pdfStorageKey?: string | null;
  createdAt: string;
}

// ---------- Astrologer Contracts ----------

/** Weekly IST availability rule entry for an astrologer. */
export interface AstrologerAvailabilityRule {
  id: string;
  astrologerId: string;
  dayOfWeek: number;
  startTimeIst: string;
  endTimeIst: string;
  slotMinutes: number;
  isActive: boolean;
}

/** Public/panel-safe astrologer profile summary. */
export interface AstrologerProfileSummary {
  id: string;
  userId?: string;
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
  verifiedStatus: AstrologerVerificationStatus;
  availability?: AstrologerAvailabilityRule[];
  createdAt?: string;
  updatedAt?: string;
}

/** Request payload to update astrologer profile details and per-minute rates. */
export interface AstrologerProfileUpdateRequest {
  displayName?: string;
  title?: string;
  lineage?: string;
  bio?: string;
  experienceYears?: number;
  languages?: string[];
  specializations?: string[];
  chatRatePaisePerMin?: number;
  audioRatePaisePerMin?: number;
  videoRatePaisePerMin?: number;
}

/** Request payload to toggle astrologer online presence. */
export interface AstrologerStatusUpdateRequest {
  isOnline: boolean;
}

/** Response returned when astrologer online status changes. */
export interface AstrologerStatusResponse {
  id: string;
  isOnline: boolean;
  updatedAt?: string;
}

/** Request payload to configure a weekly IST availability shift. */
export interface AstrologerAvailabilityUpdateRequest {
  dayOfWeek: number;
  startTimeIst: string;
  endTimeIst: string;
  slotMinutes?: number;
  isActive?: boolean;
}

/** Single bookable IST consultation slot entry. */
export interface AstrologerAvailabilitySlotItem {
  slotStartIso: string;
  labelIst: string;
  available: boolean;
}

/** Available slots response for GET /astrologers/:id/slots. */
export interface AstrologerAvailabilitySlotsResponse {
  astrologerId: string;
  date: string;
  slots: AstrologerAvailabilitySlotItem[];
}

export type AstrologerQueueStatusGroup = 'ALL' | 'UPCOMING_LIVE' | 'COMPLETED' | 'CANCELLED';

/** Query filters for astrologer panel bookings queue. */
export interface AstrologerQueueFilterQuery extends PaginationQuery {
  statusGroup?: AstrologerQueueStatusGroup;
  format?: ConsultationFormat;
  search?: string;
}

export type ConsultationMessageType = 'TEXT' | 'SYSTEM' | 'REMEDY';

/** Consultation session telemetry and billing summary. */
export interface ConsultationSessionSummary {
  id: string;
  bookingId: string;
  astrologerId: string;
  format: ConsultationFormat;
  status: ConsultationStatus;
  roomId: string;
  ratePaisePerMin: number;
  startedAt: string | null;
  endedAt: string | null;
  pausedAt: string | null;
  totalPausedSeconds: number;
  freeTrialSeconds: number;
  lastHeartbeatAt: string | null;
  billedSeconds: number;
  totalChargedPaise: number;
  isFlagged: boolean;
  moderatorNote: string | null;
  remediesJson: string[] | unknown | null;
  summaryNote: string | null;
  createdAt?: string;
  updatedAt?: string;
}

/** Booking record surfaced in astrologer panel and admin operations views. */
export interface AstrologerBookingItem {
  id: string;
  bookingCode: string;
  format: ConsultationFormat;
  topic: string;
  status: BookingStatus;
  scheduledStartAt: string;
  scheduledEndAt: string;
  isInstant: boolean;
  isFreeTrial: boolean;
  estimatedPaise: number;
  holdPaise: number;
  notes: string | null;
  cancellationNote: string | null;
  createdAt: string;
  user: { id: string; fullName: string };
  service: Pick<ServiceSummary, 'id' | 'name' | 'slug' | 'durationMinutes'>;
  birthProfile?: {
    id: string;
    label: string;
    fullName: string;
    gender: string;
    birthDate: string;
    birthTime: string;
    birthPlace: string;
    latitude: number;
    longitude: number;
    timezoneOffsetMinutes: number;
  } | null;
  session: Pick<ConsultationSessionSummary, 'id' | 'status' | 'startedAt' | 'endedAt' | 'ratePaisePerMin' | 'billedSeconds' | 'totalChargedPaise' | 'remediesJson' | 'summaryNote'> | null;
}

/** Paginated astrologer queue response. */
export type AstrologerBookingListResponse = PaginatedResponse<AstrologerBookingItem>;

/** Request payload for astrologer booking status transition. */
export interface AstrologerBookingStatusUpdateRequest {
  status: BookingStatus.IN_PROGRESS | BookingStatus.COMPLETED | BookingStatus.NO_SHOW;
  reason?: string;
}

/** Astrologer earnings and withdrawable payout summary. */
export interface AstrologerEarningsSummary {
  totalEarnedPaise: number;
  platformCommissionPaise: number;
  totalRequestedOrSettledPaise: number;
  availableForPayoutPaise: number;
  netEarningsPaise: number;
  processingPaise: number;
  settledPaise: number;
  rejectedPaise: number;
  reconciliationPending: boolean;
  formatRevenue: Record<ConsultationFormat, number>;
  dailyRevenue: { date: string; amountPaise: number }[];
  completedSessions?: number;
  totalBilledMinutes?: number;
}

/** Request payload to create an astrologer payout settlement request. */
export interface AstrologerPayoutRequest {
  amountPaise: number;
  bankLabel: string;
  idempotencyKey: string;
}

/** Query filters for astrologer payout history. */
export interface AstrologerPayoutFilterQuery extends PaginationQuery {
  status?: PayoutStatus;
}

/** Persisted astrologer payout settlement record. */
export interface AstrologerPayoutItem {
  id: string;
  payoutCode: string;
  astrologerId: string;
  amountPaise: number;
  commissionPaise: number;
  netAmountPaise: number;
  bankLabel: string;
  status: PayoutStatus;
  gatewayReference: string | null;
  failureReason: string | null;
  processedBy: string | null;
  processedAt: string | null;
  createdAt: string;
  updatedAt: string;
  astrologer?: { id: string; displayName: string; slug?: string };
}

/** Payout history response with earnings summary and pagination meta. */
export interface AstrologerPayoutHistoryResponse extends PaginatedResponse<AstrologerPayoutItem> {
  summary: AstrologerEarningsSummary;
}

/** Request payload for prescribing remedies on a consultation session. */
export interface PrescribeRemediesRequest {
  remedies: string[];
  summaryNote?: string;
}

/** Response returned after saving consultation remedies. */
export interface ConsultationRemediesResponse {
  id: string;
  bookingId: string;
  remediesJson: string[];
  summaryNote: string | null;
  updatedAt: string;
}

/** Request payload to pause an active consultation session. */
export interface ConsultationPauseRequest {
  reason?: string;
}

/** Request payload to complete an active or paused consultation session. */
export interface ConsultationEndRequest {
  summaryNote?: string;
}

/** Response returned by POST /consultations/:id/pause and /resume. */
export interface ConsultationPauseResumeResponse {
  id: string;
  bookingId: string;
  status: ConsultationStatus;
  pausedAt: string | null;
  totalPausedSeconds: number;
  lastHeartbeatAt: string | null;
  updatedAt: string;
}

/** Server -> Room WebSocket billing tick event payload. */
export interface ConsultationSessionTickEvent {
  sessionId: string;
  serverTime: string;
  status: ConsultationStatus;
  elapsedSeconds: number;
  pausedSeconds: number;
  activeSeconds: number;
  billableSeconds: number;
  billedSeconds: number;
  billedMinutes: number;
  trialSecondsRemaining: number;
  runningChargePaise: number;
  totalChargedPaise: number;
  availableBalancePaise: number;
  remainingBalancePaise: number;
  lowBalanceWarning: boolean;
  paidContinuationAuthorized: boolean;
  paidContinuationRequired: boolean;
}

/** Server -> Room WebSocket session completion event payload. */
export interface ConsultationSessionEndEvent {
  sessionId: string;
  bookingId: string;
  status: ConsultationStatus.COMPLETED;
  endedAt: string;
  billedSeconds: number;
  totalChargedPaise: number;
  reason: string;
  summaryAvailable: boolean;
  summaryNote: string | null;
  endedByRole: UserRole;
}

// ---------- Admin Contracts ----------

/** Query filters for Admin customer directory. */
export interface AdminCustomerFilterQuery extends PaginationQuery {
  search?: string;
  role?: UserRole;
  isActive?: boolean;
}

/** Public-safe customer record returned by Admin APIs (secrets excluded). */
export interface AdminCustomerSummary {
  id: string;
  fullName: string;
  email: string | null;
  phone: string | null;
  preferredLanguage: string;
  isPhoneVerified: boolean;
  isEmailVerified: boolean;
  isFirstChatFreeUsed: boolean;
  isActive: boolean;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
  role: { code: UserRole; name: string };
  wallet?: { id: string; balancePaise: number; lockedPaise: number } | null;
}

/** Paginated admin customer directory response. */
export type AdminCustomerListResponse = PaginatedResponse<AdminCustomerSummary>;

/** Request payload to activate or suspend a customer account. */
export interface AdminCustomerStatusUpdateRequest {
  isActive: boolean;
  reason?: string;
}

/** Request payload for Admin astrologer profile, presence, and verification overrides. */
export interface AdminAstrologerUpdateRequest extends AstrologerProfileUpdateRequest {
  isOnline?: boolean;
  verifiedStatus?: AstrologerVerificationStatus;
}

/** Query filters for Admin services catalog listing. */
export interface AdminServicesFilterQuery extends PaginationQuery {
  category?: ServiceCategory;
  isActive?: boolean;
  search?: string;
}

/** Query filters for Admin bookings listing. */
export interface AdminBookingsFilterQuery extends PaginationQuery {
  status?: BookingStatus;
  format?: ConsultationFormat;
  search?: string;
  from?: string;
  to?: string;
}

/** Request payload for Admin booking status override. */
export interface AdminBookingStatusUpdateRequest {
  status:
    | BookingStatus.CONFIRMED
    | BookingStatus.IN_PROGRESS
    | BookingStatus.COMPLETED
    | BookingStatus.CANCELLED
    | BookingStatus.NO_SHOW;
  reason: string;
}

/** Query filters for Admin consultation session monitor. */
export interface AdminConsultationsFilterQuery extends PaginationQuery {
  status?: ConsultationStatus;
  flaggedOnly?: boolean;
  search?: string;
}

/** Aggregate consultation status counts returned alongside Admin list. */
export interface AdminConsultationStats {
  activeCount: number;
  waitingCount: number;
  completedCount: number;
  flaggedCount?: number;
}

/** Consultation session row with linked booking and astrologer details for Admin monitor. */
export interface AdminConsultationSessionItem extends ConsultationSessionSummary {
  booking?: {
    id: string;
    bookingCode: string;
    topic: string;
    status: BookingStatus;
    scheduledStartAt: string;
    estimatedPaise: number;
    user?: { id: string; fullName: string; phone: string | null };
  };
  astrologer?: { id: string; displayName: string };
}

/** Paginated Admin consultation monitor response. */
export interface AdminConsultationListResponse
  extends PaginatedResponse<AdminConsultationSessionItem> {
  stats?: AdminConsultationStats;
}

/** Request payload to force-end a live or stuck consultation session. */
export interface AdminForceEndConsultationRequest {
  reason: string;
}

/** Request payload to flag or annotate a consultation session. */
export interface AdminModerateConsultationRequest {
  moderatorNote: string;
  isFlagged: boolean;
}

export type WalletAdjustmentDirection = 'CREDIT' | 'DEBIT';

/** Request payload for guarded Admin wallet credit/debit adjustment. */
export interface AdminWalletAdjustRequest {
  direction: WalletAdjustmentDirection;
  amountPaise: number;
  reason: string;
  idempotencyKey: string;
}

/** Query filters for Admin manual wallet adjustments ledger. */
export interface AdminWalletAdjustmentsFilterQuery extends PaginationQuery {
  userId?: string;
}

/** Response returned after executing an Admin wallet adjustment. */
export interface AdminWalletAdjustmentResponse {
  wallet: {
    id: string;
    userId: string;
    balancePaise: number;
    lockedPaise: number;
    currency: string;
  };
  transaction: {
    id: string;
    type: WalletTransactionType;
    amountPaise: number;
    balanceAfterPaise: number;
    description: string;
    createdAt: string;
  };
  auditLogId: string;
}

/** Query filters for Admin payments ledger. */
export interface AdminPaymentsFilterQuery extends PaginationQuery {
  status?: PaymentStatus;
  search?: string;
}

/** Query filters for Admin refunds ledger. */
export interface AdminRefundsFilterQuery extends PaginationQuery {
  status?: string;
  paymentId?: string;
  refundTarget?: RefundTarget;
}

/** Request payload for issuing an Admin payment refund. */
export interface AdminRefundRequest {
  paymentId: string;
  amountPaise: number;
  reason: string;
  refundTarget?: RefundTarget;
  idempotencyKey?: string;
}

/** Persisted refund record returned by Admin refund endpoints. */
export interface AdminRefundItem {
  id: string;
  paymentId: string | null;
  userId: string;
  amountPaise: number;
  reason: string;
  status: string;
  refundTarget: RefundTarget;
  gatewayRefundId: string | null;
  processedBy: string | null;
  createdAt: string;
  updatedAt: string;
  payment?: { id: string; gatewayOrderId: string; amountPaise: number } | null;
  user?: { id: string; fullName: string; email: string | null };
}

export type ReviewSortOption = 'recent' | 'highest';

/** Query filters for public review listing. */
export interface PublicReviewsFilterQuery extends PaginationQuery {
  astrologerId?: string;
  rating?: number;
  topic?: string;
  format?: ConsultationFormat;
  sort?: ReviewSortOption;
}

/** Query filters for Admin review moderation list. */
export interface AdminReviewsFilterQuery extends PaginationQuery {
  rating?: number;
  moderationStatus?: ReviewModerationStatus;
}

export interface PublicReviewItem {
  id: string;
  rating: number;
  topic: string;
  comment: string;
  format: ConsultationFormat | null;
  isVerified: boolean;
  createdAt: string;
}

export interface ReviewSubmission {
  id: string;
  isPublished: boolean;
  moderationStatus: ReviewModerationStatus;
}

export interface ReviewEligibleBooking {
  id: string;
  bookingCode: string;
  format: ConsultationFormat;
  endedAt: string;
}

export interface PublicReviewSummary {
  averageRating: number | null;
  totalCount: number;
  verifiedCount: number;
  ratingHistogram: { stars: number; count: number; percentage: number }[];
}

export type ReviewPageMeta<S> = ApiPaginationMeta & { summary: S };

export interface PublicReviewListResponse extends PaginatedResponse<PublicReviewItem> {
  summary: PublicReviewSummary;
}

export interface AdminReviewSummaryStats {
  averageRating: number | null;
  totalCount: number;
  visibleCount: number;
  flaggedOrHiddenCount: number;
}

/** Review item including moderation status and reviewer summary. */
export interface AdminReviewItem {
  booking: { bookingCode: string; status: BookingStatus; format: ConsultationFormat } | null;
  id: string;
  userId: string;
  bookingId: string | null;
  rating: number;
  topic: string;
  comment: string;
  format: ConsultationFormat | null;
  isVerified: boolean;
  isPublished: boolean;
  moderationStatus: ReviewModerationStatus;
  moderatedBy: string | null;
  moderatedAt: string | null;
  createdAt: string;
  user?: { id?: string; fullName: string };
}

/** Paginated review moderation response with summary stats. */
export interface AdminReviewListResponse extends PaginatedResponse<AdminReviewItem> {
  summary: AdminReviewSummaryStats;
}

/** Request payload to approve, flag, or hide a seeker review. */
export interface AdminModerateReviewRequest {
  expectedModeratedAt?: string | null;
  moderationStatus: ReviewModerationStatus;
  reason?: string;
}

/** Query filters for Admin support ticket queue. */
export interface AdminTicketFilterQuery extends PaginationQuery {
  status?: TicketStatus;
  category?: string;
  search?: string;
}

/** Support ticket record surfaced in Admin Support Desk. */
export interface AdminSupportTicketItem extends SupportTicketItem {
  user?: { id: string; fullName: string; email: string | null } | null;
}

/** Request payload for Admin support ticket status update and reply. */
export interface AdminUpdateSupportTicketRequest {
  status: TicketStatus;
  adminReply?: string;
}

/** Persisted global platform configuration record. */
export interface PlatformSettingSummary {
  id: string;
  platformCommissionPercent: number;
  gstPercent: number;
  minRechargeInr: number;
  freeTrialEnabled: boolean;
  maintenanceBanner: string;
  maintenanceMode: boolean;
  updatedBy: string | null;
  createdAt?: string;
  updatedAt: string;
}

/** Request payload to update global platform settings. */
export interface PatchPlatformSettingsRequest extends UpdatePlatformSettingsRequest {
  expectedUpdatedAt: string;
}

export interface UpdatePlatformSettingsRequest {
  platformCommissionPercent?: number;
  gstPercent?: number;
  minRechargeInr?: number;
  freeTrialEnabled?: boolean;
  maintenanceBanner?: string;
  maintenanceMode?: boolean;
}

/** Request payload to dispatch an Admin notification broadcast. */
export interface CreateBroadcastRequest {
  title: string;
  audience: BroadcastAudience;
  channel: BroadcastChannel;
  body: string;
}

/** Persisted notification broadcast campaign record. */
export interface NotificationBroadcastItem {
  id: string;
  broadcastCode: string;
  title: string;
  body: string;
  audience: BroadcastAudience;
  channel: BroadcastChannel;
  recipientCount: number;
  status: BroadcastStatus;
  createdBy: string;
  sentAt: string;
  createdAt: string;
  updatedAt: string;
}

/** Paginated notification broadcast history response. */
export type NotificationBroadcastListResponse = PaginatedResponse<NotificationBroadcastItem>;

/** Query filters for Admin immutable audit log explorer. */
export interface AdminAuditLogFilter extends PaginationQuery {
  search?: string;
  entityType?: string;
  action?: string;
  actorId?: string;
}

/** Immutable admin audit log entry with actor metadata and JSON diff snapshots. */
export interface AdminAuditLogItem {
  id: string;
  actorId: string;
  action: string;
  entityType: string;
  entityId: string;
  beforeJson?: unknown;
  afterJson?: unknown;
  ipAddress?: string | null;
  createdAt: string;
  actor: { id?: string; fullName: string; email: string | null };
}

/** Paginated audit log response. */
export type AdminAuditLogListResponse = PaginatedResponse<AdminAuditLogItem>;

export type AdminReportExportType = 'bookings' | 'payments' | 'refunds';

/** Query filters for CSV report export and financial analytics filtering. */
export interface AdminReportFilter {
  from?: string;
  to?: string;
  type?: AdminReportExportType;
}

/** Time-series bucket entry for Admin revenue and analytics charts. */
export interface AdminAnalyticsTimeSeriesPoint {
  label: string;
  value: number;
  count?: number;
}

/** Consultation format breakdown item for Admin analytics and reports. */
export interface AdminAnalyticsFormatMixItem {
  format: ConsultationFormat;
  count: number;
  revenuePaise?: number;
}

/** Aggregate metrics, chart series, and recent audit logs for Admin dashboard. */
export interface AdminAnalyticsSummary {
  metrics: {
    totalUsers: number;
    totalBookings: number;
    grossRevenuePaise: number;
    capturedPaymentCount: number;
    totalRefundedPaise: number;
    refundCount: number;
    activeSessionsCount?: number;
    openTicketsCount?: number;
  };
  revenueSeries?: AdminAnalyticsTimeSeriesPoint[];
  monthlySeries?: AdminAnalyticsTimeSeriesPoint[];
  formatMix?: AdminAnalyticsFormatMixItem[];
  recentLogs: AdminAuditLogItem[];
}

/** Query filters for Admin payout approvals queue. */
export interface AdminPayoutFilterQuery extends PaginationQuery {
  status?: PayoutStatus;
}

/** Request payload to settle or reject an astrologer payout request. */
export type AdminUpdatePayoutStatusRequest =
  | { status: PayoutStatus.SETTLED; gatewayReference: string; transferVerified: true }
  | { status: PayoutStatus.REJECTED; failureReason: string };

/** Query filters for Admin Pooja Anushthan orders queue. */
export interface AdminPoojaOrderFilterQuery extends PaginationQuery {
  status?: PoojaOrderStatus;
  search?: string;
}

/** Request payload to update Pooja order status, livestream link, and Prasad tracking. */
export interface AdminUpdatePoojaOrderRequest {
  status?: PoojaOrderStatus;
  livestreamUrl?: string;
  prasadTrackingId?: string;
}
