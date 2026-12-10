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
