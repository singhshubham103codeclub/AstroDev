import type {
  ApiPaginationMeta,
  KundliCalculationResult,
  KundliMatchingResult,
  PanchangResult,
  ServiceCategory,
} from '@astrodev/types';
import type {
  BirthDetailsInput,
  CreateReviewInput,
  KundliMatchingInput,
  LoveCalculatorInput,
  PoojaOrderInput,
  TarotOrderInput,
} from '@astrodev/validations';
import {
  ZODIAC_SIGNS,
  calculateDailyPanchang,
  calculateJanamKundli,
  calculateKundliMatching,
  calculateLoveCompatibility,
} from '@astrodev/utils';
import { apiRequest, apiRequestWithMeta } from '@/lib/api';

export interface CatalogService {
  id: string;
  slug: string;
  name: string;
  category: ServiceCategory;
  description: string;
  durationMinutes: number;
  pricePaise: number;
  ratePerMinPaise: number | null;
}

export interface PrimaryAstrologer {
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
  availability?: Array<{
    id: string;
    dayOfWeek: number;
    startTimeIst: string;
    endTimeIst: string;
    slotMinutes: number;
    isActive: boolean;
  }>;
}

export interface HoroscopeData {
  sign: string;
  periodType: 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY';
  validDate: string;
  prediction: string;
  loveScore: number;
  careerScore: number;
  healthScore: number;
  luckyColor: string;
  luckyNumber: number;
  transitContext?: string;
}

export interface TarotCardResult {
  position: string;
  name: string;
  upright: string;
  element?: string;
}

export interface TarotOrderRecord {
  id: string;
  spreadType: TarotOrderInput['spreadType'];
  question: string;
  cardsJson: TarotCardResult[];
  status: string;
  createdAt: string;
}

export interface PoojaOrderRecord {
  id: string;
  serviceId: string;
  sankalpName: string;
  gotra?: string | null;
  preferredDate: string;
  specialIntention?: string | null;
  amountPaise: number;
  status: string;
  createdAt: string;
  service?: { name: string; slug: string };
}

export interface ReviewRecord {
  id: string;
  rating: number;
  topic: string;
  comment: string;
  isVerified: boolean;
  createdAt: string;
  user?: { fullName: string };
  format?: 'CHAT' | 'AUDIO' | 'VIDEO';
}

export const FALLBACK_ASTROLOGER: PrimaryAstrologer = {
  id: 'acharya-dev-sharma',
  slug: 'acharya-dev-sharma',
  displayName: 'Acharya Dev Sharma',
  title: 'Jyotish Acharya • Kashi Vidvat Parishad Lineage',
  lineage: 'Traditional Varanasi Vedic Jyotish & Navamsha Specialist',
  bio: 'With over 18 years of dedicated practice in Varanasi, Acharya Dev Sharma combines classical Parashari Jyotish, Prashna Kundli, and practical Vedic remedies for clarity in marriage, career, and spiritual growth.',
  experienceYears: 18,
  languages: ['English', 'Hindi', 'Sanskrit'],
  specializations: [
    'Vedic Jyotish',
    'Kundli Matching',
    'Love & Marriage',
    'Career & Finance',
    'Vedic Pooja & Remedies',
  ],
  chatRatePaisePerMin: 2100,
  audioRatePaisePerMin: 3100,
  videoRatePaisePerMin: 4100,
  ratingAvg: 4.9,
  totalConsultations: 12480,
  isOnline: true,
};

