import { z } from 'zod';
import {
  AstrologerVerificationStatus,
  BookingStatus,
  BroadcastAudience,
  BroadcastChannel,
  ConsultationFormat,
  ConsultationStatus,
  PaymentStatus,
  PayoutStatus,
  RefundTarget,
  ReviewModerationStatus,
  ServiceCategory,
  TicketStatus,
  UserRole,
  WalletTransactionType,
} from '@astrodev/types';

// ---------- Shared Reusable Primitives & Security Helpers ----------

const MAX_SAFE_PAISE = 100_000_000;

/** Validates a calendar YYYY-MM-DD date string without month/day rollover. */
export function isValidIsoCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parts = value.split('-');
  const year = Number(parts[0]);
  const month = Number(parts[1]);
  const day = Number(parts[2]);
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) {
    return false;
  }
  if (year < 1000 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

function parseTime24hToMinutes(value: string): number {
  const [hoursStr, minsStr] = value.split(':');
  return Number(hoursStr) * 60 + Number(minsStr);
}

function parseQueryNumber(val: unknown): unknown {
  if (val === undefined) return undefined;
  if (typeof val === 'number') return val;
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (!trimmed || !/^-?\d+(?:\.\d+)?$/.test(trimmed)) {
      return Number.NaN;
    }
    return Number(trimmed);
  }
  return Number.NaN;
}

function parseQueryBoolean(val: unknown): unknown {
  if (val === undefined) return undefined;
  if (typeof val === 'boolean') return val;
  if (typeof val === 'string') {
    const normalized = val.trim().toLowerCase();
    if (normalized === 'true') return true;
    if (normalized === 'false') return false;
  }
  return val;
}

function queryIntSchema(min: number, max: number, label = 'Value') {
  return z.preprocess(
    parseQueryNumber,
    z
      .number({ invalid_type_error: `${label} must be an integer` })
      .finite(`${label} must be finite`)
      .int(`${label} must be a whole integer`)
      .min(min, `${label} must be at least ${min}`)
      .max(max, `${label} must not exceed ${max}`),
  );
}

const queryBooleanSchema = z.preprocess(
  parseQueryBoolean,
  z.boolean({ invalid_type_error: 'Expected a boolean query flag' }),
);

function safePaiseSchema(min: number, max: number, message?: string) {
  return z
    .number({ invalid_type_error: 'Amount must be a number in paise' })
    .finite('Amount must be finite')
    .int('Amount must be a whole integer in paise')
    .min(min, message ?? `Amount must be at least ${min} paise`)
    .max(max, message ?? `Amount must not exceed ${max} paise`);
}

function hasAtLeastOneDefinedField(obj: Record<string, unknown>): boolean {
  return Object.values(obj).some((v) => v !== undefined);
}

export const phoneSchema = z
  .string()
  .trim()
  .regex(/^\+?[1-9]\d{9,14}$/, 'Enter a valid 10-15 digit mobile number');

export const idempotencyKeySchema = z
  .string()
  .trim()
  .min(8, 'Idempotency key must be at least 8 characters')
  .max(120, 'Idempotency key must not exceed 120 characters')
  .regex(
    /^[a-zA-Z0-9][a-zA-Z0-9._:-]{7,119}$/,
    'Idempotency key may only contain letters, digits, ., _, :, and -',
  );

export const resourceIdSchema = z
  .string()
  .trim()
  .min(2, 'Identifier must be at least 2 characters')
  .max(128, 'Identifier must not exceed 128 characters')
  .regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]{1,127}$/, 'Identifier contains invalid characters');

export const bookingIdentifierSchema = z
  .string()
  .trim()
  .min(3, 'Booking identifier must be at least 3 characters')
  .max(128, 'Booking identifier must not exceed 128 characters')
  .regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]{2,127}$/, 'Enter a valid booking identifier');

export const isoDateSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD date format')
  .refine(isValidIsoCalendarDate, 'Enter a valid calendar date');

export const time24hSchema = z
  .string()
  .trim()
  .regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/, 'Use valid 24-hour HH:MM time format');

export const timeWithSecondsSchema = z
  .string()
  .trim()
  .regex(/^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/, 'Use valid 24-hour HH:MM time format');

export const isoDatetimeSchema = z
  .string()
  .trim()
  .datetime({ offset: true, message: 'Use a valid ISO 8601 date-time string' })
  .refine((val) => isValidIsoCalendarDate(val.slice(0, 10)), 'Date-time contains an invalid calendar date');

