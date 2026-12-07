# AstroDev — Complete Backend API Inventory

> **Phase 2 Backend Audit** | Audited Date: 2026-12-07 | Base URL: `/api/v1` | WebSocket Namespace: `/consultations`  
> Every endpoint below was inspected directly across `apps/api/src/modules/`, `apps/api/src/websocket/`, `apps/api/src/integrations/`, `apps/web/src/`, and `apps/admin/src/`.

---

## 1. Executive Summary & Classification Counts

### Classification Definitions
- **Fully implemented**: End-to-end controller, service logic, validation, authorization, database persistence, error handling, and frontend integration are complete and production-aligned (aside from optional P2 enhancements).
- **Partially implemented**: Controller and route exist, but have significant gaps in validation, security/IDOR checks, concurrency safety, business rules, caching, pagination/filtering, or DB persistence.
- **Mock implementation**: Endpoint returns fabricated/static data without real persistence or calculation. *(0 backend REST controllers are pure mocks; frontend holds `localStorage` mock adapters for missing endpoints.)*
- **Implemented but not connected to frontend**: Backend endpoint works, but no page or service in `apps/web` or `apps/admin` invokes it.
- **Requires external provider integration**: Endpoint's primary function depends on an unconfigured or incomplete third-party provider transport (Razorpay/Stripe/MSG91/Resend/LiveKit/Agora/S3) or client SDK integration.
- **Missing**: Required by frontend workflows, `localStorage` adapters, or documented platform specifications, but no NestJS route exists.

### Inventory Counts

| Category | Count | Notes |
|---|---:|---|
| **Total Existing REST Endpoints** | **56** | Across 11 NestJS modules under `/api/v1` |
| **Fully Implemented** | **14** | Production-aligned logic + connected to frontend |
| **Partially Implemented** | **36** | Have security, validation, logic, caching, or contract gaps |
| **Mock Implementation (Backend)** | **0** | Pure mocks live in frontend `localStorage` adapters instead |
| **Implemented but Not Connected to Frontend** | **2** | `POST /auth/refresh`, `GET /bookings/:id` |
| **Requires External Provider Integration (Primary)** | **4** | `POST /auth/otp/request`, `POST /payments/recharge/initiate`, `POST /payments/recharge/verify`, `POST /consultations/:id/media-token` *(plus 3 secondary dependencies: webhooks, refunds, PDF storage)* |
| **Total Missing REST Endpoints** | **42** | Required by `apps/web`, `apps/admin`, and operational workflows |
| **WebSocket Gateway Events (`/consultations`)** | **4 existing / 2 missing** | Existing: `session:join`, `session:message`, `session:typing`, `session:reconnect`; Missing: `session:tick`, `session:end` |

---

## 2. Existing REST Endpoints Inventory (56 Endpoints)

### 2.1 Health (`apps/api/src/modules/health/health.module.ts`)

| Method & Path | Controller / Service | Request DTO / Schema | Response Structure | Required Role | DB / Cache Dependencies | Frontend Consumer | Status | Test Coverage | Production Readiness & Gaps |
|---|---|---|---|---|---|---|---|---|---|
| `GET /api/v1/health` | `HealthController.check` (no separate service) | None | `{ status: 'ok' \| 'degraded', service: 'astrodev-api', uptimeSeconds, dependencies: { database, redis } }` | `@Public()` | `PrismaService.checkHealth()` (`SELECT 1`), `RedisService.checkHealth()` (`PING`) | `apps/admin/src/app/settings/page.tsx` | **Fully implemented** | `api.spec.ts` (mocked DB/Redis) | Ready. Note: returns HTTP 200 even when `status === 'degraded'` (acceptable for UI probe; load balancers expecting 503 should use status body or add readiness code if needed). |

---

### 2.2 Authentication (`apps/api/src/modules/auth/auth.controller.ts`, `auth.service.ts`)