export const FALLBACK_SERVICES: CatalogService[] = [
  {
    id: 'svc_chat',
    slug: 'chat-consultation',
    name: '1-on-1 Live Chat Consultation',
    category: 'CONSULTATION' as ServiceCategory,
    description: 'Real-time encrypted chat with Acharya Dev Sharma, Lagna chart sharing & saved remedies.',
    durationMinutes: 15,
    pricePaise: 31500,
    ratePerMinPaise: 2100,
  },
  {
    id: 'svc_audio',
    slug: 'audio-consultation',
    name: 'Private Audio Call Consultation',
    category: 'CONSULTATION' as ServiceCategory,
    description: 'Direct Opus HD voice line with Acharya Dev Sharma for urgent relationship or career clarity.',
    durationMinutes: 15,
    pricePaise: 46500,
    ratePerMinPaise: 3100,
  },
  {
    id: 'svc_video',
    slug: 'video-consultation',
    name: '1-on-1 Video Kundli Suite',
    category: 'CONSULTATION' as ServiceCategory,
    description: 'Face-to-face video consultation with interactive D-1 Lagna and D-9 Navamsha screen sharing.',
    durationMinutes: 15,
    pricePaise: 61500,
    ratePerMinPaise: 4100,
  },
  {
    id: 'svc_kundli_dossier',
    slug: 'janam-kundli-dossier',
    name: 'Comprehensive Janam Kundli Dossier',
    category: 'DOSSIER' as ServiceCategory,
    description: '24-page Lahiri Ayanamsa birth chart, Shadbala, Ashtakavarga & Vimshottari Dasha PDF.',
    durationMinutes: 60,
    pricePaise: 49900,
    ratePerMinPaise: null,
  },
  {
    id: 'svc_varshaphala',
    slug: 'yearly-2026-forecast',
    name: 'Yearly 2026 Varshaphala Forecast',
    category: 'DOSSIER' as ServiceCategory,
    description: '12-month Muntha, Tajika Yoga & monthly Gochar transit guidance.',
    durationMinutes: 60,
    pricePaise: 69900,
    ratePerMinPaise: null,
  },
  {
    id: 'svc_gemstone',
    slug: 'gemstone-advisory',
    name: 'Vedic Gemstone & Ratna Advisory',
    category: 'DOSSIER' as ServiceCategory,
    description: 'Lagna-lord carat, metal, finger, and Muhurat energization dossier.',
    durationMinutes: 45,
    pricePaise: 34900,
    ratePerMinPaise: null,
  },
  {
    id: 'svc_maha_mrityunjaya',
    slug: 'maha-mrityunjaya-jaap',
    name: 'Maha Mrityunjaya Jaap & Hawan',
    category: 'POOJA' as ServiceCategory,
    description: '1,25,000 Vedic mantra recitations in Kashi for health protection, recovery & longevity.',
    durationMinutes: 120,
    pricePaise: 510000,
    ratePerMinPaise: null,
  },
  {
    id: 'svc_rudrabhishek',
    slug: 'kashi-rudrabhishek',
    name: 'Kashi Rudrabhishek Anushthan',
    category: 'POOJA' as ServiceCategory,
    description: 'Sacred Shiva Rudri Abhishek by Kashi Purohits with live Sankalp stream & prasad dispatch.',
    durationMinutes: 90,
    pricePaise: 310000,
    ratePerMinPaise: null,
  },
  {
    id: 'svc_navagraha',
    slug: 'navagraha-shanti-pooja',
    name: 'Navagraha Shanti Anushthan',
    category: 'POOJA' as ServiceCategory,
    description: 'Nine-planet Vedic pacification ritual calibrated to your afflicted Mahadasha & Doshas.',
    durationMinutes: 120,
    pricePaise: 710000,
    ratePerMinPaise: null,
  },
  {
    id: 'svc_kaal_sarp',
    slug: 'kaal-sarp-nivaran',
    name: 'Kaal Sarp & Rahu-Ketu Shanti',
    category: 'POOJA' as ServiceCategory,
    description: 'Traditional Vedic appeasement for Rahu-Ketu axis obstacles and career stagnation.',
    durationMinutes: 120,
    pricePaise: 850000,
    ratePerMinPaise: null,
  },
  {
    id: 'svc_vivah_badha',
    slug: 'vivah-badha-nivaran',
    name: 'Vivah Badha & Mangal Shanti',
    category: 'POOJA' as ServiceCategory,
    description: 'Kumbh Vivah / Katyayani mantra anushthan for harmonious marriage timing.',
    durationMinutes: 90,
    pricePaise: 450000,
    ratePerMinPaise: null,
  },
  {
    id: 'svc_dhan_lakshmi',
    slug: 'sri-sukta-lakshmi-hawan',
    name: 'Sri Sukta & Dhan Lakshmi Hawan',
    category: 'POOJA' as ServiceCategory,
    description: 'Sacred lotus-ghee oblation for business stability, debt relief & righteous prosperity.',
    durationMinutes: 90,
    pricePaise: 610000,
    ratePerMinPaise: null,
  },
];