export const httpsUrlSchema = z
  .string()
  .trim()
  .min(1, 'URL is required')
  .max(500, 'URL must not exceed 500 characters')
  .url('Enter a valid URL')
  .refine((url) => {
    try {
      return new URL(url).protocol === 'https:';
    } catch {
      return false;
    }
  }, 'URL must use the HTTPS protocol');

export const promoCodeInputSchema = z
  .string()
  .trim()
  .min(3, 'Promo code must be at least 3 characters')
  .max(32, 'Promo code must not exceed 32 characters')
  .transform((v) => v.toUpperCase())
  .refine(
    (v) => /^[A-Z0-9][A-Z0-9_-]{2,31}$/.test(v),
    'Promo code may only contain letters, digits, underscores, and hyphens',
  );

export const paginationSchema = z.object({
  page: queryIntSchema(1, 10_000, 'Page').default(1),
  limit: queryIntSchema(1, 100, 'Limit').default(20),
});

// ---------- Auth & Customer Identity Schemas ----------

export const requestOtpSchema = z
  .object({
    identifier: z.string().trim().min(5, 'Enter a valid mobile number or email').max(160),
    channel: z.enum(['SMS', 'EMAIL']).default('SMS'),
  })
  .strict();

export const verifyOtpSchema = z
  .object({
    identifier: z.string().trim().min(5).max(160),
    code: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit verification code'),
    fullName: z.string().trim().min(2).max(100).optional(),
  })
  .strict();

export const registerSchema = z
  .object({
    fullName: z.string().trim().min(2, 'Full name is required').max(100),
    email: z.string().trim().email('Valid email is required').max(160),
    phone: phoneSchema.optional(),
    password: z.string().min(8, 'Password must be at least 8 characters').max(128),
  })
  .strict();

export const loginSchema = z
  .object({
    identifier: z.string().trim().min(3, 'Email or mobile is required').max(160),
    password: z.string().min(8, 'Password is required').max(128),
  })
  .strict();

export const updateProfileSchema = z
  .object({
    fullName: z.string().trim().min(2).max(100).optional(),
    preferredLanguage: z.enum(['en', 'hi']).optional(),
  })
  .strict();

export const birthDetailsSchema = z
  .object({
    label: z.string().trim().min(1).max(60).default('Self'),
    fullName: z.string().trim().min(2, 'Name is required').max(100),
    gender: z.enum(['MALE', 'FEMALE', 'OTHER']).default('MALE'),
    birthDate: isoDateSchema,
    birthTime: timeWithSecondsSchema,
    birthPlace: z.string().trim().min(2, 'Birth city is required').max(160),
    latitude: z.number().finite().min(-90).max(90).default(25.3176),
    longitude: z.number().finite().min(-180).max(180).default(82.9739),
    timezoneOffsetMinutes: z.number().finite().min(-720).max(840).default(330),
  })
  .strict();

// ---------- Customer Notifications, Auto-Recharge, Support & Dossiers ----------

export const notificationFilterSchema = paginationSchema.extend({
  unreadOnly: queryBooleanSchema.optional(),
  channel: z.nativeEnum(BroadcastChannel).optional(),
});

export const autoRechargeConfigSchema = z
  .object({
    enabled: z.boolean(),
    thresholdInr: z
      .number()
      .finite()
      .int('Threshold must be a whole integer in INR')
      .min(50, 'Minimum auto-recharge threshold is ₹50')
      .max(10_000, 'Maximum auto-recharge threshold is ₹10,000'),
    topupInr: z
      .number()
      .finite()
      .int('Top-up amount must be a whole integer in INR')
      .min(50, 'Minimum auto-recharge top-up is ₹50')
      .max(100_000, 'Maximum auto-recharge top-up is ₹1,00,000'),
    paymentMethod: z.enum(['UPI', 'CARD']),
  })
  .strict();

export const createSupportTicketSchema = z
  .object({
    fullName: z.string().trim().min(2, 'Full name is required').max(100),
    mobile: phoneSchema,
    category: z.string().trim().min(2, 'Support category is required').max(60),
    bookingRef: bookingIdentifierSchema.max(40, 'Booking reference must not exceed 40 characters').optional(),
    message: z.string().trim().min(8, 'Please describe your inquiry in at least 8 characters').max(2000),
  })
  .strict();

export const supportTicketQuerySchema = paginationSchema.extend({
  status: z.nativeEnum(TicketStatus).optional(),
});

export const supportTicketFilterSchema = supportTicketQuerySchema;

export const createDossierOrderSchema = z
  .object({
    serviceId: resourceIdSchema,
    birthProfileId: resourceIdSchema.optional(),
    birthDetails: birthDetailsSchema.optional(),
    idempotencyKey: idempotencyKeySchema,
  })
  .strict()
  .refine((data) => Boolean(data.birthProfileId || data.birthDetails), {
    message: 'Either birthProfileId or birthDetails must be provided',
    path: ['birthProfileId'],
  });