| Method & Path | Controller / Service | Request DTO / Schema | Response Structure | Required Role | DB / Cache Dependencies | Frontend Consumer | Status | Test Coverage | Production Readiness & Gaps |
|---|---|---|---|---|---|---|---|---|---|
| `POST /api/v1/auth/otp/request` | `AuthController.requestOtp` / `AuthService.requestOtp` | `requestOtpSchema`: `{ identifier, channel?: 'SMS' \| 'EMAIL' }` | `{ sent: true, identifier, expiresInSeconds: 300, devOtpPreview? }` | `@Public()` | `User`, `OtpVerification` (tx invalidates prior unconsumed OTPs) | `apps/web/src/app/login/page.tsx` | **Requires external provider integration** | `booking-wallet.spec.ts` (unit-level mock DB, console adapter) | Dev-only `ConsoleSmsOtpAdapter` / `ConsoleEmailAdapter`; MSG91 transport lacks `DLT_TEMPLATE_ID`; Resend only for email; lacks per-identifier / per-IP `@Throttle` protection against OTP bombing. |
| `POST /api/v1/auth/otp/verify` | `AuthController.verifyOtp` / `AuthService.verifyOtp` | `verifyOtpSchema`: `{ identifier, code, fullName? }` | `{ accessToken, refreshToken, user: AuthUserSummary }` + HTTP-only cookies | `@Public()` | `OtpVerification`, `User`, `Role`, `Wallet`, `UserSession` | `apps/web/src/app/login/page.tsx` | **Partially implemented** | `booking-wallet.spec.ts` (attempts, lockout, replay) | Attempt lockout & single-use atomic consumption work, but `JwtAuthGuard` does not check `UserSession.revokedAt` or `User.isActive` (tokens survive suspension/logout up to 15m TTL); `fullName` not sanitized; no frontend refresh handling. |
| `POST /api/v1/auth/register` | `AuthController.register` / `AuthService.register` | `registerSchema`: `{ fullName, email, phone?, password }` | `{ accessToken, refreshToken, user: AuthUserSummary }` + HTTP-only cookies | `@Public()` | `User`, `Role`, `Wallet`, `UserSession` | `apps/web/src/app/login/page.tsx` | **Fully implemented** | None (missing controller/integration test) | Atomic role + wallet creation + bcrypt hash works. Minor gap: no email verification trigger after password signup. |
| `POST /api/v1/auth/login` | `AuthController.login` / `AuthService.login` | `loginSchema`: `{ identifier, password }` | `{ accessToken, refreshToken, user: AuthUserSummary }` + HTTP-only cookies | `@Public()` | `User` (`isActive: true, deletedAt: null`), `Role`, `Wallet`, `UserSession` | `apps/web/src/app/login/page.tsx`, `apps/admin/src/components/AdminProviders.tsx` | **Fully implemented** | None (missing controller/integration test) | Functional. Gaps: no per-account brute-force lockout/throttling; `apps/admin` omits `credentials: 'include'` so HTTP-only cookies are ignored in admin portal. |
| `POST /api/v1/auth/refresh` | `AuthController.refresh` / `AuthService.refresh` | Body `refreshToken?` or cookie `astrodev_refresh_token` | `{ accessToken, refreshToken, user: AuthUserSummary }` + rotated cookies | `@Public()` | `UserSession` (atomic conditional revoke + create), `User` | **None** | **Implemented but not connected to frontend** | None | Atomic rotation works, but neither `apps/web` nor `apps/admin` calls `/auth/refresh` on 401; missing token-reuse family revocation if an already-revoked refresh token is replayed. |
| `POST /api/v1/auth/logout` | `AuthController.logout` / `AuthService.logout` | Body `refreshToken?` or cookie `astrodev_refresh_token` | `{ loggedOut: true }` (clears cookies) | Authenticated (`JwtAuthGuard`) | `UserSession` (`revokedAt = now`) | `SiteHeader.tsx`, `dashboard/page.tsx`, `AdminProviders.tsx` | **Partially implemented** | None | Not `@Public()`, so expired access tokens get `401` and fail to revoke refresh session/cookies; `apps/admin` omits `credentials: 'include'` & body token so admin sessions stay active in DB; JWT access token remains valid until expiry. |
| `GET /api/v1/auth/me` | `AuthController.me` / `AuthService.getMe` | Bearer JWT or `astrodev_access_token` cookie | `AuthUserSummary` | Authenticated | `User`, `Role`, `Wallet` | `apps/web/src/components/Providers.tsx`, `apps/admin/src/components/AdminProviders.tsx` | **Fully implemented** | None | Works cleanly. Note: `Providers.tsx` calls `/auth/me` unconditionally on initial mount even for guests, causing a 401 in browser network logs when not logged in. |

---

### 2.3 Users & Birth Profiles (`apps/api/src/modules/users/users.module.ts`)

| Method & Path | Controller / Service | Request DTO / Schema | Response Structure | Required Role | DB / Cache Dependencies | Frontend Consumer | Status | Test Coverage | Production Readiness & Gaps |
|---|---|---|---|---|---|---|---|---|---|
| `PATCH /api/v1/users/me` | `UsersController.updateProfile` (inline Prisma) | `updateProfileSchema`: `{ fullName?, preferredLanguage? }` | `{ id, fullName, email, phone, preferredLanguage }` | Authenticated | `User` | `apps/web/src/app/dashboard/page.tsx` | **Partially implemented** | None | Uses `prisma.user.update` without `deletedAt: null` check (throws unhandled P2025 -> 500 if missing); cannot update email/phone with verification. |
| `GET /api/v1/users/me/birth-profiles` | `UsersController.listBirthProfiles` (inline Prisma) | None | `BirthProfile[]` | Authenticated | `BirthProfile` (`deletedAt: null`) | `book/page.tsx`, `dashboard/page.tsx`, `free-kundli/page.tsx` | **Fully implemented** | None | Cleanly scoped to `user.sub` and `deletedAt: null`. |
| `POST /api/v1/users/me/birth-profiles` | `UsersController.createBirthProfile` (inline Prisma) | `birthDetailsSchema` | `BirthProfile` | Authenticated | `BirthProfile` | `dashboard/page.tsx` | **Fully implemented** | None | Validated via Zod and scoped to `user.sub`. Minor: no per-user profile count cap. |
| `DELETE /api/v1/users/me/birth-profiles/:id` | `UsersController.deleteBirthProfile` (inline Prisma) | Param `id` | `{ deleted: true, id }` | Authenticated | `BirthProfile` (`deletedAt = now`) | `dashboard/page.tsx` | **Partially implemented** | None | `updateMany` returns `{ deleted: true }` silently even when `count === 0` (non-existent ID or owned by another user) instead of 404. |
| `GET /api/v1/users/me/notifications` | `UsersController.listNotifications` (inline Prisma) | None | `Notification[]` (max 30) | Authenticated | `Notification` | `dashboard/page.tsx`, `astrologer-panel/page.tsx` | **Partially implemented** | None | No pagination (`take: 30` hardcoded); schema has `readAt` while `astrologer-panel/page.tsx` expects `isRead: boolean` (causes all alerts to show `"New"` badge). |
| `PATCH /api/v1/users/me/notifications/:id/read` | `UsersController.markRead` (inline Prisma) | Param `id` | `{ read: true, id }` | Authenticated | `Notification` (`readAt = now`) | `dashboard/page.tsx` | **Partially implemented** | None | `updateMany` returns `{ read: true }` even if ID not found or owned by another user (`count === 0`). |
| `GET /api/v1/users/me/kundli-reports` | `UsersController.listKundliReports` (inline Prisma) | None | `KundliReport[]` (max 20) | Authenticated | `KundliReport` | `dashboard/page.tsx` | **Partially implemented** | None | No pagination (`take: 20`), returns full `calculationJson` & `birthSnapshot` JSON blobs in list view instead of lightweight summary metadata. |