export const FALLBACK_REVIEWS: ReviewRecord[] = [
  {
    id: 'rev_seed_1',
    rating: 5,
    topic: 'Career & Job Progression',
    comment: 'Acharya Dev Sharma identified my Saturn Antardasha transition to the exact week and suggested simple Guru Gayatri discipline without expensive upsells.',
    isVerified: true,
    createdAt: '2026-10-10T10:30:00.000Z',
    user: { fullName: 'Amit Rawat' },
    format: 'CHAT',
  },
  {
    id: 'rev_seed_2',
    rating: 5,
    topic: 'Marriage & Kundli Matching',
    comment: 'Clear, calm explanation of Nadi and Bhakoot nuances in our 28/36 Ashtakoot chart. Brought immense peace to both families.',
    isVerified: true,
    createdAt: '2026-10-08T14:15:00.000Z',
    user: { fullName: 'Priya Sharma' },
    format: 'VIDEO',
  },
  {
    id: 'rev_seed_3',
    rating: 5,
    topic: 'Business & Wealth',
    comment: 'During our audio call, Acharya ji pinpointed my 10th lord combustion and recommended delaying my partnership signing until Shukla Paksha. Best decision.',
    isVerified: true,
    createdAt: '2026-10-05T08:45:00.000Z',
    user: { fullName: 'Rajesh Vardhan' },
    format: 'AUDIO',
  },
  {
    id: 'rev_seed_4',
    rating: 5,
    topic: 'Love & Relationships',
    comment: 'Compassionate D-9 Navamsha reading. Zero fear-mongering, deeply practical clarity.',
    isVerified: true,
    createdAt: '2026-10-02T17:20:00.000Z',
    user: { fullName: 'Neha Mukherjee' },
    format: 'CHAT',
  },
  {
    id: 'rev_seed_5',
    rating: 4,
    topic: 'Vedic Pooja & Remedies',
    comment: 'Live 1080p stream of our Kashi Rudrabhishek Sankalp arrived right on time, and Prasad reached Bengaluru within 4 days.',
    isVerified: true,
    createdAt: '2026-09-28T06:30:00.000Z',
    user: { fullName: 'S. Kulkarni' },
    format: 'VIDEO',
  },
  {
    id: 'rev_seed_6',
    rating: 5,
    topic: 'Education & Abroad',
    comment: 'Predicted my visa approval window during Rahu-Jupiter transit accurately. Grateful for the honest guidance.',
    isVerified: true,
    createdAt: '2026-09-21T11:10:00.000Z',
    user: { fullName: 'Ananya Deshmukh' },
    format: 'AUDIO',
  },
];

const LOCAL_TAROT_HISTORY_KEY = 'astrodev_mock_tarot_history';
const LOCAL_POOJA_ORDERS_KEY = 'astrodev_mock_pooja_orders';

export async function fetchPrimaryAstrologer(): Promise<PrimaryAstrologer> {
  try {
    return await apiRequest<PrimaryAstrologer>('/astrologers/primary');
  } catch {
    return FALLBACK_ASTROLOGER;
  }
}

export async function fetchCatalogServices(category?: ServiceCategory): Promise<CatalogService[]> {
  try {
    const query = category ? `?category=${category}` : '';
    const rows = await apiRequest<CatalogService[]>(`/services${query}`);
    if (rows.length > 0) return rows;
    return category ? FALLBACK_SERVICES.filter((s) => s.category === category) : FALLBACK_SERVICES;
  } catch {
    return category ? FALLBACK_SERVICES.filter((s) => s.category === category) : FALLBACK_SERVICES;
  }
}