// ---------- Bookings & Consultations ----------

export const createBookingSchema = z
  .object({
    serviceId: resourceIdSchema,
    astrologerId: resourceIdSchema.optional(),
    format: z.nativeEnum(ConsultationFormat),
    topic: z.string().trim().min(2, 'Consultation topic is required').max(100),
    slotStartIso: isoDatetimeSchema.optional(),
    isInstant: z.boolean().default(false),
    expectsFreeTrial: z.boolean().optional(),
    birthProfileId: resourceIdSchema.optional(),
    birthDetails: birthDetailsSchema.optional(),
    notes: z.string().trim().max(1000).optional(),
    idempotencyKey: idempotencyKeySchema.optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (!data.isInstant && !data.slotStartIso) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Scheduled bookings require a valid slotStartIso timestamp',
        path: ['slotStartIso'],
      });
    }
  });

export const bookingFilterSchema = paginationSchema.extend({
  reviewEligible: queryBooleanSchema.optional(),
  status: z.nativeEnum(BookingStatus).optional(),
  search: z.string().trim().min(1).max(100).optional(),
});

export const astrologerSlotQuerySchema = z.object({
  date: isoDateSchema.optional(),
});

export const rescheduleBookingSchema = z
  .object({
    newSlotStartIso: isoDatetimeSchema,
    reason: z.string().trim().min(3).max(300).optional(),
  })
  .strict();

export const cancelBookingSchema = z
  .object({
    reason: z.string().trim().min(3, 'Please provide a brief cancellation reason').max(300),
  })
  .strict();

export const postMessageSchema = z
  .object({
    content: z.string().trim().min(1, 'Message content is required').max(2000),
    messageType: z.enum(['TEXT', 'SYSTEM', 'REMEDY']).default('TEXT'),
    clientMessageId: z.string().trim().min(4).max(100).optional(),
  })
  .strict();

export const pauseConsultationSchema = z
  .object({
    reason: z.string().trim().min(2).max(200).optional(),
  })
  .strict();

export const resumeConsultationSchema = z.object({}).strict();

export const endConsultationSchema = z
  .object({
    summaryNote: z.string().trim().min(1).max(2000).optional(),
  })
  .strict();

// ---------- Wallet, Payments, Promos & Astrology Orders ----------

export const applyPromoCodeSchema = z
  .object({
    code: promoCodeInputSchema,
    amountInr: z.number().finite().int().min(1).max(100_000).optional(),
  })
  .strict();

export const initiateRechargeSchema = z
  .object({
    amountInr: z
      .number()
      .finite()
      .int('Recharge amount must be a whole integer in INR')
      .min(50, 'Minimum recharge is ₹50')
      .max(100_000, 'Maximum single recharge is ₹1,00,000'),
    promoCode: promoCodeInputSchema.optional(),
    paymentMethod: z.enum(['UPI', 'CARD', 'NETBANKING', 'WALLET']).default('UPI'),
    idempotencyKey: idempotencyKeySchema,
  })
  .strict();

export const verifyPaymentSchema = z
  .object({
    paymentId: resourceIdSchema,
    gatewayOrderId: z.string().trim().min(3).max(128),
    gatewayPaymentId: z.string().trim().min(3).max(128),
    gatewaySignature: z.string().trim().min(8).max(512),
  })
  .strict();

export const walletTransactionsQuerySchema = paginationSchema.extend({
  filter: z.enum(['ALL', 'CREDIT', 'DEBIT', 'REFUND']).optional(),
  type: z.nativeEnum(WalletTransactionType).optional(),
});

export const kundliMatchingSchema = z
  .object({
    boy: birthDetailsSchema,
    girl: birthDetailsSchema,
  })
  .strict();

export const loveCalculatorSchema = z
  .object({
    personOneName: z.string().trim().min(2).max(80),
    personOneBirthDate: isoDateSchema,
    personTwoName: z.string().trim().min(2).max(80),
    personTwoBirthDate: isoDateSchema,
  })
  .strict();

export const poojaOrderSchema = z
  .object({
    serviceId: resourceIdSchema,
    sankalpName: z.string().trim().min(2, 'Sankalp name is required').max(120),
    gotra: z.string().trim().min(1).max(80).optional(),
    preferredDate: isoDateSchema,
    specialIntention: z.string().trim().max(600).optional(),
    deliveryAddress: z.string().trim().min(5).max(500).optional(),
    idempotencyKey: idempotencyKeySchema,
  })
  .strict();

