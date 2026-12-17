import { describe, expect, expectTypeOf, it } from 'vitest';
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
  type AdminAstrologerUpdateRequest,
  type AdminAuditLogFilter,
  type AdminBookingStatusUpdateRequest,
  type AdminCustomerStatusUpdateRequest,
  type AdminForceEndConsultationRequest,
  type AdminModerateConsultationRequest,
  type AdminModerateReviewRequest,
  type AdminRefundRequest,
  type AdminReportFilter,
  type AdminUpdatePayoutStatusRequest,
  type AdminUpdatePoojaOrderRequest,
  type AdminUpdateSupportTicketRequest,
  type AdminWalletAdjustRequest,
  type AstrologerAvailabilityUpdateRequest,
  type AstrologerBookingStatusUpdateRequest,
  type AstrologerPayoutRequest,
  type AstrologerProfileUpdateRequest,
  type AstrologerStatusUpdateRequest,
  type AutoRechargeConfigUpdateRequest,
  type ConsultationEndRequest,
  type ConsultationPauseRequest,
  type CreateBroadcastRequest,
  type CreateDossierOrderRequest,
  type CreateSupportTicketRequest,
  type PrescribeRemediesRequest,
  type UpdatePlatformSettingsRequest,
} from '@astrodev/types';
import {
  adminAuditLogQuerySchema,
  adminBookingsQuerySchema,
  adminBookingStatusSchema,
  adminConsultationsQuerySchema,
  adminCustomersQuerySchema,
  adminPaymentsQuerySchema,
  adminPayoutsQuerySchema,
  adminPoojaOrdersQuerySchema,
  adminRefundsQuerySchema,
  adminReviewsQuerySchema,
  adminServicesQuerySchema,
  adminTicketFilterSchema,
  adminUpdateAstrologerSchema,
  adminWalletAdjustmentsQuerySchema,
  adminWalletAdjustSchema,
  applyPromoCodeSchema,
  astrologerPayoutQuerySchema,
  astrologerQueueQuerySchema,
  astrologerSlotQuerySchema,
  astrologerUpdateBookingStatusSchema,
  autoRechargeConfigSchema,
  birthDetailsSchema,
  bookingFilterSchema,
  cancelBookingSchema,
  createBookingSchema,
  createBroadcastSchema,
  createDossierOrderSchema,
  createPayoutRequestSchema,
  createReviewSchema,
  createSupportTicketSchema,
  endConsultationSchema,
  exportReportQuerySchema,
  forceEndConsultationSchema,
  initiateRechargeSchema,
  kundliCalculationResultSchema,
  kundliMatchingSchema,
  loginSchema,
  loveCalculatorSchema,
  moderateConsultationSchema,
  moderateReviewSchema,
  notificationFilterSchema,
  paginationSchema,
  pauseConsultationSchema,
  phoneSchema,
  poojaOrderSchema,
  postMessageSchema,
  prescribeRemediesSchema,
  processRefundSchema,
  promoCodeInputSchema,
  publicReviewsQuerySchema,
  registerSchema,
  requestOtpSchema,
  rescheduleBookingSchema,
  resumeConsultationSchema,
  supportTicketFilterSchema,
  supportTicketQuerySchema,
  tarotOrderSchema,
  updateAstrologerProfileSchema,
  updateAstrologerStatusSchema,
  updateAvailabilitySchema,
  updateCustomerStatusSchema,
  updatePayoutStatusSchema,
  updatePlatformSettingsSchema,
  updatePoojaOrderSchema,
  updateProfileSchema,
  updateSupportTicketSchema,
  upsertServiceSchema,
  verifyOtpSchema,
  verifyPaymentSchema,
  walletTransactionsQuerySchema,
  type AdminAuditLogQueryInput,
  type AdminBookingStatusInput,
  type AdminUpdateAstrologerInput,
  type AdminWalletAdjustInput,
  type AstrologerUpdateBookingStatusInput,
  type AutoRechargeConfigInput,
  type CreateBroadcastInput,
  type CreateDossierOrderInput,
  type CreatePayoutRequestInput,
  type CreateSupportTicketInput,
  type EndConsultationInput,
  type ExportReportQueryInput,
  type ForceEndConsultationInput,
  type ModerateConsultationInput,
  type ModerateReviewInput,
  type PauseConsultationInput,
  type PrescribeRemediesInput,
  type ProcessRefundInput,
  type UpdateAstrologerProfileInput,
  type UpdateAstrologerStatusInput,
  type UpdateAvailabilityInput,
  type UpdateCustomerStatusInput,
  type UpdatePayoutStatusInput,
  type UpdatePlatformSettingsInput,
  type UpdatePoojaOrderInput,
  type UpdateSupportTicketInput,
} from './index';

const validBirthDetails = {
  label: 'Self',
  fullName: 'Rahul Sharma',
  gender: 'MALE' as const,
  birthDate: '1994-08-14',
  birthTime: '16:25',
  birthPlace: 'Varanasi, Uttar Pradesh, India',
  latitude: 25.3176,
  longitude: 82.9739,
  timezoneOffsetMinutes: 330,
};

const validIdempotencyKey = 'idem_key_20261214_abc123';