export async function fetchHoroscope(
  sign: string,
  period: 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY',
): Promise<HoroscopeData> {
  const cleanSign = sign.split(' ')[0] ?? sign;
  try {
    return await apiRequest<HoroscopeData>(
      `/astrology/horoscope?sign=${encodeURIComponent(cleanSign)}&period=${period}`,
    );
  } catch {
    const idx = Math.max(0, ZODIAC_SIGNS.findIndex((z) => z.startsWith(cleanSign)));
    const periodFactor = period === 'DAILY' ? 1 : period === 'WEEKLY' ? 2 : period === 'MONTHLY' ? 3 : 4;
    const colors = ['Ivory White', 'Saffron Gold', 'Emerald Green', 'Crimson Lotus', 'Amber Ochre'];
    return {
      sign,
      periodType: period,
      validDate: new Date().toISOString().slice(0, 10),
      prediction: `For ${sign} natives, the ${period.toLowerCase()} sidereal Moon and Jupiter aspect supports disciplined clarity in work, harmonious communication at home, and patient financial discernment.`,
      loveScore: 76 + (((idx + periodFactor) * 3) % 21),
      careerScore: 79 + (((idx + periodFactor) * 5) % 19),
      healthScore: 80 + (((idx + periodFactor) * 7) % 18),
      luckyColor: colors[(idx + periodFactor) % colors.length] ?? 'Saffron Gold',
      luckyNumber: ((idx * 2 + periodFactor) % 9) + 1,
      transitContext: 'Sidereal Lahiri Gochar • Updated 05:00 AM IST',
    };
  }
}

export async function fetchPanchang(date: string, location: string): Promise<PanchangResult> {
  try {
    return await apiRequest<PanchangResult>(
      `/astrology/panchang?date=${encodeURIComponent(date)}&location=${encodeURIComponent(location)}`,
    );
  } catch {
    return calculateDailyPanchang(date, location);
  }
}

export async function calculateKundliReport(
  input: BirthDetailsInput,
  options?: { saveToProfile?: boolean; token?: string | null },
): Promise<{ reportId: string | null; calculation: KundliCalculationResult; fromApi: boolean }> {
  const endpoint =
    options?.saveToProfile && options.token ? '/astrology/kundli/saved' : '/astrology/kundli';
  try {
    const res = await apiRequest<{ reportId: string; calculation: KundliCalculationResult }>(
      endpoint,
      {
        method: 'POST',
        token: options?.token,
        body: JSON.stringify(input),
      },
    );
    return { reportId: res.reportId, calculation: res.calculation, fromApi: true };
  } catch {
    return {
      reportId: null,
      calculation: calculateJanamKundli({
        birthDate: input.birthDate,
        birthTime: input.birthTime,
        latitude: input.latitude,
        longitude: input.longitude,
        timezoneOffsetMinutes: input.timezoneOffsetMinutes,
      }),
      fromApi: false,
    };
  }
}