export const tarotOrderSchema = z
  .object({
    spreadType: z.enum(['THREE_CARD', 'CELTIC_CROSS', 'LOVE_INSIGHT', 'CAREER_CLARITY']),
    question: z.string().trim().min(5, 'Enter your question for the tarot spread').max(500),
  })
  .strict();

export const createReviewSchema = z
  .object({
    bookingId: bookingIdentifierSchema,
    rating: z.number().finite().int().min(1).max(5),
    topic: z.string().trim().min(2).max(60),
    comment: z.string().trim().min(10, 'Please write at least 10 characters').max(1000),
  })
  .strict();

export const publicReviewsQuerySchema = paginationSchema.extend({
  astrologerId: resourceIdSchema.optional(),
  limit: queryIntSchema(1, 100, 'Limit').default(12),
  rating: queryIntSchema(1, 5, 'Rating').optional(),
  topic: z.string().trim().min(1).max(60).optional(),
  format: z.nativeEnum(ConsultationFormat).optional(),
  sort: z.enum(['recent', 'highest']).optional(),
});

// ---------- Kundli Calculation Result Deserialization Schemas ----------

export const planetaryPositionSchema = z.object({
  planet: z.string(),
  sanskritName: z.string(),
  longitude: z.number(),
  sign: z.string(),
  signIndex: z.number().int(),
  degreeInSign: z.number(),
  nakshatra: z.string(),
  pada: z.number().int(),
  house: z.number().int(),
  isRetrograde: z.boolean(),
});

export const dashaPeriodSchema = z.object({
  planet: z.string(),
  startDate: z.string(),
  endDate: z.string(),
  durationYears: z.number(),
  isCurrent: z.boolean(),
});

export const kundliCalculationResultSchema = z.object({
  calculatedAt: z.string(),
  ayanamsaName: z.literal('Lahiri (Chitrapaksha)'),
  ayanamsaDegrees: z.number(),
  ascendant: z.object({
    longitude: z.number(),
    sign: z.string(),
    signIndex: z.number().int(),
    degreeInSign: z.number(),
    nakshatra: z.string(),
    pada: z.number().int(),
  }),
  moonSign: z.string(),
  sunSign: z.string(),
  nakshatra: z.string(),
  nakshatraPada: z.number().int(),
  planets: z.array(planetaryPositionSchema),
  dashas: z.array(dashaPeriodSchema),
  doshas: z.object({
    manglik: z.object({
      present: z.boolean(),
      severity: z.enum(['NONE', 'MILD', 'STRONG']),
      reason: z.string(),
    }),
    kaalSarp: z.object({
      present: z.boolean(),
      type: z.string().nullable(),
      reason: z.string(),
    }),
    sadeSati: z.object({
      active: z.boolean(),
      phase: z.string().nullable(),
    }),
  }),
  methodologyNote: z.string(),
});

// ---------- Astrologer Panel Schemas ----------

const astrologerProfileFields = {
  displayName: z.string().trim().min(2).max(120).optional(),
  title: z.string().trim().min(2).max(180).optional(),
  lineage: z.string().trim().min(2).max(200).optional(),
  bio: z.string().trim().min(10, 'Bio must be at least 10 characters').max(2000).optional(),
  experienceYears: z.number().finite().int().min(1).max(80).optional(),
  languages: z.array(z.string().trim().min(2).max(50)).min(1).max(15).optional(),
  specializations: z.array(z.string().trim().min(2).max(80)).min(1).max(15).optional(),
  chatRatePaisePerMin: safePaiseSchema(100, 100_000, 'Chat rate must be 100–100,000 paise/min').optional(),
  audioRatePaisePerMin: safePaiseSchema(100, 100_000, 'Audio rate must be 100–100,000 paise/min').optional(),
  videoRatePaisePerMin: safePaiseSchema(100, 100_000, 'Video rate must be 100–100,000 paise/min').optional(),
};

export const updateAstrologerProfileSchema = z
  .object(astrologerProfileFields)
  .strict()
  .refine(hasAtLeastOneDefinedField, 'Provide at least one profile field to update');

export const updateAstrologerStatusSchema = z
  .object({
    isOnline: z.boolean(),
  })
  .strict();