---

### 2.4 Services & Astrologer Discovery (`apps/api/src/modules/services/services.module.ts`)

| Method & Path | Controller / Service | Request DTO / Schema | Response Structure | Required Role | DB / Cache Dependencies | Frontend Consumer | Status | Test Coverage | Production Readiness & Gaps |
|---|---|---|---|---|---|---|---|---|---|
| `GET /api/v1/services` | `ServicesController.listServices` (inline Prisma + Redis) | Query `category?` (`ServiceCategory`) | `Service[]` (`isActive: true, deletedAt: null`) | `@Public()` | `Service`, `RedisService` (`services:list:<cat>`, 120s TTL) | `services/page.tsx`, `pooja/page.tsx`, `admin/services/page.tsx` | **Fully implemented** | None | Validated & Redis-cached. Note: Admin mutations fail to invalidate its Redis cache, and `admin/services/page.tsx` wrongly calls this public endpoint (hiding disabled services). |
| `GET /api/v1/astrologers/primary` | `ServicesController.getPrimaryAstrologer` (inline Prisma) | None | `Astrologer` + active `availability[]` | `@Public()` | `Astrologer`, `AstrologerAvailability` | `page.tsx`, `astrologer/page.tsx`, `book/page.tsx`, `admin/astrologers/page.tsx` | **Fully implemented** | None | Works cleanly. Note: no Redis caching; `AdminAstrologerItem` in `apps/admin` also expects `verifiedStatus` not present on `Astrologer` model. |
| `GET /api/v1/astrologers/:id/slots` | `ServicesController.getAvailableSlots` (inline Prisma) | Param `id`, Query `date?` (`YYYY-MM-DD`) | `{ astrologerId, date, slots: [{ slotStartIso, labelIst, available }] }` | `@Public()` | `Astrologer`, `AstrologerAvailability`, `BookingSlot` | `book/page.tsx`, `dashboard/page.tsx` (reschedule modal) | **Partially implemented** | None | **Critical bugs**: (1) If a weekday is paused (`isActive: false`), `rules` is `[]` and falls back to `09:00-21:00` open slots; (2) Only checks exact `slotStartUtc` match, missing overlapping bookings >30m; (3) `slotMinutes <= 0` would infinite-loop; (4) Ignores multiple shifts per day. |

---

### 2.5 Bookings (`apps/api/src/modules/bookings/bookings.module.ts`, `bookings.service.ts`)

| Method & Path | Controller / Service | Request DTO / Schema | Response Structure | Required Role | DB / Cache Dependencies | Frontend Consumer | Status | Test Coverage | Production Readiness & Gaps |
|---|---|---|---|---|---|---|---|---|---|
| `POST /api/v1/bookings` | `BookingsController.create` / `BookingsService.createBooking` | `createBookingSchema` | `Booking` + `service`, `astrologer`, `session` | Authenticated | `Booking`, `BookingSlot`, `BookingStatusHistory`, `ConsultationSession`, `BirthProfile`, `Wallet`, `WalletTransaction`, `Notification`, `User`, BullMQ `notificationQueue` | `apps/web/src/app/book/page.tsx` | **Partially implemented** | `booking-wallet.spec.ts` (concurrency, overlap, free trial claim) | **Critical gaps**: (1) **IDOR**: does not verify `birthProfileId` belongs to `userId`; (2) Does not validate `slotStartIso` against `AstrologerAvailability` shifts/days off; (3) Does not check `astrologer.isOnline` for `isInstant`; (4) Grants unlimited ₹0 free trial instead of 5-min cap; (5) Overlapping-slot `findFirst` vulnerable under `READ COMMITTED`; (6) `bookingCode` ms timestamp collision risk. |
| `GET /api/v1/bookings` | `BookingsController.list` / `BookingsService.listUserBookings` | Query `page?`, `limit?` | Paginated `Booking[]` + `meta` (`ResponseEnvelopeInterceptor`) | Authenticated | `Booking` (`deletedAt: null`), `Service`, `Astrologer`, `ConsultationSession` | `apps/web/src/app/dashboard/page.tsx` | **Fully implemented** | None | Paginated & ownership-scoped. Enhancement: add `status` and `search` query params so dashboard filters work across all pages. |
| `GET /api/v1/bookings/:id` | `BookingsController.get` / `BookingsService.getBooking` | Param `id` | `Booking` + `service`, `astrologer`, `session`, `birthProfile`, `statusHistory` | Authenticated | `Booking`, `Service`, `Astrologer`, `ConsultationSession`, `BirthProfile`, `BookingStatusHistory` | **None** | **Implemented but not connected to frontend** | None | Ownership-scoped (`userId`). Not called by any frontend page yet. |
| `PATCH /api/v1/bookings/:id/reschedule` | `BookingsController.reschedule` / `BookingsService.rescheduleBooking` | Param `id`, `rescheduleBookingSchema`: `{ newSlotStartIso, reason? }` | Updated `Booking` | Authenticated | `Booking`, `BookingSlot`, `BookingStatusHistory` | `apps/web/src/app/dashboard/page.tsx` | **Partially implemented** | None | Does not validate new slot against `AstrologerAvailability` shifts/paused days or send notification; uses `READ COMMITTED` overlap query. |
| `PATCH /api/v1/bookings/:id/cancel` | `BookingsController.cancel` / `BookingsService.cancelBooking` | Param `id`, `cancelBookingSchema`: `{ reason }` | Updated `Booking` | Authenticated | `Booking`, `BookingSlot`, `Wallet`, `WalletTransaction`, `ConsultationSession`, `BookingStatusHistory` | `apps/web/src/app/dashboard/page.tsx` | **Partially implemented** | `booking-wallet.spec.ts` (hold release + completed-cancel rejection) | Recomputes hold via `session.ratePaisePerMin * 5` instead of persisted `Booking.holdPaise`; missing cancellation cutoff window & notification dispatch. |