export async function calculateMatchingReport(input: KundliMatchingInput): Promise<KundliMatchingResult> {
  try {
    return await apiRequest<KundliMatchingResult>('/astrology/kundli-matching', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  } catch {
    return calculateKundliMatching(
      {
        birthDate: input.boy.birthDate,
        birthTime: input.boy.birthTime,
        latitude: input.boy.latitude,
        longitude: input.boy.longitude,
        timezoneOffsetMinutes: input.boy.timezoneOffsetMinutes,
      },
      {
        birthDate: input.girl.birthDate,
        birthTime: input.girl.birthTime,
        latitude: input.girl.latitude,
        longitude: input.girl.longitude,
        timezoneOffsetMinutes: input.girl.timezoneOffsetMinutes,
      },
    );
  }
}

export async function computeLoveCompatibility(input: LoveCalculatorInput) {
  try {
    return await apiRequest<{
      overallScore: number;
      emotionalHarmony: number;
      communicationScore: number;
      longTermStability: number;
      lifePathOne: number;
      lifePathTwo: number;
      methodologyNote: string;
    }>('/astrology/love-compatibility', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  } catch {
    const base = calculateLoveCompatibility(
      input.personOneName,
      input.personOneBirthDate,
      input.personTwoName,
      input.personTwoBirthDate,
    );
    const sumDigits = (s: string) =>
      ((s.replace(/\D/g, '').split('').reduce((a, b) => a + Number(b), 0) - 1) % 9) + 1;
    return {
      ...base,
      lifePathOne: sumDigits(input.personOneBirthDate),
      lifePathTwo: sumDigits(input.personTwoBirthDate),
    };
  }
}

export interface CalculatorResult {
  calculator: string;
  subjectName: string;
  rashi: string;
  lagna: string;
  nakshatra: string;
  manglik: KundliCalculationResult['doshas']['manglik'];
  kaalSarp: KundliCalculationResult['doshas']['kaalSati' extends never ? never : 'kaalSarp'];
  sadeSati: KundliCalculationResult['doshas']['sadeSati'];
  mulank: number;
  bhagyank: number;
  recommendedRudraksha: string;
  methodologyNote: string;
}

const RUDRAKSHA_BY_MULANK: Record<number, string> = {
  1: '1 Mukhi or 12 Mukhi Rudraksha (Surya)',
  2: '2 Mukhi Rudraksha (Chandra)',
  3: '5 Mukhi Rudraksha (Brihaspati)',
  4: '8 Mukhi Rudraksha (Rahu)',
  5: '4 Mukhi Rudraksha (Budha)',
  6: '6 Mukhi or 13 Mukhi Rudraksha (Shukra)',
  7: '9 Mukhi Rudraksha (Ketu)',
  8: '7 Mukhi or 14 Mukhi Rudraksha (Shani)',
  9: '3 Mukhi Rudraksha (Mangal)',
};

export async function runAstrologyCalculator(
  slug: string,
  input: BirthDetailsInput,
): Promise<CalculatorResult> {
  try {
    return await apiRequest<CalculatorResult>(`/astrology/calculators/${slug}`, {
      method: 'POST',
      body: JSON.stringify(input),
    });
  } catch {
    const chart = calculateJanamKundli({
      birthDate: input.birthDate,
      birthTime: input.birthTime,
      latitude: input.latitude,
      longitude: input.longitude,
      timezoneOffsetMinutes: input.timezoneOffsetMinutes,
    });
    const day = Number(input.birthDate.slice(8, 10)) || 1;
    const mulank = ((day - 1) % 9) + 1;
    const totalDigits = input.birthDate
      .replace(/\D/g, '')
      .split('')
      .reduce((acc, d) => acc + Number(d), 0);
    const bhagyank = ((Math.max(1, totalDigits) - 1) % 9) + 1;
    return {
      calculator: slug,
      subjectName: input.fullName,
      rashi: chart.moonSign,
      lagna: chart.ascendant.sign,
      nakshatra: `${chart.nakshatra} (Pada ${chart.nakshatraPada})`,
      manglik: chart.doshas.manglik,
      kaalSarp: chart.doshas.kaalSarp,
      sadeSati: chart.doshas.sadeSati,
      mulank,
      bhagyank,
      recommendedRudraksha: RUDRAKSHA_BY_MULANK[mulank] ?? '5 Mukhi Rudraksha',
      methodologyNote: chart.methodologyNote,
    };
  }
}

const TAROT_DECK: TarotCardResult[] = [
  { position: 'Root / Past', name: 'The Hermit (Shani)', upright: 'Disciplined reflection and inner mastery shaped your current readiness.' },
  { position: 'Present Energy', name: 'The Sun (Surya)', upright: 'Warm clarity, authentic confidence, and visible recognition illuminate your path.' },
  { position: 'Guidance & Outcome', name: 'The Star (Nakshatra)', upright: 'Quiet faith and aligned action bring steady healing and fulfillment.' },
  { position: 'Core Challenge', name: 'Wheel of Fortune (Karmachakra)', upright: 'A cyclical turning point invites flexibility over rigid attachment.' },
  { position: 'Hidden Support', name: 'High Priestess (Chandra)', upright: 'Trust subtle intuition and measured silence before committing.' },
  { position: 'Near Future', name: 'Ten of Pentacles', upright: 'Grounded stability in family, home, and long-term resources.' },
];

export async function createTarotReading(
  input: TarotOrderInput,
  token?: string | null,
): Promise<{ record: TarotOrderRecord; usedMock: boolean }> {
  if (token) {
    try {
      const record = await apiRequest<TarotOrderRecord>('/astrology/tarot', {
        method: 'POST',
        token,
        body: JSON.stringify(input),
      });
      saveMockTarotOrder(record);
      return { record, usedMock: false };
    } catch {
      // Fallback below if API unreachable
    }
  }
  const count = input.spreadType === 'CELTIC_CROSS' ? 6 : 3;
  const seed = input.question.length + input.spreadType.length;
  const cards = Array.from({ length: count }, (_, idx) => TAROT_DECK[(seed + idx) % TAROT_DECK.length]!);
  const record: TarotOrderRecord = {
    id: `tarot_local_${Date.now()}`,
    spreadType: input.spreadType,
    question: input.question,
    cardsJson: cards,
    status: 'COMPLETED',
    createdAt: new Date().toISOString(),
  };
  saveMockTarotOrder(record);
  return { record, usedMock: true };
}

function saveMockTarotOrder(record: TarotOrderRecord) {
  if (typeof window === 'undefined') return;
  try {
    const existing = getMockTarotHistory();
    window.localStorage.setItem(
      LOCAL_TAROT_HISTORY_KEY,
      JSON.stringify([record, ...existing.filter((r) => r.id !== record.id)].slice(0, 10)),
    );
  } catch {
    // Ignore storage error
  }
}

export function getMockTarotHistory(): TarotOrderRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(LOCAL_TAROT_HISTORY_KEY);
    return raw ? (JSON.parse(raw) as TarotOrderRecord[]) : [];
  } catch {
    return [];
  }
}