export const updateAvailabilitySchema = z
  .object({
    dayOfWeek: z.number().finite().int().min(0, 'dayOfWeek must be 0..6').max(6, 'dayOfWeek must be 0..6'),
    startTimeIst: time24hSchema,
    endTimeIst: time24hSchema,
    slotMinutes: z
      .number()
      .finite()
      .int('Slot minutes must be a whole integer')
      .min(15, 'Slot duration must be at least 15 minutes')
      .max(120, 'Slot duration cannot exceed 120 minutes')
      .default(30),
    isActive: z.boolean().default(true),
  })
  .strict()
  .superRefine((data, ctx) => {
    const startMins = parseTime24hToMinutes(data.startTimeIst);
    const endMins = parseTime24hToMinutes(data.endTimeIst);
    if (startMins >= endMins) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'End time (IST) must be strictly after start time',
        path: ['endTimeIst'],
      });
      return;
    }
    if (data.isActive && endMins - startMins < data.slotMinutes) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Active shift duration must be at least as long as slotMinutes',
        path: ['endTimeIst'],
      });
    }
  });

export const astrologerQueueQuerySchema = paginationSchema.extend({
  statusGroup: z.enum(['ALL', 'UPCOMING_LIVE', 'COMPLETED', 'CANCELLED']).optional(),
  format: z.nativeEnum(ConsultationFormat).optional(),
  search: z.string().trim().min(1).max(100).optional(),
});

export const astrologerUpdateBookingStatusSchema = z
  .object({
    status: z.enum([BookingStatus.IN_PROGRESS, BookingStatus.COMPLETED, BookingStatus.NO_SHOW]),
    reason: z.string().trim().min(3).max(300).optional(),
  })
  .strict();

export const prescribeRemediesSchema = z
  .object({
    remedies: z
      .array(z.string().trim().min(3, 'Remedy must be at least 3 characters').max(500))
      .min(1, 'At least one remedy is required')
      .max(20, 'Cannot prescribe more than 20 remedies at once'),
    summaryNote: z.string().trim().min(1).max(2000).optional(),
  })
  .strict();

export const createPayoutRequestSchema = z
  .object({
    amountPaise: safePaiseSchema(
      50_000,
      50_000_000,
      'Payout amount must be an integer between 50,000 paise (₹500) and 50,000,000 paise',
    ),
    bankLabel: z.string().trim().max(90).regex(/^[A-Za-z][A-Za-z .&'-]{1,75} (?:\*{4}|•{4}) ?\d{4}$/, 'Use a bank name and masked suffix, e.g. HDFC ****1234'),
    idempotencyKey: idempotencyKeySchema,
  })
  .strict();

export const astrologerPayoutQuerySchema = paginationSchema.extend({
  status: z.nativeEnum(PayoutStatus).optional(),
});

// ---------- Admin Portal Schemas ----------

export const processRefundSchema = z
  .object({
    paymentId: resourceIdSchema,
    amountPaise: safePaiseSchema(
      1,
      MAX_SAFE_PAISE,
      'Refund amount must be a positive integer in paise',
    ),
    reason: z.string().trim().min(3, 'Refund reason is required').max(300),
    refundTarget: z.nativeEnum(RefundTarget).optional(),
    idempotencyKey: idempotencyKeySchema.optional(),
  })
  .strict();

export const upsertServiceSchema = z
  .object({
    slug: z
      .string()
      .trim()
      .min(2)
      .max(100)
      .regex(/^[a-z0-9][a-z0-9_-]{1,99}$/, 'Service slug must be lowercase alphanumeric with hyphens or underscores'),
    name: z.string().trim().min(2).max(150),
    category: z.nativeEnum(ServiceCategory),
    description: z.string().trim().min(5).max(1000),
    durationMinutes: z.number().finite().int().min(5).max(480),
    pricePaise: safePaiseSchema(0, MAX_SAFE_PAISE, 'Price must be a non-negative integer in paise'),
    ratePerMinPaise: safePaiseSchema(0, MAX_SAFE_PAISE, 'Rate must be a non-negative integer in paise').nullable().optional(),
  })
  .strict();

export const adminCustomersQuerySchema = paginationSchema.extend({
  search: z.string().trim().min(1).max(100).optional(),
  role: z.nativeEnum(UserRole).optional(),
  isActive: queryBooleanSchema.optional(),
});

export const updateCustomerStatusSchema = z
  .object({
    isActive: z.boolean(),
    reason: z.string().trim().min(3).max(300).optional(),
  })
  .strict();

export const adminUpdateAstrologerSchema = z
  .object({
    ...astrologerProfileFields,
    isOnline: z.boolean().optional(),
    verifiedStatus: z.nativeEnum(AstrologerVerificationStatus).optional(),
  })
  .strict()
  .refine(hasAtLeastOneDefinedField, 'Provide at least one astrologer field to update');

export const adminServicesQuerySchema = paginationSchema.extend({
  category: z.nativeEnum(ServiceCategory).optional(),
  isActive: queryBooleanSchema.optional(),
  search: z.string().trim().min(1).max(100).optional(),
});

export const adminBookingsQuerySchema = paginationSchema
  .extend({
    status: z.nativeEnum(BookingStatus).optional(),
    format: z.nativeEnum(ConsultationFormat).optional(),
    search: z.string().trim().min(1).max(100).optional(),
    from: isoDateSchema.optional(),
    to: isoDateSchema.optional(),
  })
  .superRefine((data, ctx) => {
    if (data.from && data.to && data.from > data.to) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Start date must be on or before end date',
        path: ['from'],
      });
    }
  });