---

### 2.6 Wallet & Payments (`apps/api/src/modules/wallet/wallet.module.ts`, `wallet.service.ts`)

| Method & Path | Controller / Service | Request DTO / Schema | Response Structure | Required Role | DB / Cache Dependencies | Frontend Consumer | Status | Test Coverage | Production Readiness & Gaps |
|---|---|---|---|---|---|---|---|---|---|
| `GET /api/v1/wallet` | `WalletController.getSummary` / `WalletService.getWalletSummary` | None | `Wallet` + `availablePaise`, `recentTransactions[15]` | Authenticated | `Wallet`, `WalletTransaction` | `wallet/page.tsx`, `dashboard/page.tsx` | **Fully implemented** | `api.spec.ts` (401/200 auth guard) | Atomic upsert + available balance calculation works cleanly. |
| `GET /api/v1/wallet/transactions` | `WalletController.listTransactions` / `WalletService.listTransactions` | Query `page?`, `limit?` | Paginated `WalletTransaction[]` + `meta` | Authenticated | `WalletTransaction` | `wallet/page.tsx` | **Partially implemented** | None | Missing `type` / `direction` (`CREDIT`, `DEBIT`, `REFUND`) query filter; frontend passbook tabs filter only the current 10-row page client-side. |
| `POST /api/v1/payments/recharge/initiate` | `WalletController.initiateRecharge` / `WalletService.initiateRecharge` | `initiateRechargeSchema`: `{ amountInr, promoCode?, paymentMethod, idempotencyKey }` | `Payment` (`INITIATED`, `gatewayOrderId`, `metadata`) | Authenticated | `Payment` | `wallet/page.tsx`, `consultation/[id]/page.tsx` | **Requires external provider integration** | None (mocked payment seeded directly in `booking-wallet.spec.ts`) | Only Razorpay HTTP order creation implemented (Stripe/Cashfree unsupported); **metadata shape mismatch** with frontend (`checkoutConfig.devSignatureHint` / `sampleGatewayPaymentId` don't exist); promos hardcoded (`VEDIC150`, `WELCOME100`), ignoring UI pack bonuses & `minRechargeInr`. |
| `POST /api/v1/payments/recharge/verify` | `WalletController.verifyRecharge` / `WalletService.verifyAndCaptureRecharge` | `verifyPaymentSchema`: `{ paymentId, gatewayOrderId, gatewayPaymentId, gatewaySignature }` | `{ payment, wallet, idempotentReplay }` | Authenticated | `Payment`, `Wallet`, `WalletTransaction`, BullMQ `reconciliationQueue` | `wallet/page.tsx`, `consultation/[id]/page.tsx` | **Requires external provider integration** | `booking-wallet.spec.ts` (concurrency with webhook) | HMAC signature check + double-entry ledger atomicity work, but does not call Razorpay Payment API to verify captured status/amount on gateway; reconciliation worker only logs to console. |
| `POST /api/v1/payments/webhooks/:provider` | `WalletController.handleWebhook` / `WalletService.processWebhook` | Raw body + `x-webhook-signature` / `x-razorpay-signature` header | `{ processed: true, idempotentReplay: boolean }` | `@Public()` (HMAC verified) | `PaymentWebhookEvent`, `Payment`, `Wallet`, `WalletTransaction` | External gateway webhook | **Partially implemented** | `api.spec.ts` (rawBody HMAC), `booking-wallet.spec.ts` (concurrent race + replay) | **Critical mismatch**: expects custom top-level `{ eventId, eventType, gatewayOrderId, gatewayPaymentId }` rather than real Razorpay (`x-razorpay-event-id`, `event`, `payload.payment.entity`) or Stripe payloads; ignores `payment.failed` and `refund.*` events. |

---

### 2.7 Consultations (`apps/api/src/modules/consultations/consultations.module.ts`, `consultations.service.ts`)

| Method & Path | Controller / Service | Request DTO / Schema | Response Structure | Required Role | DB / Cache Dependencies | Frontend Consumer | Status | Test Coverage | Production Readiness & Gaps |
|---|---|---|---|---|---|---|---|---|---|
| `POST /api/v1/consultations/:bookingId/start` | `ConsultationsController.start` / `ConsultationsService.startSession` | Param `bookingId` | `ConsultationSession` + `messages`, `booking`, `astrologer` | Authenticated (participant or `ADMIN`) | `Booking`, `ConsultationSession`, `BookingStatusHistory` | `consultation/[id]/page.tsx`, `consultation/[id]/call/page.tsx` | **Partially implemented** | `booking-wallet.spec.ts` | Allows starting scheduled sessions days early (no join-window check); no wallet re-verification; no WebSocket broadcast on activation. |
| `GET /api/v1/consultations/:id` | `ConsultationsController.get` / `ConsultationsService.getSession` | Param `id` (`sessionId` or `bookingId`) | `ConsultationSession` + `booking` (`service`, `birthProfile`, `user`), `astrologer`, `messages` | Authenticated (participant or `ADMIN`) | `ConsultationSession`, `Booking`, `BirthProfile`, `ConsultationMessage` | `consultation/[id]/page.tsx`, `call/page.tsx`, `completed/page.tsx` | **Fully implemented** | None | Properly checks participant access and supports both IDs. Minor: no remaining-balance / max-duration calculation returned. |
| `POST /api/v1/consultations/:id/messages` | `ConsultationsController.postMessage` / `ConsultationsService.saveMessage` | Param `id`, `postMessageSchema`: `{ content, messageType }` | `ConsultationMessage` | Authenticated (participant or `ADMIN`) | `ConsultationSession`, `ConsultationMessage` | `consultation/[id]/page.tsx` (REST fallback) | **Partially implemented** | None | Only queries `where: { id: sessionId }` (404 if `bookingId` passed); doesn't broadcast via `ConsultationsGateway`; allows messages while `SCHEDULED`/`WAITING`; allows `CUSTOMER` to post `REMEDY`/`SYSTEM` `messageType`. |
| `POST /api/v1/consultations/:id/end` | `ConsultationsController.end` / `ConsultationsService.endSession` | Param `id`, Body `{ summaryNote? }` (unvalidated) | `ConsultationSession` (`COMPLETED`) | Authenticated (participant or `ADMIN`) | `ConsultationSession`, `Booking`, `BookingStatusHistory`, `Wallet`, `WalletTransaction` | `consultation/[id]/page.tsx`, `call/page.tsx` | **Partially implemented** | `booking-wallet.spec.ts` (idempotent concurrent settle) | **Critical billing gaps**: (1) `settleConsultationInTx` silently caps charge at `available` balance, waiving overruns; (2) No paused/disconnected time subtraction; (3) Free trial gives unlimited ₹0 session instead of 5-min cap; (4) No Zod pipe on `summaryNote`; (5) Doesn't increment `Astrologer.totalConsultations`. |
| `POST /api/v1/consultations/:id/media-token` | `ConsultationsController.mediaToken` / `ConsultationsService.issueMediaToken` | Param `id` | `{ provider, mode, roomId, wsUrl, token, isConfigured }` | Authenticated (participant or `ADMIN`) | `ConsultationSession` | `consultation/[id]/call/page.tsx` | **Requires external provider integration** | `api.spec.ts` (unconfigured prod check) | Returns `isConfigured: false, token: null` without RTC env vars; custom HS256 JWT not backed by LiveKit/Agora server SDK; frontend `call/page.tsx` has no WebRTC/LiveKit media client (shows static image). |

---

### 2.8 Astrology Modules (`apps/api/src/modules/astrology/astrology.module.ts`, `astrology.service.ts`)

| Method & Path | Controller / Service | Request DTO / Schema | Response Structure | Required Role | DB / Cache Dependencies | Frontend Consumer | Status | Test Coverage | Production Readiness & Gaps |
|---|---|---|---|---|---|---|---|---|---|
| `POST /api/v1/astrology/kundli` | `AstrologyController.generateKundli` / `AstrologyService.generateKundli` | `birthDetailsSchema` | `{ reportId, subject, calculation: KundliCalculationResult }` | `@Public()` | `KundliReport` (creates `userId: null` row) | `free-kundli/page.tsx`, `astrologer-panel/page.tsx` | **Partially implemented** | `api.spec.ts`, `vedic-engine.test.ts` | Ephemeris math is real (`astronomy-engine` + Lahiri), but every anonymous call inserts a permanent orphan `KundliReport` row (`userId: null`), creating DB bloat / DoS risk. |
| `POST /api/v1/astrology/kundli/saved` | `AstrologyController.generateSavedKundli` / `AstrologyService.generateKundli` | `birthDetailsSchema` | `{ reportId, subject, calculation: KundliCalculationResult }` | Authenticated | `KundliReport` (`userId: user.sub`) | `free-kundli/page.tsx` | **Fully implemented** | None | Real ephemeris calculation + user-scoped persistence. Minor: ignores `birthProfileId` relation. |
| `GET /api/v1/astrology/kundli/:id/pdf` | `AstrologyController.downloadPdf` / `AstrologyService.buildKundliPdfBuffer` | Param `id` | Binary `application/pdf` stream | `@Public()` | `KundliReport` | `free-kundli/page.tsx`, `dashboard/page.tsx` | **Partially implemented** | None | Generates PDFKit buffer on every request; ignores `ObjectStorageProvider` and `pdfStorageKey`; `@Public()` lacks ownership check for user-owned reports (`IDOR` if ID known). |
| `POST /api/v1/astrology/kundli-matching` | `AstrologyController.matchKundli` / `AstrologyService.matchKundli` | `kundliMatchingSchema`: `{ boy, girl }` | `KundliMatchingResult` (36-Guna Ashtakoot) | `@Public()` | None (stateless ephemeris) | `kundli-matching/page.tsx` | **Fully implemented** | `vedic-engine.test.ts` | Real Moon Rashi/Nakshatra computation. Enhancement: refine 5×5 Graha Maitri & Yoni tables and optional saved match history. |
| `GET /api/v1/astrology/panchang` | `AstrologyController.getPanchang` / `AstrologyService.getPanchang` | Query `date?`, `location?` | `PanchangResult` | `@Public()` | `RedisService` (`panchang:<date>:<loc>`, 3600s) | `panchang/page.tsx` | **Partially implemented** | `vedic-engine.test.ts` | **Bug**: Ignores `location` coordinates/timezone (always computes Varanasi lat/lon even when Delhi/Mumbai/London/NY selected); never reads/writes `PanchangEntry` table; missing Night Choghadiya & festival calendar. |
| `GET /api/v1/astrology/horoscope` | `AstrologyController.getHoroscope` / `AstrologyService.getHoroscope` | Query `sign?`, `period?` | `{ sign, periodType, validDate, prediction, loveScore, careerScore, healthScore, luckyColor, luckyNumber, transitContext }` | `@Public()` | `Horoscope` | `page.tsx`, `horoscope/page.tsx` | **Partially implemented** | None | Ignores `period` (`WEEKLY`/`MONTHLY`/`YEARLY`) in fallback; returns identical static scores (`84/88/86`) for all 12 signs; `transitContext` returns an object `{ name, lord, pada }` whereas frontend expects `string`. |
| `POST /api/v1/astrology/love-compatibility` | `AstrologyController.loveCompatibility` / `AstrologyService.loveCompatibility` | `loveCalculatorSchema` | `{ overallScore, emotionalHarmony, communicationScore, longTermStability, lifePathOne, lifePathTwo, methodologyNote }` | `@Public()` | None | `love-calculator/page.tsx` | **Fully implemented** | `vedic-engine.test.ts` | Deterministic computation + Zod validation + frontend integration match cleanly. |
| `POST /api/v1/astrology/calculators/:slug` | `AstrologyController.calculator` / `AstrologyService.runCalculator` | Param `slug`, `birthDetailsSchema` | `{ calculator, subjectName, rashi, lagna, nakshatra, manglik, kaalSarp, sadeSati, mulank, bhagyank, recommendedRudraksha, methodologyNote }` | `@Public()` | None | `calculators/page.tsx` | **Partially implemented** | None | Completely ignores `:slug` parameter (returns same generic blob for all 9 calculators; missing dedicated Gemstone/Ratna logic). |
| `POST /api/v1/astrology/tarot` | `AstrologyController.createTarot` / `AstrologyService.createTarotReading` | `tarotOrderSchema`: `{ spreadType, question }` | `TarotOrder` (`cardsJson`, `amountPaise: 0`) | Authenticated | `TarotOrder` | `tarot/page.tsx` | **Partially implemented** | None | Non-random string-length sort over 8 cards; `CELTIC_CROSS` returns 5 cards while UI draws 6; hardcodes `amountPaise: 0`; no `GET /astrology/tarot` history endpoint (`tarot/page.tsx` uses `localStorage`). |
| `POST /api/v1/astrology/pooja` | `AstrologyController.createPooja` / `AstrologyService.createPoojaOrder` | `poojaOrderSchema`: `{ serviceId, sankalpName, gotra?, preferredDate, specialIntention? }` | `PoojaOrder` + `service` | Authenticated | `Service`, `PoojaOrder`, `Wallet`, `WalletTransaction` | `pooja/page.tsx` | **Partially implemented** | None | **Missing `idempotencyKey`** (double-click creates duplicate orders & double-debits); no `GET /astrology/pooja` history route (`pooja/page.tsx` uses `localStorage`); `seed.ts` omits 4 of 6 pooja slugs shown in UI (`404 POOJA_NOT_FOUND`). |

---

### 2.9 Reviews (`apps/api/src/modules/reviews/reviews.module.ts`)

| Method & Path | Controller / Service | Request DTO / Schema | Response Structure | Required Role | DB / Cache Dependencies | Frontend Consumer | Status | Test Coverage | Production Readiness & Gaps |
|---|---|---|---|---|---|---|---|---|---|
| `GET /api/v1/reviews` | `ReviewsController.listReviews` (inline Prisma) | Query `page?`, `limit?` | Paginated `Review[]` (`isPublished: true`) + `user: { fullName }`, `meta` | `@Public()` | `Review`, `User` | `page.tsx`, `astrologer/page.tsx`, `reviews/page.tsx`, `admin/reviews/page.tsx` | **Partially implemented** | None | Missing `rating`, `topic`, `format`, `sort` query filters and rating histogram aggregation (`reviews/page.tsx` hardcodes 4.9★ & histogram); Admin needs `/admin/reviews` to view hidden/flagged reviews. |
| `POST /api/v1/reviews` | `ReviewsController.createReview` (inline Prisma) | `createReviewSchema`: `{ bookingId?, rating, topic, comment }` | `Review` | Authenticated | `Review` | `reviews/page.tsx`, `consultation/[id]/completed/page.tsx` | **Partially implemented** | None | **IDOR & Integrity flaws**: does not verify `bookingId` ownership or `COMPLETED` status; allows duplicate reviews for same booking; hardcodes `isVerified: true`; never updates `Astrologer.ratingAvg`; lacks 1–2★ audit alert trigger. |

---

### 2.10 Astrologer Panel (`apps/api/src/modules/astrologer-panel/astrologer-panel.module.ts`)

| Method & Path | Controller / Service | Request DTO / Schema | Response Structure | Required Role | DB / Cache Dependencies | Frontend Consumer | Status | Test Coverage | Production Readiness & Gaps |
|---|---|---|---|---|---|---|---|---|---|
| `GET /api/v1/astrologer-panel/overview` | `AstrologerPanelController.overview` (inline Prisma) | None | `{ astrologer, earningsPaise, completedSessions, totalBilledMinutes, bookings[30], availability[] }` | `ASTROLOGER`, `ADMIN` | `Astrologer`, `Booking`, `ConsultationSession`, `AstrologerAvailability` | `apps/web/src/app/astrologer-panel/page.tsx` | **Partially implemented** | None | Capped at 30 bookings without pagination/filters; no payout summary or 7-day trend data; UI links to `/consultation/${booking.id}` causing WS room mismatch with customer `/consultation/${session.id}`. |
| `PATCH /api/v1/astrologer-panel/status` | `AstrologerPanelController.toggleOnline` (inline Prisma) | Body `{ isOnline: boolean }` (unvalidated) | `Astrologer` | `ASTROLOGER`, `ADMIN` | `Astrologer` | `astrologer-panel/page.tsx` | **Partially implemented** | None | No Zod validation pipe; no audit event or Redis cache invalidation. |
| `PATCH /api/v1/astrologer-panel/availability` | `AstrologerPanelController.updateAvailability` (inline Prisma) | Body `{ dayOfWeek, startTimeIst, endTimeIst, slotMinutes?, isActive? }` (unvalidated) | `AstrologerAvailability` | `ASTROLOGER`, `ADMIN` | `Astrologer`, `AstrologerAvailability` | `astrologer-panel/page.tsx` | **Partially implemented** | None | **DoS Vulnerability**: no Zod validation (`slotMinutes <= 0` causes infinite loop in `/astrologers/:id/slots`); doesn't validate `HH:MM`, `start < end`, or `dayOfWeek` 0–6. |
| `POST /api/v1/astrologer-panel/sessions/:sessionId/remedies` | `AstrologerPanelController.prescribeRemedies` (inline Prisma) | Param `sessionId`, Body `{ remedies: string[], summaryNote? }` (unvalidated) | `ConsultationSession` | `ASTROLOGER`, `ADMIN` | `ConsultationSession` | `astrologer-panel/page.tsx` | **Partially implemented** | None | **IDOR & Validation flaws**: no Zod validation pipe; does not verify `:sessionId` belongs to the authenticated astrologer; does not notify seeker or emit WebSocket update. |

---

### 2.11 Admin Portal (`apps/api/src/modules/admin/admin.module.ts`)

| Method & Path | Controller / Service | Request DTO / Schema | Response Structure | Required Role | DB / Cache Dependencies | Frontend Consumer | Status | Test Coverage | Production Readiness & Gaps |
|---|---|---|---|---|---|---|---|---|---|
| `GET /api/v1/admin/analytics` | `AdminController.getAnalytics` (inline Prisma) | None | `{ metrics: { totalUsers, totalBookings, grossRevenuePaise, capturedPaymentCount, totalRefundedPaise, refundCount }, recentLogs[25] }` | `ADMIN` | `User`, `Booking`, `Payment`, `Refund`, `AdminAuditLog` | `admin/page.tsx`, `admin/reports/page.tsx`, `admin/audit-logs/page.tsx` | **Partially implemented** | `api.spec.ts` (RBAC 403/200) | Missing time-series revenue arrays, format mix counts, open tickets, active sessions (admin dashboard/reports hardcode fake chart series). |
| `GET /api/v1/admin/customers` | `AdminController.listCustomers` (inline Prisma) | Query `page?`, `limit?` | Paginated `User[]` (passwordHash stripped) + `role`, `wallet`, `meta` | `ADMIN` | `User`, `Role`, `Wallet` | `admin/customers/page.tsx`, `admin/wallets/page.tsx` | **Partially implemented** | None | Missing `search`, `role`, and `status` (`isActive`) server-side filters (UI filters only current page). |
| `GET /api/v1/admin/bookings` | `AdminController.listBookings` (inline Prisma) | None | `Booking[]` (max 50) + `user`, `service`, `astrologer`, `session` | `ADMIN` | `Booking`, `User`, `Service`, `Astrologer`, `ConsultationSession` | `admin/bookings/page.tsx`, `admin/consultations/page.tsx`, `admin/reports/page.tsx` | **Partially implemented** | None | Hardcoded `take: 50`; missing pagination (`page`, `limit`), `status`, `format`, and `search` filters. |
| `GET /api/v1/admin/payments` | `AdminController.listPayments` (inline Prisma) | None | `Payment[]` (max 50) + `user`, `refunds` | `ADMIN` | `Payment`, `User`, `Refund` | `admin/payments/page.tsx`, `admin/refunds/page.tsx` | **Partially implemented** | None | Hardcoded `take: 50`; missing pagination (`page`, `limit`), `status`, and `search` filters. |
| `POST /api/v1/admin/refunds` | `AdminController.processRefund` (inline Prisma) | `processRefundSchema`: `{ paymentId, amountPaise, reason, idempotencyKey? }` | `Refund` | `ADMIN` | `Payment` (row-locked), `Refund`, `Wallet`, `WalletTransaction`, `AdminAuditLog` | `admin/refunds/page.tsx` | **Partially implemented** | `booking-wallet.spec.ts` (partial refund limits + idempotency) | Credits internal wallet only (no Razorpay/Stripe external refund call); `idempotencyKey` optional; `AdminAuditLog` omits `beforeJson` and `ipAddress`. |
| `POST /api/v1/admin/services` | `AdminController.upsertService` (inline Prisma) | `upsertServiceSchema` | `Service` | `ADMIN` | `Service`, `AdminAuditLog` | `admin/services/page.tsx` | **Partially implemented** | None | **Cache Bug**: Does NOT invalidate Redis `services:list:*`; `AdminAuditLog` omits `beforeJson` and `ipAddress`. |
| `PATCH /api/v1/admin/services/:id/toggle` | `AdminController.toggleService` (inline Prisma) | Param `id` | `Service` | `ADMIN` | `Service`, `AdminAuditLog` | `admin/services/page.tsx` | **Partially implemented** | None | **Cache + UI Bug**: Does NOT invalidate Redis `services:list:*`; Admin UI reloads from `GET /services` which hides disabled items; `AdminAuditLog` omits `ipAddress`. |

---

## 3. Existing WebSocket Gateway Inventory (`apps/api/src/websocket/consultations.gateway.ts`)

Namespace: `/consultations` (JWT verified in `handleConnection` via `handshake.auth.token` or `Authorization` header).

| Event Name | Direction | Payload | Auth & Room Check | Backend Action | Frontend Consumer | Status & Gaps |
|---|---|---|---|---|---|---|
| `session:join` | Client -> Server | `{ sessionId }` | Verified JWT; calls `consultationsService.getSession` | Joins Socket.IO room `sessionId`, updates `lastHeartbeatAt`, emits `session:presence` | `consultation/[id]/page.tsx`, `call/page.tsx` | **Partially implemented**: Room split bug if one party passes `bookingId` and the other passes `session.id`; silently swallows heartbeat errors. |
| `session:message` | Client -> Server | `{ sessionId, content, messageType? }` | Verified JWT; calls `consultationsService.saveMessage` | Saves `ConsultationMessage` and broadcasts `session:message` to room | `consultation/[id]/page.tsx`, `call/page.tsx` | **Partially implemented**: Fails 404 if `bookingId` passed; lacks length/Zod validation; allows `CUSTOMER` to pass `REMEDY`/`SYSTEM`. |
| `session:typing` | Client -> Server | `{ sessionId, isTyping }` | Checks `client.rooms.has(payload.sessionId)` | Broadcasts `session:typing` to peer(s) in room | `consultation/[id]/page.tsx` | **Fully implemented** (room membership checked). |
| `session:reconnect` | Client -> Server | `{ sessionId }` | Calls `consultationsService.getSession` | Re-joins room and emits `session:state` snapshot to caller | Not emitted explicitly by frontend (uses `connect` -> `session:join`) | **Implemented but not connected to frontend**. |
| `session:tick` | Server -> Client | Documented in `docs/API.md` | — | Per-minute/second billing heartbeat + low-balance warning + auto-end | Needed by `consultation/[id]` & `call` | **Missing**. |
| `session:end` | Server/Client -> Room | Documented in `docs/API.md` | — | Broadcast room termination & final settlement summary to both participants | Needed by `consultation/[id]` & `call` | **Missing** (currently only REST `POST /end` exists; peer is not notified over WS). |

---

## 4. Complete List of Missing REST Endpoints (42 Endpoints)

1. `GET /api/v1/platform/config` — Public platform config (`maintenanceMode`, `maintenanceBanner`, `minRechargeInr`, `freeTrialEnabled`, recharge packs & promo rules).
2. `PATCH /api/v1/users/me/notifications/read-all` — Mark all authenticated user notifications read.
3. `GET /api/v1/wallet/auto-recharge` — Fetch user auto-recharge config.
4. `PUT /api/v1/wallet/auto-recharge` — Save/update user auto-recharge config.
5. `POST /api/v1/support/tickets` — Submit customer support ticket.
6. `GET /api/v1/support/tickets` — List authenticated customer's support tickets.
7. `GET /api/v1/admin/tickets` — List & filter all support tickets (Admin).
8. `PATCH /api/v1/admin/tickets/:id` — Update ticket status & admin reply (Admin).
9. `GET /api/v1/astrology/kundli/:id` — Fetch saved Kundli report JSON by ID (owner-scoped).
10. `GET /api/v1/astrology/tarot` — List authenticated user's Tarot reading history.
11. `GET /api/v1/astrology/pooja` — List authenticated user's Pooja Sankalp orders.
12. `POST /api/v1/astrology/dossiers` — Order paid personalized Vedic Dossier (`DOSSIER` category).
13. `GET /api/v1/astrology/dossiers` — List authenticated user's Dossier orders.
14. `POST /api/v1/consultations/:id/pause` — Pause active consultation timer & billing.
15. `POST /api/v1/consultations/:id/resume` — Resume paused consultation timer & billing.
16. `GET /api/v1/astrologer-panel/bookings` — Paginated & filtered Acharya bookings queue.
17. `PATCH /api/v1/astrologer-panel/profile` — Update Acharya profile & per-minute tariffs.
18. `PATCH /api/v1/astrologer-panel/bookings/:id/status` — Mark booking completed / no-show / in-progress.
19. `GET /api/v1/astrologer-panel/payouts` — List Acharya settlement payout requests & withdrawable balance.
20. `POST /api/v1/astrologer-panel/payouts` — Submit settlement payout request.
21. `PATCH /api/v1/admin/customers/:id/status` — Suspend / activate customer account + revoke sessions.
22. `PATCH /api/v1/admin/astrologers/:id` — Governance override of astrologer presence, verification, bio, rates.
23. `GET /api/v1/admin/services` — List all catalog services including inactive (`isActive: false`).
24. `PATCH /api/v1/admin/bookings/:id/status` — Admin booking status override with slot/hold/history safety.
25. `GET /api/v1/admin/consultations` — List consultation sessions with telemetry & moderator flags.
26. `POST /api/v1/admin/consultations/:id/force-end` — Force-close stuck/flagged live session with atomic settlement.
27. `PATCH /api/v1/admin/consultations/:id/moderation` — Attach moderator note & safety flag to session.
28. `POST /api/v1/admin/wallets/:userId/adjust` — Atomic `ADMIN_ADJUSTMENT` credit or debit.
29. `GET /api/v1/admin/wallets/adjustments` — Paginated `ADMIN_ADJUSTMENT` transaction history.
30. `GET /api/v1/admin/refunds` — Paginated refunds ledger.
31. `GET /api/v1/admin/reviews` — List all reviews including `FLAGGED` and `HIDDEN`.
32. `PATCH /api/v1/admin/reviews/:id/moderation` — Approve / flag / hide review & recalculate `ratingAvg`.
33. `GET /api/v1/admin/notifications/broadcasts` — List platform notification broadcasts.
34. `POST /api/v1/admin/notifications/broadcast` — Dispatch broadcast to `ALL` / `SEEKERS` / `ASTROLOGER`.
35. `GET /api/v1/admin/audit-logs` — Paginated & searchable `AdminAuditLog` explorer.
36. `GET /api/v1/admin/settings` — Fetch global `PlatformSetting` configuration.
37. `PATCH /api/v1/admin/settings` — Update global `PlatformSetting` configuration.
38. `GET /api/v1/admin/reports/export` — Export reconciliation CSV report.
39. `GET /api/v1/admin/payouts` — List Acharya payout requests for settlement approval.
40. `PATCH /api/v1/admin/payouts/:id` — Approve / mark settled / reject Acharya payout request.
41. `GET /api/v1/admin/pooja-orders` — List customer Pooja Sankalp orders for Kashi operations.
42. `PATCH /api/v1/admin/pooja-orders/:id` — Update Pooja livestream URL, status, and Prasad courier tracking.