export async function createPoojaBooking(
  input: PoojaOrderInput,
  token: string,
): Promise<PoojaOrderRecord> {
  const order = await apiRequest<PoojaOrderRecord>('/astrology/pooja', {
    method: 'POST',
    token,
    body: JSON.stringify(input),
  });
  if (typeof window !== 'undefined') {
    try {
      const existing = getMockPoojaOrders();
      window.localStorage.setItem(
        LOCAL_POOJA_ORDERS_KEY,
        JSON.stringify([order, ...existing].slice(0, 15)),
      );
    } catch {
      // Ignore storage error
    }
  }
  return order;
}

export function getMockPoojaOrders(): PoojaOrderRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(LOCAL_POOJA_ORDERS_KEY);
    return raw ? (JSON.parse(raw) as PoojaOrderRecord[]) : [];
  } catch {
    return [];
  }
}

export async function fetchReviewsPage(
  page = 1,
  limit = 12,
): Promise<{ items: ReviewRecord[]; meta: ApiPaginationMeta; fromFallback: boolean }> {
  try {
    const res = await apiRequestWithMeta<ReviewRecord[]>(`/reviews?page=${page}&limit=${limit}`);
    if (res.data.length > 0) {
      return {
        items: res.data,
        meta: res.meta ?? { page, limit, total: res.data.length, totalPages: 1 },
        fromFallback: false,
      };
    }
  } catch {
    // Fall through to seeded sanctuary reviews
  }
  return {
    items: FALLBACK_REVIEWS,
    meta: { page: 1, limit, total: FALLBACK_REVIEWS.length, totalPages: 1 },
    fromFallback: true,
  };
}

export async function submitReview(input: CreateReviewInput, token: string): Promise<ReviewRecord> {
  return apiRequest<ReviewRecord>('/reviews', {
    method: 'POST',
    token,
    body: JSON.stringify(input),
  });
}