export const adminBookingStatusSchema = z
  .object({
    status: z.enum([
      BookingStatus.CONFIRMED,
      BookingStatus.IN_PROGRESS,
      BookingStatus.COMPLETED,
      BookingStatus.CANCELLED,
      BookingStatus.NO_SHOW,
    ]),
    reason: z.string().trim().min(3, 'Audit reason is required').max(300),
  })
  .strict();

export const adminConsultationsQuerySchema = paginationSchema.extend({
  status: z.nativeEnum(ConsultationStatus).optional(),
  flaggedOnly: queryBooleanSchema.optional(),
  search: z.string().trim().min(1).max(100).optional(),
});

export const forceEndConsultationSchema = z
  .object({
    reason: z.string().trim().min(3, 'Force-end reason is required').max(500),
  })
  .strict();

export const moderateConsultationSchema = z
  .object({
    moderatorNote: z.string().trim().max(1000),
    isFlagged: z.boolean(),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.isFlagged && data.moderatorNote.length < 3) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Provide a moderator note (at least 3 characters) when flagging a session',
        path: ['moderatorNote'],
      });
    }
  });

export const adminWalletAdjustSchema = z
  .object({
    direction: z.enum(['CREDIT', 'DEBIT']),
    amountPaise: safePaiseSchema(
      1,
      10_000_000,
      'Adjustment amount must be an integer between 1 and 10,000,000 paise',
    ),
    reason: z.string().trim().min(5, 'Detailed audit reason (min 5 characters) is required').max(500),
    idempotencyKey: idempotencyKeySchema,
  })
  .strict();

export const adminWalletAdjustmentsQuerySchema = paginationSchema.extend({
  userId: resourceIdSchema.optional(),
});

export const adminPaymentsQuerySchema = paginationSchema.extend({
  status: z.nativeEnum(PaymentStatus).optional(),
  search: z.string().trim().min(1).max(100).optional(),
});

export const adminRefundsQuerySchema = paginationSchema.extend({
  status: z.string().trim().min(2).max(40).optional(),
  paymentId: resourceIdSchema.optional(),
  refundTarget: z.nativeEnum(RefundTarget).optional(),
});

export const adminReviewsQuerySchema = paginationSchema.extend({
  rating: queryIntSchema(1, 5, 'Rating').optional(),
  moderationStatus: z.nativeEnum(ReviewModerationStatus).optional(),
});

export const moderateReviewSchema = z
  .object({
    moderationStatus: z.nativeEnum(ReviewModerationStatus),
    expectedModeratedAt: z.string().datetime().nullable().optional(),
    reason: z.string().trim().min(3).max(300).optional(),
  })
  .strict();

export const createBroadcastSchema = z
  .object({
    title: z.string().trim().min(3, 'Broadcast title must be at least 3 characters').max(120),
    audience: z.nativeEnum(BroadcastAudience),
    channel: z.nativeEnum(BroadcastChannel),
    body: z.string().trim().min(5, 'Broadcast message must be at least 5 characters').max(1000),
  })
  .strict();

export const adminTicketFilterSchema = paginationSchema.extend({
  status: z.nativeEnum(TicketStatus).optional(),
  category: z.string().trim().min(1).max(60).optional(),
  search: z.string().trim().min(1).max(100).optional(),
});

export const updateSupportTicketSchema = z
  .object({
    status: z.nativeEnum(TicketStatus),
    adminReply: z.string().trim().max(2000).optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.adminReply !== undefined && data.adminReply.length > 0 && data.adminReply.length < 3) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Admin reply must be at least 3 characters when provided',
        path: ['adminReply'],
      });
    }
    if (data.status === TicketStatus.RESOLVED && (!data.adminReply || data.adminReply.length < 3)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Resolution reply (min 3 characters) is required when resolving a ticket',
        path: ['adminReply'],
      });
    }
  });