describe('@astrodev/validations shared Zod schemas', () => {
  describe('1. Auth & Customer Identity schemas', () => {
    it.each([
      { identifier: '+919876543210', channel: 'SMS' },
      { identifier: 'seeker@astrodev.in', channel: 'EMAIL' },
      { identifier: '+919876543210' },
    ])('requestOtpSchema accepts valid payload %o', (payload) => {
      const parsed = requestOtpSchema.safeParse(payload);
      expect(parsed.success).toBe(true);
    });

    it.each([
      { identifier: 'abc', channel: 'SMS' },
      { identifier: '   ', channel: 'SMS' },
      { identifier: '+919876543210', channel: 'WHATSAPP' },
      { identifier: 'a'.repeat(161), channel: 'EMAIL' },
      { identifier: '+919876543210', channel: 'SMS', extraField: true },
    ])('requestOtpSchema rejects invalid payload %o', (payload) => {
      expect(requestOtpSchema.safeParse(payload).success).toBe(false);
    });

    it('verifyOtpSchema validates 6-digit codes and rejects malformed inputs', () => {
      expect(verifyOtpSchema.safeParse({ identifier: '+919876543210', code: '123456' }).success).toBe(true);
      expect(
        verifyOtpSchema.safeParse({ identifier: '+919876543210', code: '123456', fullName: 'Aarav' }).success,
      ).toBe(true);
      expect(verifyOtpSchema.safeParse({ identifier: '+919876543210', code: '12345' }).success).toBe(false);
      expect(verifyOtpSchema.safeParse({ identifier: '+919876543210', code: 'abcdef' }).success).toBe(false);
      expect(
        verifyOtpSchema.safeParse({ identifier: '+919876543210', code: '123456', role: 'ADMIN' }).success,
      ).toBe(false);
    });

    it('registerSchema, loginSchema, updateProfileSchema, and phoneSchema enforce constraints and strict mode', () => {
      expect(phoneSchema.safeParse('+919876543210').success).toBe(true);
      expect(phoneSchema.safeParse('9876543210').success).toBe(true);
      expect(phoneSchema.safeParse('12345').success).toBe(false);
      expect(phoneSchema.safeParse('+91 98765 43210').success).toBe(false);

      expect(
        registerSchema.safeParse({
          fullName: 'Meera Krishnan',
          email: 'meera@example.in',
          phone: '+919845122310',
          password: 'StrongPassword#2026',
        }).success,
      ).toBe(true);
      expect(
        registerSchema.safeParse({
          fullName: 'Meera Krishnan',
          email: 'not-an-email',
          password: 'StrongPassword#2026',
        }).success,
      ).toBe(false);
      expect(
        registerSchema.safeParse({
          fullName: 'Meera Krishnan',
          email: 'meera@example.in',
          password: 'short',
        }).success,
      ).toBe(false);
      expect(
        registerSchema.safeParse({
          fullName: 'Meera Krishnan',
          email: 'meera@example.in',
          password: 'StrongPassword#2026',
          role: 'ADMIN',
        }).success,
      ).toBe(false);

      expect(loginSchema.safeParse({ identifier: 'meera@example.in', password: 'password123' }).success).toBe(true);
      expect(loginSchema.safeParse({ identifier: 'ab', password: 'password123' }).success).toBe(false);
      expect(loginSchema.safeParse({ identifier: 'meera@example.in', password: '123', isAdmin: true }).success).toBe(
        false,
      );

      expect(updateProfileSchema.safeParse({ fullName: 'Aarav', preferredLanguage: 'hi' }).success).toBe(true);
      expect(updateProfileSchema.safeParse({ preferredLanguage: 'fr' }).success).toBe(false);
      expect(updateProfileSchema.safeParse({ fullName: 'Aarav', walletBalancePaise: 99999 }).success).toBe(false);
    });
  });

  describe('2. Date, time, and birth details edge cases', () => {
    it('accepts valid calendar dates including leap years and optional seconds', () => {
      expect(birthDetailsSchema.safeParse(validBirthDetails).success).toBe(true);
      expect(
        birthDetailsSchema.safeParse({
          ...validBirthDetails,
          birthDate: '2024-02-29',
          birthTime: '00:00:59',
        }).success,
      ).toBe(true);
      expect(
        birthDetailsSchema.safeParse({
          fullName: 'Rahul Sharma',
          birthDate: '1994-08-14',
          birthTime: '23:59',
          birthPlace: 'Varanasi',
        }).success,
      ).toBe(true);
    });

    it.each([
      { ...validBirthDetails, birthDate: '2026-02-29' }, // non-leap year Feb 29
      { ...validBirthDetails, birthDate: '2026-02-30' },
      { ...validBirthDetails, birthDate: '2026-04-31' },
      { ...validBirthDetails, birthDate: '2026-13-01' },
      { ...validBirthDetails, birthDate: '0000-01-01' },
      { ...validBirthDetails, birthTime: '24:00' },
      { ...validBirthDetails, birthTime: '12:60' },
      { ...validBirthDetails, birthTime: '12:30:60' },
      { ...validBirthDetails, latitude: -91 },
      { ...validBirthDetails, latitude: 91 },
      { ...validBirthDetails, longitude: 181 },
      { ...validBirthDetails, timezoneOffsetMinutes: 900 },
      { ...validBirthDetails, fullName: '   ' },
      { ...validBirthDetails, userId: 'spoofed_user' },
    ])('rejects invalid birthDetails payload %o', (payload) => {
      expect(birthDetailsSchema.safeParse(payload).success).toBe(false);
    });
  });

  describe('3. Pagination and customer query/mutation schemas', () => {
    it('paginationSchema parses numeric strings and integers within 1..10000 and 1..100', () => {
      expect(paginationSchema.parse({})).toEqual({ page: 1, limit: 20 });
      expect(paginationSchema.parse({ page: '3', limit: '50' })).toEqual({ page: 3, limit: 50 });
      expect(paginationSchema.parse({ page: 1, limit: 100 })).toEqual({ page: 1, limit: 100 });
    });

    it.each([
      { page: 0 },
      { page: -1 },
      { page: 1.5 },
      { page: 'abc' },
      { page: '' },
      { page: true },
      { page: 10_001 },
      { limit: 0 },
      { limit: -5 },
      { limit: 101 },
      { limit: '10px' },
      { limit: null },
    ])('paginationSchema rejects invalid query %o', (query) => {
      expect(paginationSchema.safeParse(query).success).toBe(false);
    });

    it('notificationFilterSchema validates unreadOnly boolean strings and BroadcastChannel enum', () => {
      expect(
        notificationFilterSchema.parse({ page: '2', limit: '10', unreadOnly: 'true', channel: BroadcastChannel.IN_APP }),
      ).toEqual({ page: 2, limit: 10, unreadOnly: true, channel: BroadcastChannel.IN_APP });
      expect(notificationFilterSchema.safeParse({ unreadOnly: 'yes' }).success).toBe(false);
      expect(notificationFilterSchema.safeParse({ channel: 'SMS' }).success).toBe(false);
    });

    it('autoRechargeConfigSchema validates INR boundaries and rejects floats/unknown fields', () => {
      expect(
        autoRechargeConfigSchema.safeParse({
          enabled: true,
          thresholdInr: 50,
          topupInr: 50,
          paymentMethod: 'UPI',
        }).success,
      ).toBe(true);
      expect(
        autoRechargeConfigSchema.safeParse({
          enabled: false,
          thresholdInr: 10_000,
          topupInr: 100_000,
          paymentMethod: 'CARD',
        }).success,
      ).toBe(true);

      expect(
        autoRechargeConfigSchema.safeParse({
          enabled: true,
          thresholdInr: 49,
          topupInr: 499,
          paymentMethod: 'UPI',
        }).success,
      ).toBe(false);
      expect(
        autoRechargeConfigSchema.safeParse({
          enabled: true,
          thresholdInr: 100,
          topupInr: 49,
          paymentMethod: 'UPI',
        }).success,
      ).toBe(false);
      expect(
        autoRechargeConfigSchema.safeParse({
          enabled: true,
          thresholdInr: 100.5,
          topupInr: 499,
          paymentMethod: 'UPI',
        }).success,
      ).toBe(false);
      expect(
        autoRechargeConfigSchema.safeParse({
          enabled: true,
          thresholdInr: 100,
          topupInr: 100_001,
          paymentMethod: 'CRYPTO',
        }).success,
      ).toBe(false);
      expect(
        autoRechargeConfigSchema.safeParse({
          enabled: true,
          thresholdInr: 100,
          topupInr: 499,
          paymentMethod: 'UPI',
          userId: 'usr_evil',
        }).success,
      ).toBe(false);
    });

    it('createSupportTicketSchema and supportTicketFilterSchema validate ticket creation and queries', () => {
      expect(
        createSupportTicketSchema.safeParse({
          fullName: 'Rahul Verma',
          mobile: '+919876543210',
          category: 'Wallet & Refunds',
          bookingRef: 'AST-2026-8839',
          message: 'Need clarification on promo bonus hold.',
        }).success,
      ).toBe(true);
      expect(
        createSupportTicketSchema.safeParse({
          fullName: 'Rahul Verma',
          mobile: '+919876543210',
          category: 'General',
          message: 'My consultation audio cut out abruptly.',
        }).success,
      ).toBe(true);

      expect(
        createSupportTicketSchema.safeParse({
          fullName: 'R',
          mobile: '123',
          category: '',
          bookingRef: '../etc/passwd',
          message: 'short',
        }).success,
      ).toBe(false);
      expect(
        createSupportTicketSchema.safeParse({
          fullName: 'Rahul Verma',
          mobile: '+919876543210',
          category: 'General',
          message: 'Valid length message here',
          status: 'RESOLVED',
        }).success,
      ).toBe(false);

      expect(supportTicketFilterSchema.parse({ status: TicketStatus.OPEN })).toEqual({
        page: 1,
        limit: 20,
        status: TicketStatus.OPEN,
      });
      expect(supportTicketQuerySchema.safeParse({ status: 'CLOSED' }).success).toBe(false);
    });

    it('createDossierOrderSchema requires idempotencyKey and birthProfileId OR birthDetails', () => {
      expect(
        createDossierOrderSchema.safeParse({
          serviceId: 'janam-kundli-dossier',
          birthProfileId: 'bp_12345',
          idempotencyKey: validIdempotencyKey,
        }).success,
      ).toBe(true);
      expect(
        createDossierOrderSchema.safeParse({
          serviceId: 'janam-kundli-dossier',
          birthDetails: validBirthDetails,
          idempotencyKey: validIdempotencyKey,
        }).success,
      ).toBe(true);

      // Missing both birthProfileId and birthDetails
      expect(
        createDossierOrderSchema.safeParse({
          serviceId: 'janam-kundli-dossier',
          idempotencyKey: validIdempotencyKey,
        }).success,
      ).toBe(false);
      // Missing / short idempotencyKey
      expect(
        createDossierOrderSchema.safeParse({
          serviceId: 'janam-kundli-dossier',
          birthProfileId: 'bp_12345',
          idempotencyKey: 'short',
        }).success,
      ).toBe(false);
      // Spoofed amountPaise or userId rejected
      expect(
        createDossierOrderSchema.safeParse({
          serviceId: 'janam-kundli-dossier',
          birthProfileId: 'bp_12345',
          idempotencyKey: validIdempotencyKey,
          amountPaise: 0,
        }).success,
      ).toBe(false);
    });
  });

  describe('4. Booking and Consultation lifecycle schemas', () => {
    it('createBookingSchema supports backward-compatible instant/scheduled bookings and rejects invalid IDs/dates', () => {
      expect(
        createBookingSchema.safeParse({
          serviceId: 'chat-consultation',
          format: ConsultationFormat.CHAT,
          topic: 'Career Growth',
          isInstant: true,
        }).success,
      ).toBe(true);

      expect(
        createBookingSchema.safeParse({
          serviceId: 'video-consultation',
          format: ConsultationFormat.VIDEO,
          topic: 'Marriage Timing',
          isInstant: false,
          slotStartIso: '2026-12-20T10:30:00+05:30',
          birthProfileId: 'bp_test_1',
          idempotencyKey: validIdempotencyKey,
        }).success,
      ).toBe(true);

      // Scheduled booking missing slotStartIso
      expect(
        createBookingSchema.safeParse({
          serviceId: 'chat-consultation',
          format: ConsultationFormat.CHAT,
          topic: 'Career Growth',
          isInstant: false,
        }).success,
      ).toBe(false);

      // Invalid calendar date inside ISO timestamp
      expect(
        createBookingSchema.safeParse({
          serviceId: 'chat-consultation',
          format: ConsultationFormat.CHAT,
          topic: 'Career Growth',
          isInstant: false,
          slotStartIso: '2026-02-30T10:30:00Z',
        }).success,
      ).toBe(false);

      // Malformed identifiers & extra fields
      expect(
        createBookingSchema.safeParse({
          serviceId: '../admin',
          format: ConsultationFormat.CHAT,
          topic: 'Career',
          isInstant: true,
        }).success,
      ).toBe(false);
      expect(
        createBookingSchema.safeParse({
          serviceId: 'chat-consultation',
          format: ConsultationFormat.CHAT,
          topic: 'Career',
          isInstant: true,
          isFreeTrial: true,
        }).success,
      ).toBe(false);
    });

    it('validates bookingFilterSchema, astrologerSlotQuerySchema, reschedule, cancel, pause, resume, end, postMessage, prescribeRemedies', () => {
      expect(bookingFilterSchema.parse({ status: BookingStatus.CONFIRMED, search: 'AST-2026' })).toEqual({
        page: 1,
        limit: 20,
        status: BookingStatus.CONFIRMED,
        search: 'AST-2026',
      });
      expect(bookingFilterSchema.safeParse({ status: 'LIVE' }).success).toBe(false);

      expect(astrologerSlotQuerySchema.safeParse({ date: '2026-12-25' }).success).toBe(true);
      expect(astrologerSlotQuerySchema.safeParse({ date: '2026-02-30' }).success).toBe(false);

      expect(
        rescheduleBookingSchema.safeParse({ newSlotStartIso: '2026-12-25T11:00:00.000Z', reason: 'Travel conflict' })
          .success,
      ).toBe(true);
      expect(rescheduleBookingSchema.safeParse({ newSlotStartIso: '2026-02-30T11:00:00.000Z' }).success).toBe(false);

      expect(cancelBookingSchema.safeParse({ reason: 'Need to reschedule' }).success).toBe(true);
      expect(cancelBookingSchema.safeParse({ reason: 'no' }).success).toBe(false);

      expect(pauseConsultationSchema.safeParse({ reason: 'Network drop' }).success).toBe(true);
      expect(pauseConsultationSchema.safeParse({ extra: 1 }).success).toBe(false);
      expect(resumeConsultationSchema.safeParse({}).success).toBe(true);
      expect(resumeConsultationSchema.safeParse({ force: true }).success).toBe(false);
      expect(endConsultationSchema.safeParse({}).success).toBe(true);
      expect(endConsultationSchema.safeParse({ summaryNote: 'Recommended Surya Arghya' }).success).toBe(true);
      expect(endConsultationSchema.safeParse({ summaryNote: 'x'.repeat(2001) }).success).toBe(false);

      expect(postMessageSchema.safeParse({ content: 'Namaste Acharya' }).success).toBe(true);
      expect(postMessageSchema.safeParse({ content: '   ' }).success).toBe(false);

      expect(
        prescribeRemediesSchema.safeParse({
          remedies: ['Chant Gayatri Mantra 108 times daily'],
          summaryNote: 'Jupiter transit favorable',
        }).success,
      ).toBe(true);
      expect(prescribeRemediesSchema.safeParse({ remedies: [] }).success).toBe(false);
      expect(prescribeRemediesSchema.safeParse({ remedies: ['ok'] }).success).toBe(false);
      expect(prescribeRemediesSchema.safeParse({ remedies: Array(21).fill('Valid remedy item') }).success).toBe(false);
    });
  });

  describe('5. Payments, Promos, Monetary boundaries, Pooja & Refunds', () => {
    it('enforces idempotency key rules across Pooja, Recharge, Wallet Adjust, and Refunds', () => {
      // Valid Pooja order with idempotencyKey
      expect(
        poojaOrderSchema.safeParse({
          serviceId: 'maha-mrityunjaya-jaap',
          sankalpName: 'Rahul Verma',
          gotra: 'Kashyap',
          preferredDate: '2026-12-25',
          specialIntention: 'Family peace',
          deliveryAddress: 'B-12 Assi Ghat Road, Varanasi',
          idempotencyKey: validIdempotencyKey,
        }).success,
      ).toBe(true);

      // Missing Pooja idempotencyKey rejected
      expect(
        poojaOrderSchema.safeParse({
          serviceId: 'maha-mrityunjaya-jaap',
          sankalpName: 'Rahul Verma',
          preferredDate: '2026-12-25',
        }).success,
      ).toBe(false);

      // Invalid idempotencyKeys rejected
      for (const badKey of ['short', '        ', 'has space 123', '<script>alert(1)</script>', 'k'.repeat(121)]) {
        expect(
          poojaOrderSchema.safeParse({
            serviceId: 'maha-mrityunjaya-jaap',
            sankalpName: 'Rahul Verma',
            preferredDate: '2026-12-25',
            idempotencyKey: badKey,
          }).success,
        ).toBe(false);

        expect(
          processRefundSchema.safeParse({
            paymentId: 'pay_1',
            amountPaise: 10000,
            reason: 'Audio drop',
            idempotencyKey: badKey,
          }).success,
        ).toBe(false);
      }

      // Backward-compatible processRefundSchema without idempotencyKey/refundTarget
      expect(
        processRefundSchema.safeParse({
          paymentId: 'pay_1',
          amountPaise: 30000,
          reason: 'Partial goodwill refund',
        }).success,
      ).toBe(true);

      // Full processRefundSchema with RefundTarget and idempotencyKey
      expect(
        processRefundSchema.safeParse({
          paymentId: 'pay_1',
          amountPaise: 30000,
          reason: 'Gateway refund requested',
          refundTarget: RefundTarget.SOURCE_GATEWAY,
          idempotencyKey: validIdempotencyKey,
        }).success,
      ).toBe(true);
      expect(
        processRefundSchema.safeParse({
          paymentId: 'pay_1',
          amountPaise: 30000,
          reason: 'Invalid target',
          refundTarget: 'BANK_CASH',
        }).success,
      ).toBe(false);
    });

    it('enforces monetary integer boundaries and promoCode rules', () => {
      expect(promoCodeInputSchema.parse(' vedic150 ')).toBe('VEDIC150');
      expect(promoCodeInputSchema.safeParse('ab').success).toBe(false);
      expect(promoCodeInputSchema.safeParse('BAD CODE').success).toBe(false);
      expect(promoCodeInputSchema.safeParse('A'.repeat(33)).success).toBe(false);
      expect(applyPromoCodeSchema.safeParse({ code: 'WELCOME100', amountInr: 499 }).success).toBe(true);

      expect(
        initiateRechargeSchema.safeParse({
          amountInr: 50,
          promoCode: 'vedic150',
          paymentMethod: 'UPI',
          idempotencyKey: validIdempotencyKey,
        }).success,
      ).toBe(true);
      expect(
        initiateRechargeSchema.safeParse({
          amountInr: 49,
          idempotencyKey: validIdempotencyKey,
        }).success,
      ).toBe(false);
      expect(
        initiateRechargeSchema.safeParse({
          amountInr: 199.99,
          idempotencyKey: validIdempotencyKey,
        }).success,
      ).toBe(false);
      expect(
        initiateRechargeSchema.safeParse({
          amountInr: 100_001,
          idempotencyKey: validIdempotencyKey,
        }).success,
      ).toBe(false);

      expect(
        processRefundSchema.safeParse({
          paymentId: 'pay_1',
          amountPaise: 0,
          reason: 'Zero invalid',
        }).success,
      ).toBe(false);
      expect(
        processRefundSchema.safeParse({
          paymentId: 'pay_1',
          amountPaise: -100,
          reason: 'Negative invalid',
        }).success,
      ).toBe(false);
      expect(
        processRefundSchema.safeParse({
          paymentId: 'pay_1',
          amountPaise: 100.5,
          reason: 'Float paise invalid',
        }).success,
      ).toBe(false);

      expect(
        verifyPaymentSchema.safeParse({
          paymentId: 'pay_1',
          gatewayOrderId: 'order_123',
          gatewayPaymentId: 'pay_gw_1',
          gatewaySignature: 'deadbeef1234',
        }).success,
      ).toBe(true);
      expect(
        verifyPaymentSchema.safeParse({
          paymentId: 'pay_1',
          gatewayOrderId: 'order_123',
          gatewayPaymentId: 'pay_gw_1',
          gatewaySignature: 'short',
        }).success,
      ).toBe(false);

      expect(
        walletTransactionsQuerySchema.parse({
          page: '1',
          limit: '15',
          filter: 'CREDIT',
          type: WalletTransactionType.RECHARGE_CREDIT,
        }),
      ).toEqual({
        page: 1,
        limit: 15,
        filter: 'CREDIT',
        type: WalletTransactionType.RECHARGE_CREDIT,
      });
    });

    it('validates reviews, tarot, kundli matching, love calculator, and kundli calculation schema', () => {
      expect(
        createReviewSchema.safeParse({
          rating: 5,
          topic: 'Career Guidance',
          comment: 'Very clear and compassionate guidance from Acharya ji.',
        }).success,
      ).toBe(false);
      expect(
        createReviewSchema.safeParse({
          bookingId: 'bk_1234',
          rating: 4,
          topic: 'Marriage',
          comment: 'Helpful Ashtakoot explanation for both families.',
        }).success,
      ).toBe(true);
      expect(
        createReviewSchema.safeParse({
          bookingId: '',
          rating: 6,
          topic: 'Career',
          comment: 'Too short',
        }).success,
      ).toBe(false);

      expect(publicReviewsQuerySchema.parse({})).toEqual({ page: 1, limit: 12 });
      expect(
        publicReviewsQuerySchema.parse({
          rating: '5',
          format: ConsultationFormat.VIDEO,
          sort: 'highest',
        }),
      ).toEqual({
        page: 1,
        limit: 12,
        rating: 5,
        format: ConsultationFormat.VIDEO,
        sort: 'highest',
      });

      expect(
        tarotOrderSchema.safeParse({
          spreadType: 'CELTIC_CROSS',
          question: 'What should I prioritize in my career next quarter?',
        }).success,
      ).toBe(true);
      expect(kundliMatchingSchema.safeParse({ boy: validBirthDetails, girl: validBirthDetails }).success).toBe(true);
      expect(
        loveCalculatorSchema.safeParse({
          personOneName: 'Aarav',
          personOneBirthDate: '1995-05-12',
          personTwoName: 'Ananya',
          personTwoBirthDate: '2026-02-30',
        }).success,
      ).toBe(false);

      expect(
        kundliCalculationResultSchema.safeParse({
          calculatedAt: '2026-12-14T10:00:00.000Z',
          ayanamsaName: 'Lahiri (Chitrapaksha)',
          ayanamsaDegrees: 24.2,
          ascendant: { longitude: 120, sign: 'Leo', signIndex: 4, degreeInSign: 0, nakshatra: 'Magha', pada: 1 },
          moonSign: 'Taurus',
          sunSign: 'Cancer',
          nakshatra: 'Rohini',
          nakshatraPada: 2,
          planets: [],
          dashas: [],
          doshas: {
            manglik: { present: false, severity: 'NONE', reason: 'Mars well placed' },
            kaalSarp: { present: false, type: null, reason: 'None' },
            sadeSati: { active: false, phase: null },
          },
          methodologyNote: 'Lahiri',
        }).success,
      ).toBe(true);
    });
  });

  describe('6. Astrologer Panel schemas', () => {
    it('validates updateAstrologerProfileSchema and updateAstrologerStatusSchema', () => {
      expect(
        updateAstrologerProfileSchema.safeParse({
          displayName: 'Acharya Dev Sharma',
          bio: '18+ years guiding seekers in Parashari Jyotish and Kundli Matching.',
          experienceYears: 18,
          languages: ['English', 'Hindi'],
          specializations: ['Vedic Jyotish'],
          chatRatePaisePerMin: 2100,
          audioRatePaisePerMin: 3100,
          videoRatePaisePerMin: 4100,
        }).success,
      ).toBe(true);

      expect(updateAstrologerProfileSchema.safeParse({}).success).toBe(false);
      expect(updateAstrologerProfileSchema.safeParse({ chatRatePaisePerMin: 99 }).success).toBe(false);
      expect(updateAstrologerProfileSchema.safeParse({ chatRatePaisePerMin: 2100.5 }).success).toBe(false);
      expect(updateAstrologerProfileSchema.safeParse({ verifiedStatus: 'VERIFIED' }).success).toBe(false);

      expect(updateAstrologerStatusSchema.safeParse({ isOnline: true }).success).toBe(true);
      expect(updateAstrologerStatusSchema.safeParse({ isOnline: 'true' }).success).toBe(false);
    });

    it('validates updateAvailabilitySchema time ranges, slotMinutes, and paused days', () => {
      expect(
        updateAvailabilitySchema.safeParse({
          dayOfWeek: 1,
          startTimeIst: '09:00',
          endTimeIst: '21:00',
          slotMinutes: 30,
          isActive: true,
        }).success,
      ).toBe(true);

      // Paused day allowed even when window < slotMinutes as long as start < end
      expect(
        updateAvailabilitySchema.safeParse({
          dayOfWeek: 0,
          startTimeIst: '09:00',
          endTimeIst: '09:10',
          slotMinutes: 30,
          isActive: false,
        }).success,
      ).toBe(true);

      // Rejects invalid dayOfWeek, inverted/equal times, slotMinutes < 15, active window < slotMinutes
      expect(
        updateAvailabilitySchema.safeParse({
          dayOfWeek: 7,
          startTimeIst: '09:00',
          endTimeIst: '21:00',
        }).success,
      ).toBe(false);
      expect(
        updateAvailabilitySchema.safeParse({
          dayOfWeek: 1,
          startTimeIst: '21:00',
          endTimeIst: '09:00',
        }).success,
      ).toBe(false);
      expect(
        updateAvailabilitySchema.safeParse({
          dayOfWeek: 1,
          startTimeIst: '09:00',
          endTimeIst: '09:00',
        }).success,
      ).toBe(false);
      expect(
        updateAvailabilitySchema.safeParse({
          dayOfWeek: 1,
          startTimeIst: '09:00',
          endTimeIst: '21:00',
          slotMinutes: 0,
        }).success,
      ).toBe(false);
      expect(
        updateAvailabilitySchema.safeParse({
          dayOfWeek: 1,
          startTimeIst: '09:00',
          endTimeIst: '09:20',
          slotMinutes: 30,
          isActive: true,
        }).success,
      ).toBe(false);
      expect(
        updateAvailabilitySchema.safeParse({
          dayOfWeek: 1,
          startTimeIst: '25:00',
          endTimeIst: '26:00',
        }).success,
      ).toBe(false);
    });

    it('validates astrologer queue, booking completion/status, and payout requests', () => {
      expect(
        astrologerQueueQuerySchema.parse({ statusGroup: 'UPCOMING_LIVE', format: ConsultationFormat.VIDEO }),
      ).toEqual({
        page: 1,
        limit: 20,
        statusGroup: 'UPCOMING_LIVE',
        format: ConsultationFormat.VIDEO,
      });

      expect(
        astrologerUpdateBookingStatusSchema.safeParse({ status: BookingStatus.COMPLETED }).success,
      ).toBe(true);
      expect(
        astrologerUpdateBookingStatusSchema.safeParse({
          status: BookingStatus.NO_SHOW,
          reason: 'Customer did not join within 10 minutes',
        }).success,
      ).toBe(true);
      expect(
        astrologerUpdateBookingStatusSchema.safeParse({ status: BookingStatus.CANCELLED }).success,
      ).toBe(false);

      expect(
        createPayoutRequestSchema.safeParse({
          amountPaise: 50_000,
          bankLabel: 'HDFC Bank •••• 4821',
          idempotencyKey: validIdempotencyKey,
        }).success,
      ).toBe(true);
      expect(
        createPayoutRequestSchema.safeParse({
          amountPaise: 49_999,
          bankLabel: 'HDFC Bank •••• 4821',
        }).success,
      ).toBe(false);
      expect(
        createPayoutRequestSchema.safeParse({
          amountPaise: 50_000.5,
          bankLabel: 'HDFC Bank •••• 4821',
        }).success,
      ).toBe(false);

      expect(astrologerPayoutQuerySchema.parse({ status: PayoutStatus.PROCESSING })).toEqual({
        page: 1,
        limit: 20,
        status: PayoutStatus.PROCESSING,
      });
    });
  });

  describe('7. Admin Portal schemas', () => {
    it('validates customer status, astrologer governance, services, bookings, and consultation moderation', () => {
      expect(
        updateCustomerStatusSchema.safeParse({ isActive: false, reason: 'Policy violation review' }).success,
      ).toBe(true);
      expect(updateCustomerStatusSchema.safeParse({ isActive: 'false' }).success).toBe(false);

      expect(
        adminUpdateAstrologerSchema.safeParse({
          isOnline: true,
          verifiedStatus: AstrologerVerificationStatus.VERIFIED,
        }).success,
      ).toBe(true);
      expect(adminUpdateAstrologerSchema.safeParse({ verifiedStatus: 'PENDING' }).success).toBe(false);
      expect(adminUpdateAstrologerSchema.safeParse({}).success).toBe(false);

      expect(
        adminCustomersQuerySchema.parse({ role: UserRole.CUSTOMER, isActive: 'true', search: 'aarav' }),
      ).toEqual({ page: 1, limit: 20, role: UserRole.CUSTOMER, isActive: true, search: 'aarav' });

      expect(
        adminServicesQuerySchema.parse({ category: ServiceCategory.POOJA, isActive: 'false' }),
      ).toEqual({ page: 1, limit: 20, category: ServiceCategory.POOJA, isActive: false });

      expect(
        upsertServiceSchema.safeParse({
          slug: 'kashi-rudrabhishek',
          name: 'Kashi Rudrabhishek',
          category: ServiceCategory.POOJA,
          description: 'Traditional Rudri Abhishek in Varanasi.',
          durationMinutes: 60,
          pricePaise: 310000,
        }).success,
      ).toBe(true);
      expect(
        upsertServiceSchema.safeParse({
          slug: 'Invalid Slug',
          name: 'Bad',
          category: ServiceCategory.POOJA,
          description: 'Invalid slug',
          durationMinutes: 60,
          pricePaise: -1,
        }).success,
      ).toBe(false);

      expect(
        adminBookingStatusSchema.safeParse({
          status: BookingStatus.CANCELLED,
          reason: 'Admin override due to astrologer emergency',
        }).success,
      ).toBe(true);
      expect(
        adminBookingStatusSchema.safeParse({
          status: BookingStatus.PENDING_PAYMENT,
          reason: 'Invalid state',
        }).success,
      ).toBe(false);

      expect(
        adminBookingsQuerySchema.parse({ status: BookingStatus.IN_PROGRESS, format: ConsultationFormat.AUDIO }),
      ).toEqual({ page: 1, limit: 20, status: BookingStatus.IN_PROGRESS, format: ConsultationFormat.AUDIO });

      expect(
        adminConsultationsQuerySchema.parse({ status: ConsultationStatus.ACTIVE, flaggedOnly: 'true' }),
      ).toEqual({ page: 1, limit: 20, status: ConsultationStatus.ACTIVE, flaggedOnly: true });

      expect(forceEndConsultationSchema.safeParse({ reason: 'Stuck media session cleanup' }).success).toBe(true);
      expect(forceEndConsultationSchema.safeParse({ reason: 'ok' }).success).toBe(false);

      expect(
        moderateConsultationSchema.safeParse({ moderatorNote: 'Potential off-platform solicitation', isFlagged: true })
          .success,
      ).toBe(true);
      expect(moderateConsultationSchema.safeParse({ moderatorNote: '', isFlagged: false }).success).toBe(true);
      expect(moderateConsultationSchema.safeParse({ moderatorNote: 'no', isFlagged: true }).success).toBe(false);
    });

    it('validates wallet adjust, reviews moderation, broadcasts, tickets, settings, reports, payouts, and pooja orders', () => {
      expect(
        adminWalletAdjustSchema.safeParse({
          direction: 'CREDIT',
          amountPaise: 25_000,
          reason: 'Ticket #TKT-4019 audio disruption goodwill credit',
          idempotencyKey: validIdempotencyKey,
        }).success,
      ).toBe(true);
      expect(
        adminWalletAdjustSchema.safeParse({
          direction: 'DEBIT',
          amountPaise: 10_000_001,
          reason: 'Over max boundary',
          idempotencyKey: validIdempotencyKey,
        }).success,
      ).toBe(false);
      expect(adminWalletAdjustmentsQuerySchema.parse({ userId: 'cust_123' })).toEqual({
        page: 1,
        limit: 20,
        userId: 'cust_123',
      });
      expect(adminPaymentsQuerySchema.parse({ status: PaymentStatus.CAPTURED })).toEqual({
        page: 1,
        limit: 20,
        status: PaymentStatus.CAPTURED,
      });
      expect(
        adminRefundsQuerySchema.parse({
          paymentId: 'pay_9001',
          status: 'PENDING',
          refundTarget: RefundTarget.SOURCE_GATEWAY,
        }),
      ).toEqual({
        page: 1,
        limit: 20,
        paymentId: 'pay_9001',
        status: 'PENDING',
        refundTarget: RefundTarget.SOURCE_GATEWAY,
      });

      expect(adminReviewsQuerySchema.parse({ rating: '5', moderationStatus: ReviewModerationStatus.VISIBLE })).toEqual({
        page: 1,
        limit: 20,
        rating: 5,
        moderationStatus: ReviewModerationStatus.VISIBLE,
      });
      expect(
        moderateReviewSchema.safeParse({
          moderationStatus: ReviewModerationStatus.HIDDEN,
          reason: 'Spam promotional content',
        }).success,
      ).toBe(true);
      expect(moderateReviewSchema.safeParse({ moderationStatus: 'DELETED' }).success).toBe(false);

      expect(
        createBroadcastSchema.safeParse({
          title: 'Ekadashi Sankalp Window Open',
          audience: BroadcastAudience.SEEKERS,
          channel: BroadcastChannel.IN_APP,
          body: 'Book your Kashi Vishwanath Rudrabhishek before 5 PM IST.',
        }).success,
      ).toBe(true);
      expect(
        createBroadcastSchema.safeParse({
          title: 'Hi',
          audience: 'VIP',
          channel: BroadcastChannel.IN_APP,
          body: 'Bad',
        }).success,
      ).toBe(false);

      expect(
        adminTicketFilterSchema.parse({ status: TicketStatus.IN_PROGRESS, category: 'Wallet' }),
      ).toEqual({ page: 1, limit: 20, status: TicketStatus.IN_PROGRESS, category: 'Wallet' });

      expect(
        updateSupportTicketSchema.safeParse({
          status: TicketStatus.RESOLVED,
          adminReply: 'Refund processed back to wallet.',
        }).success,
      ).toBe(true);
      expect(
        updateSupportTicketSchema.safeParse({
          status: TicketStatus.IN_PROGRESS,
        }).success,
      ).toBe(true);
      expect(
        updateSupportTicketSchema.safeParse({
          status: TicketStatus.RESOLVED,
        }).success,
      ).toBe(false);

      expect(
        adminAuditLogQuerySchema.parse({ entityType: 'PAYMENT', action: 'REFUND_ISSUED', actorId: 'adm_1' }),
      ).toEqual({
        page: 1,
        limit: 20,
        entityType: 'PAYMENT',
        action: 'REFUND_ISSUED',
        actorId: 'adm_1',
      });

      expect(
        updatePlatformSettingsSchema.safeParse({
          platformCommissionPercent: 20,
          gstPercent: 18,
          minRechargeInr: 199,
          freeTrialEnabled: true,
          maintenanceBanner: '',
          maintenanceMode: false,
        }).success,
      ).toBe(true);
      expect(updatePlatformSettingsSchema.safeParse({}).success).toBe(false);
      expect(updatePlatformSettingsSchema.safeParse({ platformCommissionPercent: 61 }).success).toBe(false);
      expect(updatePlatformSettingsSchema.safeParse({ gstPercent: 29 }).success).toBe(false);
      expect(updatePlatformSettingsSchema.safeParse({ minRechargeInr: 49 }).success).toBe(false);

      expect(exportReportQuerySchema.parse({ from: '2026-01-01', to: '2026-12-31', type: 'payments' })).toEqual({
        from: '2026-01-01',
        to: '2026-12-31',
        type: 'payments',
      });
      // Inverted dates or > 365-day span rejected
      expect(exportReportQuerySchema.safeParse({ from: '2026-12-10', to: '2026-12-01' }).success).toBe(false);
      expect(exportReportQuerySchema.safeParse({ from: '2025-01-01', to: '2026-01-02' }).success).toBe(false);
      expect(exportReportQuerySchema.safeParse({ from: '2026-02-30' }).success).toBe(false);

      expect(adminPayoutsQuerySchema.parse({ status: PayoutStatus.SETTLED })).toEqual({
        page: 1,
        limit: 20,
        status: PayoutStatus.SETTLED,
      });
      expect(
        updatePayoutStatusSchema.safeParse({
          status: PayoutStatus.SETTLED,
          gatewayReference: 'UTR1234567890',
          transferVerified: true,
        }).success,
      ).toBe(true);
      expect(
        updatePayoutStatusSchema.safeParse({
          status: PayoutStatus.REJECTED,
          failureReason: 'IFSC mismatch on beneficiary account',
        }).success,
      ).toBe(true);
      expect(updatePayoutStatusSchema.safeParse({ status: PayoutStatus.SETTLED }).success).toBe(false);
      expect(updatePayoutStatusSchema.safeParse({ status: PayoutStatus.REJECTED }).success).toBe(false);

      expect(adminPoojaOrdersQuerySchema.parse({ status: 'STREAM_SCHEDULED', search: 'Sankalp' })).toEqual({
        page: 1,
        limit: 20,
        status: 'STREAM_SCHEDULED',
        search: 'Sankalp',
      });
      expect(
        updatePoojaOrderSchema.safeParse({
          status: 'STREAM_SCHEDULED',
          livestreamUrl: 'https://stream.astrodev.in/live/kashi-101',
          prasadTrackingId: 'BLUEDART-987654',
        }).success,
      ).toBe(true);
      expect(updatePoojaOrderSchema.safeParse({}).success).toBe(false);
      expect(
        updatePoojaOrderSchema.safeParse({ livestreamUrl: 'http://insecure.example.com/stream' }).success,
      ).toBe(false);
      expect(
        updatePoojaOrderSchema.safeParse({ livestreamUrl: 'javascript:alert(1)' }).success,
      ).toBe(false);
    });
  });

  describe('8. Compile-time TypeScript contract inference checks', () => {
    it('aligns inferred Zod types with shared @astrodev/types DTO interfaces', () => {
      expectTypeOf<AutoRechargeConfigInput>().toMatchTypeOf<AutoRechargeConfigUpdateRequest>();
      expectTypeOf<CreateSupportTicketInput>().toMatchTypeOf<CreateSupportTicketRequest>();
      expectTypeOf<CreateDossierOrderInput>().toMatchTypeOf<CreateDossierOrderRequest>();
      expectTypeOf<UpdateAstrologerProfileInput>().toMatchTypeOf<AstrologerProfileUpdateRequest>();
      expectTypeOf<UpdateAstrologerStatusInput>().toMatchTypeOf<AstrologerStatusUpdateRequest>();
      expectTypeOf<UpdateAvailabilityInput>().toMatchTypeOf<AstrologerAvailabilityUpdateRequest>();
      expectTypeOf<AstrologerUpdateBookingStatusInput>().toMatchTypeOf<AstrologerBookingStatusUpdateRequest>();
      expectTypeOf<CreatePayoutRequestInput>().toMatchTypeOf<AstrologerPayoutRequest>();
      expectTypeOf<PrescribeRemediesInput>().toMatchTypeOf<PrescribeRemediesRequest>();
      expectTypeOf<PauseConsultationInput>().toMatchTypeOf<ConsultationPauseRequest>();
      expectTypeOf<EndConsultationInput>().toMatchTypeOf<ConsultationEndRequest>();
      expectTypeOf<UpdateCustomerStatusInput>().toMatchTypeOf<AdminCustomerStatusUpdateRequest>();
      expectTypeOf<AdminUpdateAstrologerInput>().toMatchTypeOf<AdminAstrologerUpdateRequest>();
      expectTypeOf<AdminBookingStatusInput>().toMatchTypeOf<AdminBookingStatusUpdateRequest>();
      expectTypeOf<ForceEndConsultationInput>().toMatchTypeOf<AdminForceEndConsultationRequest>();
      expectTypeOf<ModerateConsultationInput>().toMatchTypeOf<AdminModerateConsultationRequest>();
      expectTypeOf<AdminWalletAdjustInput>().toMatchTypeOf<AdminWalletAdjustRequest>();
      expectTypeOf<ProcessRefundInput>().toMatchTypeOf<AdminRefundRequest>();
      expectTypeOf<ModerateReviewInput>().toMatchTypeOf<AdminModerateReviewRequest>();
      expectTypeOf<CreateBroadcastInput>().toMatchTypeOf<CreateBroadcastRequest>();
      expectTypeOf<UpdateSupportTicketInput>().toMatchTypeOf<AdminUpdateSupportTicketRequest>();
      expectTypeOf<AdminAuditLogQueryInput>().toMatchTypeOf<AdminAuditLogFilter>();
      expectTypeOf<UpdatePlatformSettingsInput>().toMatchTypeOf<UpdatePlatformSettingsRequest>();
      expectTypeOf<ExportReportQueryInput>().toMatchTypeOf<AdminReportFilter>();
      expectTypeOf<UpdatePayoutStatusInput>().toMatchTypeOf<AdminUpdatePayoutStatusRequest>();
      expectTypeOf<UpdatePoojaOrderInput>().toMatchTypeOf<AdminUpdatePoojaOrderRequest>();
    });
  });

  describe('9. Table-driven security, strictness, malformed body, and boundary checks', () => {
    it.each([
      ['requestOtpSchema', requestOtpSchema, { identifier: '+919876543210', channel: 'SMS' }],
      ['verifyOtpSchema', verifyOtpSchema, { identifier: '+919876543210', code: '123456' }],
      [
        'registerSchema',
        registerSchema,
        { fullName: 'Aarav', email: 'aarav@example.in', password: 'Password#2026' },
      ],
      ['loginSchema', loginSchema, { identifier: 'aarav@example.in', password: 'Password#2026' }],
      ['updateProfileSchema', updateProfileSchema, { fullName: 'Aarav' }],
      ['birthDetailsSchema', birthDetailsSchema, validBirthDetails],
      [
        'autoRechargeConfigSchema',
        autoRechargeConfigSchema,
        { enabled: true, thresholdInr: 100, topupInr: 499, paymentMethod: 'UPI' },
      ],
      [
        'createSupportTicketSchema',
        createSupportTicketSchema,
        {
          fullName: 'Rahul Verma',
          mobile: '+919876543210',
          category: 'Wallet',
          message: 'Need help with wallet transaction',
        },
      ],
      [
        'createDossierOrderSchema',
        createDossierOrderSchema,
        {
          serviceId: 'janam-kundli-dossier',
          birthProfileId: 'bp_1234',
          idempotencyKey: validIdempotencyKey,
        },
      ],
      [
        'createBookingSchema',
        createBookingSchema,
        {
          serviceId: 'chat-consultation',
          format: ConsultationFormat.CHAT,
          topic: 'Career',
          isInstant: true,
        },
      ],
      [
        'rescheduleBookingSchema',
        rescheduleBookingSchema,
        { newSlotStartIso: '2026-12-20T10:00:00.000Z' },
      ],
      ['cancelBookingSchema', cancelBookingSchema, { reason: 'Schedule changed' }],
      ['postMessageSchema', postMessageSchema, { content: 'Namaste' }],
      ['pauseConsultationSchema', pauseConsultationSchema, { reason: 'Network reconnect' }],
      ['resumeConsultationSchema', resumeConsultationSchema, {}],
      ['endConsultationSchema', endConsultationSchema, { summaryNote: 'Session concluded' }],
      ['applyPromoCodeSchema', applyPromoCodeSchema, { code: 'VEDIC150' }],
      [
        'initiateRechargeSchema',
        initiateRechargeSchema,
        { amountInr: 499, idempotencyKey: validIdempotencyKey },
      ],
      [
        'verifyPaymentSchema',
        verifyPaymentSchema,
        {
          paymentId: 'pay_1',
          gatewayOrderId: 'order_123',
          gatewayPaymentId: 'pay_gw_1',
          gatewaySignature: 'sig_12345678',
        },
      ],
      [
        'poojaOrderSchema',
        poojaOrderSchema,
        {
          serviceId: 'kashi-rudrabhishek',
          sankalpName: 'Rahul Verma',
          preferredDate: '2026-12-25',
          idempotencyKey: validIdempotencyKey,
        },
      ],
      [
        'tarotOrderSchema',
        tarotOrderSchema,
        { spreadType: 'THREE_CARD', question: 'What awaits my career this quarter?' },
      ],
      [
        'createReviewSchema',
        createReviewSchema,
        { bookingId: 'bk_1234', rating: 5, topic: 'Career', comment: 'Helpful and accurate Vedic guidance.' },
      ],
      ['updateAstrologerProfileSchema', updateAstrologerProfileSchema, { experienceYears: 18 }],
      ['updateAstrologerStatusSchema', updateAstrologerStatusSchema, { isOnline: true }],
      [
        'updateAvailabilitySchema',
        updateAvailabilitySchema,
        { dayOfWeek: 1, startTimeIst: '09:00', endTimeIst: '17:00' },
      ],
      [
        'astrologerUpdateBookingStatusSchema',
        astrologerUpdateBookingStatusSchema,
        { status: BookingStatus.COMPLETED },
      ],
      ['prescribeRemediesSchema', prescribeRemediesSchema, { remedies: ['Offer Surya Arghya'] }],
      [
        'createPayoutRequestSchema',
        createPayoutRequestSchema,
        { amountPaise: 50_000, bankLabel: 'HDFC •••• 1234', idempotencyKey: validIdempotencyKey },
      ],
      [
        'processRefundSchema',
        processRefundSchema,
        { paymentId: 'pay_1', amountPaise: 10_000, reason: 'Partial refund' },
      ],
      [
        'upsertServiceSchema',
        upsertServiceSchema,
        {
          slug: 'chat-consultation',
          name: 'Chat Consultation',
          category: ServiceCategory.CONSULTATION,
          description: 'Live 1-on-1 chat consultation',
          durationMinutes: 15,
          pricePaise: 31_500,
        },
      ],
      ['updateCustomerStatusSchema', updateCustomerStatusSchema, { isActive: false }],
      ['adminUpdateAstrologerSchema', adminUpdateAstrologerSchema, { isOnline: false }],
      [
        'adminBookingStatusSchema',
        adminBookingStatusSchema,
        { status: BookingStatus.CANCELLED, reason: 'Admin override' },
      ],
      ['forceEndConsultationSchema', forceEndConsultationSchema, { reason: 'Session stuck' }],
      [
        'moderateConsultationSchema',
        moderateConsultationSchema,
        { moderatorNote: 'Flagged for review', isFlagged: true },
      ],
      [
        'adminWalletAdjustSchema',
        adminWalletAdjustSchema,
        {
          direction: 'CREDIT',
          amountPaise: 10_000,
          reason: 'Goodwill credit',
          idempotencyKey: validIdempotencyKey,
        },
      ],
      [
        'moderateReviewSchema',
        moderateReviewSchema,
        { moderationStatus: ReviewModerationStatus.VISIBLE },
      ],
      [
        'createBroadcastSchema',
        createBroadcastSchema,
        {
          title: 'Ekadashi Alert',
          audience: BroadcastAudience.ALL,
          channel: BroadcastChannel.IN_APP,
          body: 'Special Sankalp slots are open today.',
        },
      ],
      [
        'updateSupportTicketSchema',
        updateSupportTicketSchema,
        { status: TicketStatus.RESOLVED, adminReply: 'Issue resolved.' },
      ],
      ['updatePlatformSettingsSchema', updatePlatformSettingsSchema, { minRechargeInr: 199 }],
      [
        'updatePayoutStatusSchema',
        updatePayoutStatusSchema,
        { status: PayoutStatus.SETTLED, gatewayReference: 'UTR123456', transferVerified: true },
      ],
      ['updatePoojaOrderSchema', updatePoojaOrderSchema, { prasadTrackingId: 'TRK-998877' }],
    ] as const)('%s rejects unexpected fields and malformed non-object bodies', (_name, schema, validPayload) => {
      expect(schema.safeParse(validPayload).success).toBe(true);
      expect(schema.safeParse({ ...validPayload, unexpectedField: 'tamper' }).success).toBe(false);
      expect(schema.safeParse(null).success).toBe(false);
      expect(schema.safeParse([]).success).toBe(false);
      expect(schema.safeParse('malformed-string').success).toBe(false);
      expect(schema.safeParse(42).success).toBe(false);
    });

    it('rejects NaN, Infinity, oversized strings, and missing required fields', () => {
      expect(
        initiateRechargeSchema.safeParse({
          amountInr: Number.NaN,
          idempotencyKey: validIdempotencyKey,
        }).success,
      ).toBe(false);
      expect(
        initiateRechargeSchema.safeParse({
          amountInr: Number.POSITIVE_INFINITY,
          idempotencyKey: validIdempotencyKey,
        }).success,
      ).toBe(false);
      expect(
        createPayoutRequestSchema.safeParse({
          amountPaise: Number.POSITIVE_INFINITY,
          bankLabel: 'HDFC Bank',
        }).success,
      ).toBe(false);
      expect(
        createSupportTicketSchema.safeParse({
          fullName: 'Rahul',
          mobile: '+919876543210',
          category: 'Wallet',
          message: 'a'.repeat(2001),
        }).success,
      ).toBe(false);

      // Missing required fields across critical schemas
      expect(createBookingSchema.safeParse({}).success).toBe(false);
      expect(initiateRechargeSchema.safeParse({}).success).toBe(false);
      expect(verifyPaymentSchema.safeParse({}).success).toBe(false);
      expect(poojaOrderSchema.safeParse({}).success).toBe(false);
      expect(createDossierOrderSchema.safeParse({}).success).toBe(false);
      expect(createPayoutRequestSchema.safeParse({}).success).toBe(false);
      expect(adminWalletAdjustSchema.safeParse({}).success).toBe(false);
      expect(createBroadcastSchema.safeParse({}).success).toBe(false);
      expect(updateSupportTicketSchema.safeParse({}).success).toBe(false);
      expect(updatePayoutStatusSchema.safeParse({}).success).toBe(false);
    });
  });
});
