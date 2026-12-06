import { z } from 'zod';
import { ConsultationFormat, ServiceCategory } from '@astrodev/types';

export const phoneSchema = z
  .string()
  .trim()
  .regex(/^\+?[1-9]\d{9,14}$/, 'Enter a valid 10-15 digit mobile number');

export const requestOtpSchema = z.object({
  identifier: z.string().trim().min(5, 'Enter a valid mobile number or email'),
  channel: z.enum(['SMS', 'EMAIL']).default('SMS'),
});

export const verifyOtpSchema = z.object({
  identifier: z.string().trim().min(5),
  code: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit verification code'),
  fullName: z.string().trim().min(2).max(100).optional(),
});

export const registerSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name is required').max(100),
  email: z.string().trim().email('Valid email is required'),
  phone: phoneSchema.optional(),
  password: z.string().min(8, 'Password must be at least 8 characters').max(128),
});

export const loginSchema = z.object({
  identifier: z.string().trim().min(3, 'Email or mobile is required'),
  password: z.string().min(8, 'Password is required'),
});

export const birthDetailsSchema = z.object({
  label: z.string().trim().min(1).max(60).default('Self'),
  fullName: z.string().trim().min(2, 'Name is required').max(100),
  gender: z.enum(['MALE', 'FEMALE', 'OTHER']).default('MALE'),
  birthDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD date format'),
  birthTime: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/, 'Use HH:MM time format'),
  birthPlace: z.string().trim().min(2, 'Birth city is required').max(160),
  latitude: z.number().min(-90).max(90).default(25.3176),
  longitude: z.number().min(-180).max(180).default(82.9739),
  timezoneOffsetMinutes: z.number().min(-720).max(840).default(330),
});

export const createBookingSchema = z.object({
  serviceId: z.string().min(1, 'Please select a service'),
  astrologerId: z.string().min(1).optional(),
  format: z.nativeEnum(ConsultationFormat),
  topic: z.string().trim().min(2, 'Consultation topic is required').max(100),
  slotStartIso: z.string().datetime().optional(),
  isInstant: z.boolean().default(false),
  birthProfileId: z.string().optional(),
  birthDetails: birthDetailsSchema.optional(),
  notes: z.string().trim().max(1000).optional(),
  idempotencyKey: z.string().trim().min(8).max(120).optional(),
});

export const rescheduleBookingSchema = z.object({
  newSlotStartIso: z.string().datetime(),
  reason: z.string().trim().max(300).optional(),
});

export const cancelBookingSchema = z.object({
  reason: z.string().trim().min(3, 'Please provide a brief cancellation reason').max(300),
});

export const initiateRechargeSchema = z.object({
  amountInr: z.number().int().min(50, 'Minimum recharge is ₹50').max(100000),
  promoCode: z.string().trim().max(32).optional(),
  paymentMethod: z.enum(['UPI', 'CARD', 'NETBANKING', 'WALLET']).default('UPI'),
  idempotencyKey: z.string().trim().min(8).max(120),
});

export const verifyPaymentSchema = z.object({
  paymentId: z.string().min(1),
  gatewayOrderId: z.string().min(1),
  gatewayPaymentId: z.string().min(1),
  gatewaySignature: z.string().min(1),
});

export const kundliMatchingSchema = z.object({
  boy: birthDetailsSchema,
  girl: birthDetailsSchema,
});

export const loveCalculatorSchema = z.object({
  personOneName: z.string().trim().min(2).max(80),
  personOneBirthDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  personTwoName: z.string().trim().min(2).max(80),
  personTwoBirthDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

export const poojaOrderSchema = z.object({
  serviceId: z.string().min(1),
  sankalpName: z.string().trim().min(2).max(120),
  gotra: z.string().trim().max(80).optional(),
  preferredDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  specialIntention: z.string().trim().max(600).optional(),
});

export const tarotOrderSchema = z.object({
  spreadType: z.enum(['THREE_CARD', 'CELTIC_CROSS', 'LOVE_INSIGHT', 'CAREER_CLARITY']),
  question: z.string().trim().min(5, 'Enter your question for the tarot spread').max(500),
});

export const createReviewSchema = z.object({
  bookingId: z.string().optional(),
  rating: z.number().int().min(1).max(5),
  topic: z.string().trim().min(2).max(60),
  comment: z.string().trim().min(10, 'Please write at least 10 characters').max(1000),
});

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

export const processRefundSchema = z.object({
  paymentId: z.string().trim().min(1, 'Payment ID is required'),
  amountPaise: z.number().int().positive('Refund amount must be a positive integer in paise'),
  reason: z.string().trim().min(3, 'Refund reason is required').max(300),
  idempotencyKey: z.string().trim().min(8).max(120).optional(),
});

export const upsertServiceSchema = z.object({
  slug: z.string().trim().min(2).max(100),
  name: z.string().trim().min(2).max(150),
  category: z.nativeEnum(ServiceCategory),
  description: z.string().trim().min(5).max(1000),
  durationMinutes: z.number().int().min(5).max(480),
  pricePaise: z.number().int().nonnegative(),
  ratePerMinPaise: z.number().int().nonnegative().optional(),
});

export const updateProfileSchema = z.object({
  fullName: z.string().trim().min(2).max(100).optional(),
  preferredLanguage: z.enum(['en', 'hi']).optional(),
});

export const postMessageSchema = z.object({
  content: z.string().trim().min(1, 'Message content is required').max(2000),
  messageType: z.enum(['TEXT', 'SYSTEM', 'REMEDY']).default('TEXT'),
});

export type RequestOtpInput = z.infer<typeof requestOtpSchema>;
export type VerifyOtpInput = z.infer<typeof verifyOtpSchema>;
export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type BirthDetailsInput = z.infer<typeof birthDetailsSchema>;
export type CreateBookingInput = z.infer<typeof createBookingSchema>;
export type InitiateRechargeInput = z.infer<typeof initiateRechargeSchema>;
export type VerifyPaymentInput = z.infer<typeof verifyPaymentSchema>;
export type KundliMatchingInput = z.infer<typeof kundliMatchingSchema>;
export type LoveCalculatorInput = z.infer<typeof loveCalculatorSchema>;
export type PoojaOrderInput = z.infer<typeof poojaOrderSchema>;
export type TarotOrderInput = z.infer<typeof tarotOrderSchema>;
export type CreateReviewInput = z.infer<typeof createReviewSchema>;
export type ProcessRefundInput = z.infer<typeof processRefundSchema>;
export type UpsertServiceInput = z.infer<typeof upsertServiceSchema>;
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
export type PostMessageInput = z.infer<typeof postMessageSchema>;