export const adminAuditLogQuerySchema = paginationSchema.extend({
  search: z.string().trim().min(1).max(100).optional(),
  entityType: z.string().trim().min(1).max(60).optional(),
  action: z.string().trim().min(1).max(80).optional(),
  actorId: resourceIdSchema.optional(),
});

const editableSettings = z
  .object({
    platformCommissionPercent: z.number().finite().int().min(0).max(60).optional(),
    gstPercent: z.number().finite().int().min(0).max(28).optional(),
    minRechargeInr: z.number().finite().int().min(50).max(5000).optional(),
    freeTrialEnabled: z.boolean().optional(),
    maintenanceBanner: z.string().trim().max(300).optional(),
    maintenanceMode: z.boolean().optional(),
  })
  .strict();

export const updatePlatformSettingsSchema = editableSettings.refine(
  hasAtLeastOneDefinedField, 'Provide at least one platform setting to update',
);

export const patchPlatformSettingsSchema = editableSettings
  .extend({ expectedUpdatedAt: z.string().datetime() })
  .refine(({ expectedUpdatedAt: _, ...changes }) => updatePlatformSettingsSchema.safeParse(changes).success,
    'Provide at least one platform setting to update');

export const exportReportQuerySchema = z
  .object({
    from: isoDateSchema.optional(),
    to: isoDateSchema.optional(),
    type: z.enum(['bookings', 'payments', 'refunds']).default('bookings'),
  })
  .superRefine((data, ctx) => {
    if (data.from && data.to) {
      const fromMs = Date.parse(`${data.from}T00:00:00.000Z`);
      const toMs = Date.parse(`${data.to}T00:00:00.000Z`);
      if (fromMs > toMs) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Report end date must be on or after start date',
          path: ['to'],
        });
        return;
      }
      const spanDays = (toMs - fromMs) / 86_400_000;
      if (spanDays > 365) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Report date range cannot exceed 365 days',
          path: ['to'],
        });
      }
    }
  });

export const adminPayoutsQuerySchema = paginationSchema.extend({
  status: z.nativeEnum(PayoutStatus).optional(),
});

export const transferReferenceSchema = z.string().trim().min(3).max(120)
  .regex(/^[a-zA-Z0-9][a-zA-Z0-9_/-]*$/).transform(value => value.toUpperCase());

export const updatePayoutStatusSchema = z.discriminatedUnion('status', [
  z.object({
    status: z.literal(PayoutStatus.SETTLED),
    gatewayReference: transferReferenceSchema,
    transferVerified: z.literal(true),
  }).strict(),
  z.object({
    status: z.literal(PayoutStatus.REJECTED),
    failureReason: z.string().trim().min(3).max(300),
  }).strict(),
]);

export const adminPoojaOrdersQuerySchema = paginationSchema.extend({
  status: z.enum(['CONFIRMED', 'STREAM_SCHEDULED', 'COMPLETED', 'CANCELLED']).optional(),
  search: z.string().trim().min(1).max(100).optional(),
});

export const updatePoojaOrderSchema = z
  .object({
    status: z.enum(['CONFIRMED', 'STREAM_SCHEDULED', 'COMPLETED', 'CANCELLED']).optional(),
    livestreamUrl: httpsUrlSchema.optional(),
    prasadTrackingId: z.string().trim().min(3, 'Tracking ID must be at least 3 characters').max(100).optional(),
  })
  .strict()
  .refine(hasAtLeastOneDefinedField, 'Provide at least one Pooja order field to update');

// ---------- Inferred TypeScript Input Types ----------

export type PaginationInput = z.infer<typeof paginationSchema>;
export type RequestOtpInput = z.infer<typeof requestOtpSchema>;
export type VerifyOtpInput = z.infer<typeof verifyOtpSchema>;
export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
export type BirthDetailsInput = z.infer<typeof birthDetailsSchema>;
export type NotificationFilterInput = z.infer<typeof notificationFilterSchema>;
export type AutoRechargeConfigInput = z.infer<typeof autoRechargeConfigSchema>;
export type CreateSupportTicketInput = z.infer<typeof createSupportTicketSchema>;
export type SupportTicketQueryInput = z.infer<typeof supportTicketQuerySchema>;
export type SupportTicketFilterInput = z.infer<typeof supportTicketFilterSchema>;
export type CreateDossierOrderInput = z.infer<typeof createDossierOrderSchema>;
export type CreateBookingInput = z.infer<typeof createBookingSchema>;
export type BookingFilterInput = z.infer<typeof bookingFilterSchema>;
export type AstrologerSlotQueryInput = z.infer<typeof astrologerSlotQuerySchema>;
export type RescheduleBookingInput = z.infer<typeof rescheduleBookingSchema>;
export type CancelBookingInput = z.infer<typeof cancelBookingSchema>;
export type PostMessageInput = z.infer<typeof postMessageSchema>;
export type PauseConsultationInput = z.infer<typeof pauseConsultationSchema>;
export type ResumeConsultationInput = z.infer<typeof resumeConsultationSchema>;
export type EndConsultationInput = z.infer<typeof endConsultationSchema>;
export type PromoCodeInput = z.infer<typeof applyPromoCodeSchema>;
export type InitiateRechargeInput = z.infer<typeof initiateRechargeSchema>;
export type VerifyPaymentInput = z.infer<typeof verifyPaymentSchema>;
export type WalletTransactionsQueryInput = z.infer<typeof walletTransactionsQuerySchema>;
export type KundliMatchingInput = z.infer<typeof kundliMatchingSchema>;
export type LoveCalculatorInput = z.infer<typeof loveCalculatorSchema>;
export type PoojaOrderInput = z.infer<typeof poojaOrderSchema>;
export type TarotOrderInput = z.infer<typeof tarotOrderSchema>;
export type CreateReviewInput = z.infer<typeof createReviewSchema>;
export type PublicReviewsQueryInput = z.infer<typeof publicReviewsQuerySchema>;
export type UpdateAstrologerProfileInput = z.infer<typeof updateAstrologerProfileSchema>;
export type UpdateAstrologerStatusInput = z.infer<typeof updateAstrologerStatusSchema>;
export type UpdateAvailabilityInput = z.infer<typeof updateAvailabilitySchema>;
export type AstrologerQueueQueryInput = z.infer<typeof astrologerQueueQuerySchema>;
export type AstrologerUpdateBookingStatusInput = z.infer<typeof astrologerUpdateBookingStatusSchema>;
export type PrescribeRemediesInput = z.infer<typeof prescribeRemediesSchema>;
export type CreatePayoutRequestInput = z.infer<typeof createPayoutRequestSchema>;
export type AstrologerPayoutQueryInput = z.infer<typeof astrologerPayoutQuerySchema>;
export type ProcessRefundInput = z.infer<typeof processRefundSchema>;
export type UpsertServiceInput = z.infer<typeof upsertServiceSchema>;
export type AdminCustomersQueryInput = z.infer<typeof adminCustomersQuerySchema>;
export type UpdateCustomerStatusInput = z.infer<typeof updateCustomerStatusSchema>;
export type AdminUpdateAstrologerInput = z.infer<typeof adminUpdateAstrologerSchema>;
export type AdminServicesQueryInput = z.infer<typeof adminServicesQuerySchema>;
export type AdminBookingsQueryInput = z.infer<typeof adminBookingsQuerySchema>;
export type AdminBookingStatusInput = z.infer<typeof adminBookingStatusSchema>;
export type AdminConsultationsQueryInput = z.infer<typeof adminConsultationsQuerySchema>;
export type ForceEndConsultationInput = z.infer<typeof forceEndConsultationSchema>;
export type ModerateConsultationInput = z.infer<typeof moderateConsultationSchema>;
export type AdminWalletAdjustInput = z.infer<typeof adminWalletAdjustSchema>;
export type AdminWalletAdjustmentsQueryInput = z.infer<typeof adminWalletAdjustmentsQuerySchema>;
export type AdminPaymentsQueryInput = z.infer<typeof adminPaymentsQuerySchema>;
export type AdminRefundsQueryInput = z.infer<typeof adminRefundsQuerySchema>;
export type AdminReviewsQueryInput = z.infer<typeof adminReviewsQuerySchema>;
export type ModerateReviewInput = z.infer<typeof moderateReviewSchema>;
export type CreateBroadcastInput = z.infer<typeof createBroadcastSchema>;
export type AdminTicketFilterInput = z.infer<typeof adminTicketFilterSchema>;
export type UpdateSupportTicketInput = z.infer<typeof updateSupportTicketSchema>;
export type AdminAuditLogQueryInput = z.infer<typeof adminAuditLogQuerySchema>;
export type UpdatePlatformSettingsInput = z.infer<typeof updatePlatformSettingsSchema>;
export type ExportReportQueryInput = z.infer<typeof exportReportQuerySchema>;
export type AdminPayoutsQueryInput = z.infer<typeof adminPayoutsQuerySchema>;
export type UpdatePayoutStatusInput = z.infer<typeof updatePayoutStatusSchema>;
export type AdminPoojaOrdersQueryInput = z.infer<typeof adminPoojaOrdersQuerySchema>;
export type UpdatePoojaOrderInput = z.infer<typeof updatePoojaOrderSchema>;
