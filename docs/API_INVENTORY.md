# AstroDev — Complete Backend API Inventory

> Phase 2C.3 merged in [PR #10](https://github.com/singhshubham103codeclub/AstroDev/pull/10) at [`bba5d31`](https://github.com/singhshubham103codeclub/AstroDev/commit/bba5d31a95a69a997adb7f49a95086a825f16009). [Main CI 50036501337](https://github.com/singhshubham103codeclub/AstroDev/actions/runs/50036501337) passed. Phase 2C.4B merged in [PR #12](https://github.com/singhshubham103codeclub/AstroDev/pull/12) at [`480e56d`](https://github.com/singhshubham103codeclub/AstroDev/commit/480e56d). [Main CI 50481097561](https://github.com/singhshubham103codeclub/AstroDev/actions/runs/50481097561) passed. Phase 2C.4C merged in [PR #13](https://github.com/singhshubham103codeclub/AstroDev/pull/13) at [`0923d279`](https://github.com/singhshubham103codeclub/AstroDev/commit/0923d279). [Main CI 51622129198](https://github.com/singhshubham103codeclub/AstroDev/actions/runs/51622129198) passed. Phase 2C.5 merged in [PR #14](https://github.com/singhshubham103codeclub/AstroDev/pull/14) at [`2359f346`](https://github.com/singhshubham103codeclub/AstroDev/commit/2359f346). [Main CI 51628303200](https://github.com/singhshubham103codeclub/AstroDev/actions/runs/51628303200) passed. Phase 2C.6 adds `PATCH /api/v1/admin/bookings/:id/status` and upgrades `GET /api/v1/admin/bookings`, bringing the inventory to **81** REST routes. Of 42 planned additions, **25** are implemented and **17** remain. All six core WebSocket events are preserved.
> **Base Path**: `/api/v1` | **WebSocket Namespace**: `/consultations`
> Audited directly against `apps/api/src/modules/`, `apps/api/src/websocket/`, `apps/api/src/integrations/`, `apps/web/src/`, `apps/admin/src/`, `packages/validations/`, and `apps/api/src/*.spec.ts`.
> *(Framework-generated Swagger documentation routes at `/api/docs` are excluded from all counts.)*

---

## 1. Executive Summary & Classification Counts

### Classification Definitions (Mutually Exclusive)
- **Fully implemented**: End-to-end controller, service logic, validation, authorization, database persistence, error handling, and frontend consumer integration are complete aside from optional P2 enhancements.
- **Partially implemented**: Route and handler exist, but contain material security, validation, concurrency, business-rule, pagination, caching, or schema-wiring gaps.
- **Mock implementation**: Endpoint returns fabricated/static data without real persistence or calculation (`0` backend endpoints fall here; mock behavior currently lives in frontend `localStorage` adapters for missing endpoints).
- **Implemented but not connected**: Backend endpoint functions end-to-end, but no page or client service in `apps/web` or `apps/admin` invokes it.
- **External provider dependent**: Endpoint's primary operation relies on third-party provider credentials/APIs or client media SDKs that are unconfigured, partial, or unverified live.
- **Missing**: Required by frontend workflows, `localStorage` adapters, or approved platform specifications, with no NestJS route implemented yet.

### Inventory Totals

| Category | Count | Notes & Reconciliation |
|---|---:|---|
| **Total Existing REST Endpoints** | **81** | 33 GET, 30 POST, 16 PATCH, 1 PUT and 1 DELETE across 13 route groups. |
| **Fully implemented** | **50** | Includes customer, astrologer, service catalog, and booking governance. |
| **Partially implemented** | **22** | Includes the source-gateway refund path. |
| **Implemented preferences only** | **2** | Wallet auto-recharge preferences. |
| **Mock implementation** | **0** | Backend REST controllers contain 0 pure mock routes |
| **Implemented but not connected** | **2** | Current inventory labels for auth refresh and booking detail. |
| **External provider dependent** | **5** | OTP, recharge initiation and verification, webhooks and media tokens. |
| **Missing REST Endpoints** | **17** | 25 of the 42 planned additions have shipped in the controllers. |
| **Implemented WebSocket Events (`/consultations`)** | **6** | Client handlers: `session:join`, `session:message`, `session:typing`, `session:reconnect`, `session:authorize_paid`; Server->Room emissions: `session:state`, `session:message`, `session:typing`, `session:presence`, `session:tick`, `session:end`, `session:remedies`, `session:error` |
| **Missing WebSocket Events** | **0** | `session:tick` and `session:end` implemented (`@socket.io/redis-adapter` horizontal WS pub/sub remains Phase 2C/Final) |

---

## 2. Existing REST Endpoints Inventory (`81` Endpoints)

### 2.1 Health (`1` Endpoint)

| Method | Route | Controller File | Service File | Auth | Authorization | Validation Schema | DB / Cache Dependency | Frontend Consumer | Test Coverage | Status | Limitations / Remaining Work |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `GET` | `/api/v1/health` | `modules/health/health.module.ts` (`HealthController.check`) | Inline (`PrismaService`, `RedisService`) | `@Public()` | Public | None | `PrismaService.checkHealth()`, `RedisService.checkHealth()` | `apps/admin/src/app/settings/page.tsx` | `api.spec.ts` (mocked DB/Redis) | **Fully implemented** | Returns HTTP `200` even when `status === 'degraded'`; consider dedicated readiness probe if HTTP `503` is needed by orchestrators. |

---

### 2.2 Authentication (`7` Endpoints)

Controller: `apps/api/src/modules/auth/auth.controller.ts` | Service: `apps/api/src/modules/auth/auth.service.ts`

| Method | Route | Controller File | Service File | Auth | Authorization | Validation Schema | DB / Cache Dependency | Frontend Consumer | Test Coverage | Status | Limitations / Remaining Work |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `POST` | `/api/v1/auth/otp/request` | `auth.controller.ts` (`requestOtp`) | `auth.service.ts` (`requestOtp`) | `@Public()` | Public | `requestOtpSchema` (`ZodValidationPipe`) | `User`, `OtpVerification` | `apps/web/src/app/login/page.tsx` | `booking-wallet.spec.ts` (unit mock DB) | **External provider dependent** | Uses dev console SMS/Email fallback; `msg91` lacks DLT `template_id`; Email uses Resend only (no SMTP); lacks per-identifier/IP OTP rate throttling. |
| `POST` | `/api/v1/auth/otp/verify` | `auth.controller.ts` (`verifyOtp`) | `auth.service.ts` (`verifyOtp`) | `@Public()` | Public | `verifyOtpSchema` (`ZodValidationPipe`) | `OtpVerification`, `User`, `Role`, `Wallet`, `UserSession` | `apps/web/src/app/login/page.tsx` | `booking-wallet.spec.ts` (attempts, lockout, single-use) | **Partially implemented** | `JwtAuthGuard` does not check `UserSession.revokedAt` or `User.isActive` during requests; `fullName` not sanitized; no frontend refresh handling. |
| `POST` | `/api/v1/auth/register` | `auth.controller.ts` (`register`) | `auth.service.ts` (`register`) | `@Public()` | Public | `registerSchema` (`ZodValidationPipe`) | `User`, `Role`, `Wallet`, `UserSession` | `apps/web/src/app/login/page.tsx` | None | **Fully implemented** | Functional bcrypt + role + wallet tx creation; minor gap: no post-signup email verification trigger. |
| `POST` | `/api/v1/auth/login` | `auth.controller.ts` (`login`) | `auth.service.ts` (`login`) | `@Public()` | Public | `loginSchema` (`ZodValidationPipe`) | `User` (`isActive`, `deletedAt: null`), `Role`, `Wallet`, `UserSession` | `apps/web/src/app/login/page.tsx`, `apps/admin/src/components/AdminProviders.tsx` | None | **Fully implemented** | Works cleanly; minor gaps: no per-account brute-force lockout, and `apps/admin` omits `credentials: 'include'` so HTTP-only cookies are ignored there. |
| `POST` | `/api/v1/auth/refresh` | `auth.controller.ts` (`refresh`) | `auth.service.ts` (`refresh`) | `@Public()` | Public (body or `astrodev_refresh_token` cookie) | None (manual check `REFRESH_REQUIRED`) | `UserSession`, `User` | **None** | None | **Implemented but not connected** | Neither `apps/web` nor `apps/admin` invokes `/auth/refresh` on `401`; missing refresh-token reuse detection to revoke token family. |
| `POST` | `/api/v1/auth/logout` | `auth.controller.ts` (`logout`) | `auth.service.ts` (`logout`) | `JwtAuthGuard` | Any authenticated role | None | `UserSession` (`revokedAt = now`) | `SiteHeader.tsx`, `dashboard/page.tsx`, `AdminProviders.tsx` | None | **Partially implemented** | Route is guarded rather than `@Public()`, so expired access tokens get `401` and fail to clear cookies/DB sessions; `apps/admin` omits `credentials: 'include'` & body token so admin sessions remain active. |
| `GET` | `/api/v1/auth/me` | `auth.controller.ts` (`me`) | `auth.service.ts` (`getMe`) | `JwtAuthGuard` | Any authenticated role | None | `User`, `Role`, `Wallet` | `apps/web/src/components/Providers.tsx`, `apps/admin/src/components/AdminProviders.tsx` | None | **Fully implemented** | Clean profile hydration; note `Providers.tsx` fetches `/auth/me` on mount even for guests (logged as expected `401`). |

---

### 2.3 Users & Birth Profiles (`7` Endpoints)

Controller: `apps/api/src/modules/users/users.module.ts` (`UsersController`, inline PrismaService queries)

| Method | Route | Controller File | Service File | Auth | Authorization | Validation Schema | DB / Cache Dependency | Frontend Consumer | Test Coverage | Status | Limitations / Remaining Work |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `PATCH` | `/api/v1/users/me` | `users.module.ts` (`updateProfile`) | Inline Prisma | `JwtAuthGuard` | Owner (`user.sub`) | `updateProfileSchema` | `User` | `apps/web/src/app/dashboard/page.tsx` | None | **Partially implemented** | `prisma.user.update` omits `deletedAt: null` check (unhandled `P2025` -> `500` if missing); cannot change email/phone with verification. |
| `GET` | `/api/v1/users/me/birth-profiles` | `users.module.ts` (`listBirthProfiles`) | Inline Prisma | `JwtAuthGuard` | Owner (`user.sub`) | None | `BirthProfile` | `book/page.tsx`, `dashboard/page.tsx`, `free-kundli/page.tsx` | None | **Fully implemented** | Scoped to `userId: user.sub, deletedAt: null`. Minor: unbounded list (no limit/cap). |
| `POST` | `/api/v1/users/me/birth-profiles` | `users.module.ts` (`createBirthProfile`) | Inline Prisma | `JwtAuthGuard` | Owner (`user.sub`) | `birthDetailsSchema` | `BirthProfile` | `apps/web/src/app/dashboard/page.tsx` | None | **Fully implemented** | Scoped & Zod-validated; minor gap: no max profile count per user. |
| `DELETE` | `/api/v1/users/me/birth-profiles/:id` | `users.module.ts` (`deleteBirthProfile`) | Inline Prisma | `JwtAuthGuard` | Owner (`user.sub`) | None | `BirthProfile` | `apps/web/src/app/dashboard/page.tsx` | None | **Partially implemented** | `updateMany` returns `{ deleted: true }` even when `count === 0` (missing/unowned ID) instead of `404`. |
| `GET` | `/api/v1/users/me/notifications` | `users.module.ts` (`listNotifications`) | Inline Prisma | `JwtAuthGuard` | Owner (`user.sub`) | None | `Notification` | `dashboard/page.tsx`, `astrologer-panel/page.tsx` | None | **Partially implemented** | Hardcoded `take: 30` with no pagination/unread count; the panel uses persisted `readAt`. |
| `PATCH` | `/api/v1/users/me/notifications/:id/read` | `users.module.ts` (`markRead`) | Inline Prisma | `JwtAuthGuard` | Owner (`user.sub`) | None | `Notification` | `apps/web/src/app/dashboard/page.tsx` | None | **Partially implemented** | Returns `{ read: true }` silently when `count === 0`; lacks bulk read-all route. |
| `GET` | `/api/v1/users/me/kundli-reports` | `users.module.ts` (`listKundliReports`) | Inline Prisma | `JwtAuthGuard` | Owner (`user.sub`) | None | `KundliReport` | `apps/web/src/app/dashboard/page.tsx` | None | **Partially implemented** | Hardcoded `take: 20` without pagination; returns heavy `calculationJson` & `birthSnapshot` JSON blobs per row. |

---

### 2.4 Services & Astrologers (`3` Endpoints)

Controller: `apps/api/src/modules/services/services.module.ts` (`ServicesController`, inline Prisma + Redis)

| Method | Route | Controller File | Service File | Auth | Authorization | Validation Schema | DB / Cache Dependency | Frontend Consumer | Test Coverage | Status | Limitations / Remaining Work |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `GET` | `/api/v1/services` | `services.module.ts` (`listServices`) | Inline Prisma + Redis | `@Public()` | Public | Query `category` checked against `ServiceCategory` | `Service`, Redis (`services:list:<cat>`, 120s) | `services/page.tsx`, `pooja/page.tsx`, `admin/services/page.tsx` | None | **Fully implemented** | Admin service mutations fail to invalidate `services:list:*`; `admin/services` queries this public route, hiding disabled services. |
| `GET` | `/api/v1/astrologers/primary` | `services.module.ts` (`getPrimaryAstrologer`) | Inline Prisma | `@Public()` | Public | None | `Astrologer`, `AstrologerAvailability` | `page.tsx`, `astrologer/page.tsx`, `book/page.tsx`, `admin/astrologers/page.tsx` | None | **Fully implemented** | Works cleanly; Phase 2A.1 locally added `verifiedStatus` to `Astrologer` in `schema.prisma`; lacks Redis cache and multi-astrologer discovery endpoints. |
| `GET` | `/api/v1/astrologers/:id/slots` | `services.module.ts` (`getAvailableSlots`) | Inline Prisma | `@Public()` | Public | Regex fallback on `date` query | `Astrologer`, `AstrologerAvailability`, `BookingSlot` | `book/page.tsx`, `dashboard/page.tsx` | None | **Partially implemented** | **Bugs**: falls back to `09:00–21:00` if weekday `isActive: false`; only checks exact `slotStartUtc` (`reservedSet.has(iso)`), missing duration overlap; `slotMinutes <= 0` loops infinitely; ignores multiple shifts per day. |

---

### 2.5 Bookings (`5` Endpoints)

Controller: `apps/api/src/modules/bookings/bookings.module.ts` (`BookingsController`) | Service: `apps/api/src/modules/bookings/bookings.service.ts`

| Method | Route | Controller File | Service File | Auth | Authorization | Validation Schema | DB / Cache Dependency | Frontend Consumer | Test Coverage | Status | Limitations / Remaining Work |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `POST` | `/api/v1/bookings` | `bookings.module.ts` (`create`) | `bookings.service.ts` (`createBooking`) | `JwtAuthGuard` | Owner (`user.sub`) | `createBookingSchema` | `Booking`, `BookingSlot`, `BookingStatusHistory`, `ConsultationSession`, `BirthProfile`, `Wallet`, `WalletTransaction`, `Notification`, `User`, BullMQ | `apps/web/src/app/book/page.tsx` | `booking-wallet.spec.ts` (concurrency, overlap, free trial claim) | **Partially implemented** | Ownership, availability, holds and atomic first-chat claims are enforced. Maintenance blocks new bookings. |
| `GET` | `/api/v1/bookings` | `BookingsController` | `BookingsService` | JWT | Owner | `bookingFilterSchema` | Booking, session, review | Dashboard and review picker | `reviews.pg.spec.ts` | **Fully implemented** | `reviewEligible=true` selects unreviewed completed sessions. |
| `GET` | `/api/v1/bookings/:id` | `bookings.module.ts` (`get`) | `bookings.service.ts` (`getBooking`) | `JwtAuthGuard` | Owner (`user.sub`) | None | `Booking`, `Service`, `Astrologer`, `ConsultationSession`, `BirthProfile`, `BookingStatusHistory` | **None** | None | **Implemented but not connected** | Properly ownership-scoped; not consumed by any frontend page yet. |
| `PATCH` | `/api/v1/bookings/:id/reschedule` | `bookings.module.ts` (`reschedule`) | `bookings.service.ts` (`rescheduleBooking`) | `JwtAuthGuard` | Owner (`user.sub`) | `rescheduleBookingSchema` | `Booking`, `BookingSlot`, `BookingStatusHistory` | `apps/web/src/app/dashboard/page.tsx` | None | **Partially implemented** | Does not validate new slot against `AstrologerAvailability` shifts/off-days or dispatch notification; PG exclusion constraint migration still uncommitted/unapplied. |
| `PATCH` | `/api/v1/bookings/:id/cancel` | `bookings.module.ts` (`cancel`) | `bookings.service.ts` (`cancelBooking`) | `JwtAuthGuard` | Owner (`user.sub`) | `cancelBookingSchema` | `Booking`, `BookingSlot`, `Wallet`, `WalletTransaction`, `ConsultationSession`, `BookingStatusHistory` | `apps/web/src/app/dashboard/page.tsx` | `booking-wallet.spec.ts` (hold release + completed rejection) | **Partially implemented** | Computes hold from `session.ratePaisePerMin * 5` instead of persisted `Booking.holdPaise`; lacks cancellation cutoff window and notification dispatch. |

---

### 2.6 Wallet & Payments (`7` Endpoints)

Controller: `apps/api/src/modules/wallet/wallet.module.ts` (`WalletController`) | Service: `apps/api/src/modules/wallet/wallet.service.ts`

| Method | Route | Controller File | Service File | Auth | Authorization | Validation Schema | DB / Cache Dependency | Frontend Consumer | Test Coverage | Status | Limitations / Remaining Work |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `GET` | `/api/v1/wallet` | `wallet.module.ts` (`getSummary`) | `wallet.service.ts` (`getWalletSummary`) | `JwtAuthGuard` | Owner (`user.sub`) | None | `Wallet`, `WalletTransaction`, `PlatformSetting`, `PromoCode` | `wallet/page.tsx`, `dashboard/page.tsx` | `api.spec.ts`, `wallet-payments.spec.ts` | **Fully implemented** | Returns live balance/locked/available + DB `policy` (`minRechargeInr` + active `PromoCode`s). |
| `GET` | `/api/v1/wallet/transactions` | `wallet.module.ts` (`listTransactions`) | `wallet.service.ts` (`listTransactions`) | `JwtAuthGuard` | Owner (`user.sub`) | `walletTransactionsQuerySchema` (`page`, `limit`, `filter`, `type`) | `WalletTransaction` | `apps/web/src/app/wallet/page.tsx` | `wallet-payments.spec.ts` | **Fully implemented** | Supports paginated `ALL`/`CREDIT`/`DEBIT`/`REFUND` and explicit `type` filtering. |
| `GET` | `/api/v1/wallet/auto-recharge` | `wallet.module.ts` (`getAutoRecharge`) | `wallet.service.ts` (`getAutoRechargeConfig`) | `JwtAuthGuard` | Owner (`user.sub`) | None | `AutoRechargeConfig`, `PlatformSetting` | `apps/web/src/app/wallet/page.tsx` | `wallet-payments.spec.ts` | **Implemented (Preferences Only)** | Returns persisted preference + `executionAvailable: false, executionStatus: 'PREFERENCE_ONLY_UNCONFIGURED'` (no recurring mandate auto-charge active). |
| `PUT` | `/api/v1/wallet/auto-recharge` | `wallet.module.ts` (`updateAutoRecharge`) | `wallet.service.ts` (`updateAutoRechargeConfig`) | `JwtAuthGuard` | Owner (`user.sub`) | `autoRechargeConfigSchema` | `AutoRechargeConfig`, `PlatformSetting` | `apps/web/src/app/wallet/page.tsx` | `wallet-payments.spec.ts` | **Implemented (Preferences Only)** | Validates `topupInr >= minRechargeInr`; stores exact paise atomically; off-session debit disabled until recurring mandate setup. |
| `POST` | `/api/v1/payments/recharge/initiate` | `wallet.module.ts` (`initiateRecharge`) | `wallet.service.ts` (`initiateRecharge`) | `JwtAuthGuard` | Owner (`user.sub`) | `initiateRechargeSchema` | `Payment` (`promoCode`), `PlatformSetting`, `PromoCode` (`PaymentGatewayProvider`) | `wallet/page.tsx`, `consultation/[id]/page.tsx` | `wallet-payments.spec.ts`, `wallet-payments.pg.spec.ts` | **External provider dependent** *(DB/promo policy wired & sandbox tested)* | Checks maintenance and `PlatformSetting.minRechargeInr` before gateway dispatch and payment persistence. Applies DB `PromoCode` rules (`maxRedemptions`, per-user duplicate check); awaits live Razorpay keys for live production verification. |
| `POST` | `/api/v1/payments/recharge/verify` | `wallet.module.ts` (`verifyRecharge`) | `wallet.service.ts` (`verifyAndCaptureRecharge`) | `JwtAuthGuard` | Owner (`user.sub`) | `verifyPaymentSchema` | `Payment`, `Wallet`, `WalletTransaction`, BullMQ `reconciliationQueue` | `wallet/page.tsx`, `consultation/[id]/page.tsx` | `booking-wallet.spec.ts`, `wallet-payments.spec.ts`, `wallet-payments.pg.spec.ts` | **External provider dependent** *(Mocked-gateway & PG concurrency verified)* | Verifies HMAC + calls Razorpay `GET /v1/payments/:id` (`captured`, `order_id`, `amount`, `currency`), guards duplicate `gatewayPaymentId`; BullMQ consumer still logs only. |
| `POST` | `/api/v1/payments/webhooks/:provider` | `wallet.module.ts` (`handleWebhook`) | `wallet.service.ts` (`processWebhook`) | `@Public()` | Raw-body HMAC | Native Razorpay + provider guard (`razorpay` only) | `PaymentWebhookEvent`, `Payment`, `Refund`, `Wallet`, `WalletTransaction` | External gateway webhook | `api.spec.ts`, `booking-wallet.spec.ts`, `wallet-payments.spec.ts`, `wallet-payments.pg.spec.ts` | **External provider dependent** *(Sandbox & PG verified)* | Parses native Razorpay `payment.captured`, `payment.failed`, `refund.*` with out-of-order protection (`stripe` explicitly rejected as unsupported); awaits live Razorpay delivery check. |

---

### 2.7 Consultations (`7` Endpoints)

Controller: `apps/api/src/modules/consultations/consultations.module.ts` (`ConsultationsController`) | Service: `apps/api/src/modules/consultations/consultations.service.ts` (+ `ConsultationBillingTickerService`)

| Method | Route | Controller File | Service File | Auth | Authorization | Validation Schema | DB / Cache Dependency | Frontend Consumer | Test Coverage | Status | Limitations / Remaining Work |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `POST` | `/api/v1/consultations/:bookingId/start` | `consultations.module.ts` (`start`) | `consultations.service.ts` (`startSession`) | `JwtAuthGuard` | Participant (`userId`/`astrologer.userId`) or `ADMIN` | None | `Booking`, `ConsultationSession`, `BookingStatusHistory`, `Wallet` | `consultation/[id]/page.tsx`, `call/page.tsx` | `booking-wallet.spec.ts`, `consultations-lifecycle.spec.ts` | **Fully implemented** | Resolves `bookingId` or `session.id`, persists real `ratePaisePerMin` (even for free trial), emits `session:state` & `session:tick` to canonical room. *(Scheduled join window gating optional P2.)* |
| `GET` | `/api/v1/consultations/:id` | `consultations.module.ts` (`get`) | `consultations.service.ts` (`getSession`) | `JwtAuthGuard` | Participant or `ADMIN` | None | `ConsultationSession`, `Booking`, `BirthProfile`, `ConsultationMessage`, `Astrologer`, `Wallet` | `consultation/[id]/page.tsx`, `call/page.tsx`, `completed/page.tsx` | `consultations-lifecycle.spec.ts` | **Fully implemented** | Matches both canonical `session.id` and `booking.id` cleanly with IDOR check and live `billing` snapshot. |
| `POST` | `/api/v1/consultations/:id/pause` | `consultations.module.ts` (`pause`) | `consultations.service.ts` (`pauseSession`) | `JwtAuthGuard` | Participant or `ADMIN` | `pauseConsultationSchema` | `ConsultationSession` | `consultation/[id]/page.tsx`, `call/page.tsx` | `consultations-lifecycle.spec.ts`, `consultations-lifecycle.pg.spec.ts` | **Fully implemented** | Atomic `ACTIVE -> PAUSED` transition setting `pausedAt`, rejecting duplicates, emitting `session:state` & `session:tick`. |
| `POST` | `/api/v1/consultations/:id/resume` | `consultations.module.ts` (`resume`) | `consultations.service.ts` (`resumeSession`) | `JwtAuthGuard` | Participant or `ADMIN` | `resumeConsultationSchema` | `ConsultationSession` | `consultation/[id]/page.tsx`, `call/page.tsx` | `consultations-lifecycle.spec.ts`, `consultations-lifecycle.pg.spec.ts` | **Fully implemented** | Atomic `PAUSED -> ACTIVE` transition accumulating `totalPausedSeconds`, clearing `pausedAt`, emitting `session:state` & `session:tick`. |
| `POST` | `/api/v1/consultations/:id/messages` | `consultations.module.ts` (`postMessage`) | `consultations.service.ts` (`saveMessage`) | `JwtAuthGuard` | Participant or `ADMIN` | `postMessageSchema` | `ConsultationSession`, `ConsultationMessage` (`clientMessageId` unique) | `consultation/[id]/page.tsx`, `call/page.tsx` | `consultations-lifecycle.spec.ts`, `consultations-lifecycle.pg.spec.ts` | **Fully implemented** | Resolves `OR: [{ id }, { bookingId }]`, blocks closed sessions, enforces `ASTROLOGER`/`ADMIN` on `REMEDY`/`SYSTEM`, deduplicates `clientMessageId`, broadcasts WS `session:message` to canonical room. |
| `POST` | `/api/v1/consultations/:id/end` | `consultations.module.ts` (`end`) | `consultations.service.ts` (`endSession`) | `JwtAuthGuard` | Participant or `ADMIN` | `endConsultationSchema` | `ConsultationSession`, `Booking`, `BookingStatusHistory`, `Wallet`, `WalletTransaction`, `Astrologer` | `consultation/[id]/page.tsx`, `call/page.tsx` | `booking-wallet.spec.ts`, `consultations-lifecycle.spec.ts`, `consultations-lifecycle.pg.spec.ts` | **Fully implemented** | Atomic CAS completion, excludes paused time, enforces 300s free-trial + `paidContinuationAuthorizedAt`, uses persisted `Booking.holdPaise`, increments `Astrologer.totalConsultations` once, emits `session:end` once. |
| `POST` | `/api/v1/consultations/:id/media-token` | `consultations.module.ts` (`mediaToken`) | `consultations.service.ts` (`issueMediaToken`) | `JwtAuthGuard` | Participant or `ADMIN` | None | `ConsultationSession` (`RtcMediaProvider`) | `consultation/[id]/call/page.tsx` | `api.spec.ts` (unconfigured prod check) | **External provider dependent** | Returns `isConfigured: false, token: null` when RTC vars unset in dev; client A/V SDK not installed yet (tracked separately). |

---

### 2.8 Astrology & Spiritual Services (`10` Endpoints)

Controller: `apps/api/src/modules/astrology/astrology.module.ts` (`AstrologyController`) | Service: `apps/api/src/modules/astrology/astrology.service.ts`

| Method | Route | Controller File | Service File | Auth | Authorization | Validation Schema | DB / Cache Dependency | Frontend Consumer | Test Coverage | Status | Limitations / Remaining Work |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `POST` | `/api/v1/astrology/kundli` | `astrology.module.ts` (`generateKundli`) | `astrology.service.ts` (`generateKundli`) | `@Public()` | Public | `birthDetailsSchema` | `KundliReport` (`userId: null`) | `free-kundli/page.tsx`, `astrologer-panel/page.tsx` | `api.spec.ts`, `packages/utils` (`vedic-engine.test.ts`) | **Partially implemented** | Ephemeris computation is real (`astronomy-engine` + Lahiri), but every public call inserts a permanent orphan `KundliReport` (`userId: null`) creating DB growth/DoS risk. |
| `POST` | `/api/v1/astrology/kundli/saved` | `astrology.module.ts` (`generateSavedKundli`) | `astrology.service.ts` (`generateKundli`) | `JwtAuthGuard` | Owner (`user.sub`) | `birthDetailsSchema` | `KundliReport` | `apps/web/src/app/free-kundli/page.tsx` | None | **Fully implemented** | Real ephemeris calculation + user-scoped persistence; minor: omits optional `birthProfileId` link. |
| `GET` | `/api/v1/astrology/kundli/:id/pdf` | `astrology.module.ts` (`downloadPdf`) | `astrology.service.ts` (`buildKundliPdfBuffer`) | `@Public()` | Public | None | `KundliReport` | `free-kundli/page.tsx`, `dashboard/page.tsx` | None | **Partially implemented** | Generates PDFKit buffer on demand; ignores `ObjectStorageProvider` / `pdfStorageKey`; `@Public()` lacks ownership check for user-saved reports (IDOR if `id` is known). |
| `POST` | `/api/v1/astrology/kundli-matching` | `astrology.module.ts` (`matchKundli`) | `astrology.service.ts` (`matchKundli`) | `@Public()` | Public | `kundliMatchingSchema` | None | `apps/web/src/app/kundli-matching/page.tsx` | `packages/utils` (`vedic-engine.test.ts`) | **Fully implemented** | Stateless 36-Guna Ashtakoot ephemeris computation + Zod validation. Minor: refine Graha Maitri / Yoni matrices. |
| `GET` | `/api/v1/astrology/panchang` | `astrology.module.ts` (`getPanchang`) | `astrology.service.ts` (`getPanchang`) | `@Public()` | Public | None (date regex fallback) | Redis (`panchang:<date>:<loc>`, 3600s) | `apps/web/src/app/panchang/page.tsx` | `packages/utils` (`vedic-engine.test.ts`) | **Partially implemented** | **Bug**: Ignores selected city coordinates/timezone (always uses Varanasi coords); ignores DB `PanchangEntry` table; missing Night Choghadiya & festivals. |
| `GET` | `/api/v1/astrology/horoscope` | `astrology.module.ts` (`getHoroscope`) | `astrology.service.ts` (`getHoroscope`) | `@Public()` | Public | None | `Horoscope` | `page.tsx`, `horoscope/page.tsx` | None | **Partially implemented** | Fallback ignores `period` (`WEEKLY`/`MONTHLY`/`YEARLY`), hardcodes static `84/88/86` scores for all signs, and returns `transitContext` object while frontend expects `string`. |
| `POST` | `/api/v1/astrology/love-compatibility` | `astrology.module.ts` (`loveCompatibility`) | `astrology.service.ts` (`loveCompatibility`) | `@Public()` | Public | `loveCalculatorSchema` | None | `apps/web/src/app/love-calculator/page.tsx` | `packages/utils` (`vedic-engine.test.ts`) | **Fully implemented** | Clean deterministic computation + Zod schema + frontend consumer match. |
| `POST` | `/api/v1/astrology/calculators/:slug` | `astrology.module.ts` (`calculator`) | `astrology.service.ts` (`runCalculator`) | `@Public()` | Public | `birthDetailsSchema` | None | `apps/web/src/app/calculators/page.tsx` | None | **Partially implemented** | Ignores `:slug` completely (returns identical generic chart blob across all 9 UI calculators; lacks Gemstone/Ratna recommendation rules). |
| `POST` | `/api/v1/astrology/tarot` | `astrology.module.ts` (`createTarot`) | `astrology.service.ts` (`createTarotReading`) | `JwtAuthGuard` | Owner (`user.sub`) | `tarotOrderSchema` | `TarotOrder` | `apps/web/src/app/tarot/page.tsx` | None | **Partially implemented** | Deterministic string-length sort over 8 cards; `CELTIC_CROSS` returns 5 cards while UI draws 6; hardcodes `amountPaise: 0`; missing `GET /astrology/tarot` (`tarot/page.tsx` uses `localStorage`). |
| `POST` | `/api/v1/astrology/pooja` | `astrology.module.ts` (`createPooja`) | `astrology.service.ts` (`createPoojaOrder`) | `JwtAuthGuard` | Owner (`user.sub`) | `poojaOrderSchema` | `Service`, `PoojaOrder`, `Wallet`, `WalletTransaction` | `apps/web/src/app/pooja/page.tsx` | `schema-migration.spec.ts`, `wallet-payments.spec.ts`, `wallet-payments.pg.spec.ts` | **Partially implemented** | Maintenance blocks new wallet debits. Phase 2B.2 persists and enforces `PoojaOrder.idempotencyKey`, rejects parameter mismatch (`409`), rolls back debit atomically, and aligns `navagraha-shanti-pooja` fallback price (`310000`). **Remaining**: `GET /astrology/pooja` history route (`pooja/page.tsx` still reads `localStorage` order list). |

---

### 2.9 Reviews (`2` Endpoints)

Controller `ReviewsController` delegates to `ReviewsService`.

| Method | Route | Controller File | Service File | Auth | Authorization | Validation Schema | DB / Cache Dependency | Frontend Consumer | Test Coverage | Status | Limitations / Remaining Work |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `GET` | `/api/v1/reviews` | `ReviewsController` | `ReviewsService.listPublic` | Public | Public | `publicReviewsQuerySchema` | Review, booking, session | Home, profile, reviews | HTTP, PG, Playwright | **Fully implemented** | Filtered pages and complete rating statistics in `meta.summary`. |
| `POST` | `/api/v1/reviews` | `ReviewsController` | `ReviewsService.create` | JWT | CUSTOMER | `createReviewSchema` | Review, booking, session, notification | Reviews and completed consultation | HTTP, PG, Playwright | **Fully implemented** | One per completed booking, pending approval. Low ratings alert admins. |

---

### 2.10 Astrologer Panel (`9` Endpoints)

Controller: `apps/api/src/modules/astrologer-panel/astrologer-panel.module.ts` (`AstrologerPanelController`, inline Prisma)

| Method | Route | Controller File | Service File | Auth | Authorization | Validation Schema | DB / Cache Dependency | Frontend Consumer | Test Coverage | Status | Limitations / Remaining Work |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `GET` | `/api/v1/astrologer-panel/overview` | `AstrologerPanelController` | `overview` | JWT | ASTROLOGER or ADMIN | None | PostgreSQL | web/astrologer-panel | Operations and lifecycle suites | **Fully implemented** | Profile, shifts and counts. Unlinked admins have read-only access. |
| `PATCH` | `/api/v1/astrologer-panel/status` | `AstrologerPanelController` | `toggleOnline` | JWT | ASTROLOGER or ADMIN | updateAstrologerStatusSchema | PostgreSQL | web/astrologer-panel | Operations and lifecycle suites | **Fully implemented** | Linked profile only. |
| `PATCH` | `/api/v1/astrologer-panel/availability` | `AstrologerPanelController` | `AvailabilityService` | JWT | ASTROLOGER or ADMIN | updateAvailabilitySchema | PostgreSQL | web/astrologer-panel | Operations and lifecycle suites | **Fully implemented** | Linked shifts validated in IST. |
| `POST` | `/api/v1/astrologer-panel/sessions/:sessionId/remedies` | `AstrologerPanelController` | `prescribeRemedies` | JWT | ASTROLOGER or ADMIN | prescribeRemediesSchema | PostgreSQL | web/astrologer-panel | Operations and lifecycle suites | **Fully implemented** | Requires matching ownership. Emits after commit. |
| `GET` | `/api/v1/astrologer-panel/bookings` | `AstrologerPanelController` | `queue` | JWT | ASTROLOGER or ADMIN | astrologerQueueQuerySchema | PostgreSQL | web/astrologer-panel | Operations and lifecycle suites | **Fully implemented** | Search, filters, stable pages and snapshot counts. |
| `PATCH` | `/api/v1/astrologer-panel/profile` | `AstrologerPanelController` | `profile` | JWT | ASTROLOGER or ADMIN | updateAstrologerProfileSchema | PostgreSQL | web/astrologer-panel | Operations and lifecycle suites | **Fully implemented** | Rate changes affect future contracts. |
| `PATCH` | `/api/v1/astrologer-panel/bookings/:id/status` | `AstrologerPanelController` | `ConsultationsService` | JWT | ASTROLOGER or ADMIN | astrologerUpdateBookingStatusSchema | PostgreSQL | web/astrologer-panel | Operations and lifecycle suites | **Fully implemented** | Guarded start, settlement or no-show. |
| `GET` | `/api/v1/astrologer-panel/payouts` | `AstrologerPanelController` | `PayoutsService.list` | JWT | ASTROLOGER or ADMIN | astrologerPayoutQuerySchema | PostgreSQL | web/astrologer-panel | Operations and lifecycle suites | **Fully implemented** | Lifetime earnings and paged history. |
| `POST` | `/api/v1/astrologer-panel/payouts` | `AstrologerPanelController` | `PayoutsService.request` | JWT | ASTROLOGER or ADMIN | createPayoutRequestSchema | PostgreSQL | web/astrologer-panel | Operations and lifecycle suites | **Fully implemented** | Idempotent net reservation under lock. |

---

### 2.11 Admin Portal (`20` Endpoints)

Controllers `AdminController`, `AdminCustomersController`, `AdminAstrologersController`, `AdminServicesController`, `AdminBookingsController`, `AdminReviewsController`, `AdminPayoutsController` and `AdminSettingsController` enforce the ADMIN role.

| Method | Route | Controller File | Service File | Auth | Authorization | Validation Schema | DB / Cache Dependency | Frontend Consumer | Test Coverage | Status | Limitations / Remaining Work |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `GET` | `/api/v1/admin/analytics` | `admin.module.ts` (`getAnalytics`) | Inline Prisma | `JwtAuthGuard` | `@Roles(ADMIN)` | None | `User`, `Booking`, `Payment`, `Refund`, `AdminAuditLog` | `admin/page.tsx`, `admin/reports/page.tsx`, `admin/audit-logs/page.tsx` | `api.spec.ts` (403/200 RBAC) | **Partially implemented** | Missing time-series revenue arrays, format mix counts, open tickets, active sessions (admin UI renders fake chart bars/series locally). |
| `GET` | `/api/v1/admin/customers` | `admin.module.ts` (`listCustomers`) | Inline Prisma | `JwtAuthGuard` | `@Roles(ADMIN)` | Query `page`, `limit` (`normalizePagination`) | `User`, `Role`, `Wallet` | `admin/customers/page.tsx`, `admin/wallets/page.tsx` | None | **Partially implemented** | Missing server-side `search`, `role`, and `status` (`isActive`) filters (`admin/customers` filters current page only). |
| `PATCH` | `/api/v1/admin/customers/:id/status` | AdminCustomersController | CustomerGovernanceService | JWT | ADMIN | resourceIdSchema, updateCustomerStatusSchema | User, UserSession, AdminAuditLog, Redis | admin/customers | Unit, HTTP, PostgreSQL, Redis, Socket.IO, Playwright | **Fully implemented** | Customer targets only. 30 requests per minute. Reactivation requires sign-in. |
| `PATCH` | `/api/v1/admin/astrologers/:id` | AdminAstrologersController | AstrologerGovernanceService | JWT | ADMIN | resourceIdSchema, adminUpdateAstrologerSchema | Astrologer, AdminAuditLog, Redis | admin/astrologers | Unit, HTTP, PostgreSQL, Redis, Playwright | **Fully implemented** | Supports CUID, `primary` and slug. 30 req/min. `FOR UPDATE` row lock, atomic diff audit (`ASTROLOGER_UPDATED`), post-commit cache invalidation. |
| `GET` | `/api/v1/admin/bookings` | `AdminBookingsController` | `BookingGovernanceService` | JWT | `@Roles(ADMIN)` | `adminBookingsQuerySchema` | `Booking`, `User`, `Service`, `Astrologer`, `ConsultationSession` | `admin/bookings`, `admin/consultations`, `admin/reports` | `booking-governance.spec.ts`, `booking-governance.pg.spec.ts`, `booking-governance.spec.ts` (E2E) | **Fully implemented** | Server-side pagination, `status`, `format`, `search` (`bookingCode`, `topic`, `user`), IST `from`/`to` date range, deterministic sort, 120 req/min. |
| `PATCH` | `/api/v1/admin/bookings/:id/status` | `AdminBookingsController` | `BookingGovernanceService` | JWT | `@Roles(ADMIN)` | `bookingIdentifierSchema`, `adminBookingStatusSchema` | `Booking`, `BookingSlot`, `BookingStatusHistory`, `ConsultationSession`, `Wallet`, `WalletTransaction`, `Notification`, `AdminAuditLog` | `admin/bookings/page.tsx` | `booking-governance.spec.ts`, `booking-governance.pg.spec.ts`, `booking-governance.spec.ts` (E2E) | **Fully implemented** | 30 req/min. Enforces full transition matrix (Rule #1 active hold/free-trial check, Rule #2 started-session check, Rule #3 `IN_PROGRESS -> CANCELLED` blocked), single `$transaction`, idempotent retries, atomic audit + deduplicated notification. |
| `GET` | `/api/v1/admin/payments` | `admin.module.ts` (`listPayments`) | Inline Prisma | `JwtAuthGuard` | `@Roles(ADMIN)` | None | `Payment`, `User`, `Refund` | `admin/payments/page.tsx`, `admin/refunds/page.tsx` | None | **Partially implemented** | Hardcoded `take: 50`; missing pagination (`page`, `limit`), `status`, and `search` filters. |
| `GET` | `/api/v1/admin/refunds` | `admin.module.ts` (`listRefunds`) | Inline Prisma | `JwtAuthGuard` | `@Roles(ADMIN)` | `adminRefundsQuerySchema` | `Refund`, `Payment`, `User` | `admin/refunds/page.tsx` | `wallet-payments.spec.ts`, `wallet-payments.pg.spec.ts` | **Fully implemented** | Server-paginated & filtered by `status`, `paymentId`, and `refundTarget`. |
| `POST` | `/api/v1/admin/refunds` | `admin.module.ts` (`processRefund`) | Inline Prisma + `PaymentGatewayProvider` | `JwtAuthGuard` | `@Roles(ADMIN)` | `processRefundSchema` | `Payment` (locked), `Refund`, `Wallet`, `WalletTransaction`, `AdminAuditLog` | `admin/refunds/page.tsx` | `booking-wallet.spec.ts`, `wallet-payments.spec.ts`, `wallet-payments.pg.spec.ts` | **Partially implemented** *(WALLET implemented; `SOURCE_GATEWAY` awaiting live Razorpay keys)* | Supports `RefundTarget.WALLET` & `SOURCE_GATEWAY` (`POST /v1/payments/:id/refund` pending/processed/failed without wallet double-credit) + `Refund.idempotencyKey` + `beforeJson`; `ipAddress` logging & live Razorpay test remain. |
| `GET` | `/api/v1/admin/services` | AdminServicesController | ServiceCatalogService | JWT | ADMIN | adminServicesQuerySchema | Service | admin/services | Unit, HTTP, PostgreSQL, Redis, Playwright | **Fully implemented** | Active and inactive non-deleted records, server filters (`category`, `isActive`, `search`), pagination, deterministic sort, 120 req/min. |
| `POST` | `/api/v1/admin/services` | `admin.module.ts` (`upsertService`) | ServiceCatalogService | `JwtAuthGuard` | `@Roles(ADMIN)` | `upsertServiceSchema` | `Service`, `AdminAuditLog`, Redis | `admin/services/page.tsx` | Unit, HTTP, PostgreSQL, Redis, Playwright | **Fully implemented** | `FOR UPDATE` row lock, preserves `isActive` on edit, `409 SERVICE_SLUG_CONFLICT`, atomic diff audit (`SERVICE_UPSERTED`), post-commit Redis invalidation (`all` + prev/next category). |
| `PATCH` | `/api/v1/admin/services/:id/toggle` | `admin.module.ts` (`toggleService`) | ServiceCatalogService | `JwtAuthGuard` | `@Roles(ADMIN)` | `resourceIdSchema` | `Service`, `AdminAuditLog`, Redis | `admin/services/page.tsx` | Unit, HTTP, PostgreSQL, Redis, Playwright | **Fully implemented** | `FOR UPDATE` lock, rejects soft-deleted (`404`), atomic audit (`SERVICE_TOGGLED`), post-commit Redis invalidation; disabled items stay visible in Admin. |
| `GET` | `/api/v1/admin/reviews` | `AdminReviewsController` | `ReviewsService.listAdmin` | JWT | ADMIN | `adminReviewsQuerySchema` | Review, user, booking, session | Admin reviews | HTTP, PG, Playwright | **Fully implemented** | Includes flagged and hidden feedback and queue-wide statistics. |
| `PATCH` | `/api/v1/admin/reviews/:id/moderation` | `AdminReviewsController` | `ReviewsService.moderate` | JWT | ADMIN | `moderateReviewSchema` | Review, booking, astrologer, audit log | Admin reviews | HTTP, PG, Playwright | **Fully implemented** | Transactional decisions, stale version conflicts and profile rating updates. |
| `GET` | `/api/v1/admin/settings` | AdminSettingsController | PlatformService.getSettings | JWT | ADMIN | None | PlatformSetting | Admin settings | API, Playwright | **Fully implemented** | Singleton summary. |
| `PATCH` | `/api/v1/admin/settings` | AdminSettingsController | PlatformService.update | JWT | ADMIN | patchPlatformSettingsSchema | PlatformSetting, AdminAuditLog, Redis | Admin settings | API, PostgreSQL, Playwright | **Fully implemented** | Requires expectedUpdatedAt. |
| `GET` | `/api/v1/admin/payouts` | `AdminPayoutsController` | `PayoutsService.list` | JWT | ADMIN | adminPayoutsQuerySchema | PostgreSQL | admin/payouts | Operations and lifecycle suites | **Fully implemented** | Paged settlement queue. |
| `PATCH` | `/api/v1/admin/payouts/:id` | `AdminPayoutsController` | `PayoutsService.decide` | JWT | ADMIN | updatePayoutStatusSchema | PostgreSQL | admin/payouts | Operations and lifecycle suites | **Fully implemented** | Record verified manual transfer or release reservation with reason. |
| `GET` | `/api/v1/admin/tickets` | `admin.module.ts` (`listTickets`) | `support.service.ts` (`listAdminTickets`) | `JwtAuthGuard` | `@Roles(ADMIN)` | `adminTicketFilterSchema` | `SupportTicket`, `User` | `admin/tickets/page.tsx` | `support-tickets.spec.ts`, `support-tickets.pg.spec.ts` | **Fully implemented** | Paginated descending list with `status`, `category`, and multi-field `search`. |
| `PATCH` | `/api/v1/admin/tickets/:id` | `admin.module.ts` (`updateTicket`) | `support.service.ts` (`updateAdminTicket`) | `JwtAuthGuard` | `@Roles(ADMIN)` | `updateSupportTicketSchema` | `SupportTicket` (CAS), `AdminAuditLog`, `Notification` | `admin/tickets/page.tsx` | `support-tickets.spec.ts`, `support-tickets.pg.spec.ts` | **Fully implemented** *(Email/SMS deferred)* | Enforces workflow transitions, reply required on resolve, `409` concurrency lock, atomic audit log & in-app `Notification`. |

---

### 2.12 Customer Support (`2` Endpoints)

Controller: `apps/api/src/modules/support/support.controller.ts` (`SupportController`) | Service: `apps/api/src/modules/support/support.service.ts` (`SupportService`)

| Method | Route | Controller File | Service File | Auth | Authorization | Validation Schema | DB / Cache Dependency | Frontend Consumer | Test Coverage | Status | Limitations / Remaining Work |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `POST` | `/api/v1/support/tickets` | `support.controller.ts` (`createTicket`) | `support.service.ts` (`createTicket`) | `JwtAuthGuard` | Authenticated owner (`user.sub`) | `createSupportTicketSchema` | `SupportTicket`, `Booking`, `PoojaOrder` | `apps/web/src/app/help/page.tsx` | `support-tickets.spec.ts`, `support-tickets.pg.spec.ts` | **Fully implemented** | Strict `bookingRef` ownership (`403`/`404`), HTML/script sanitization, collision-free `TKT-...`, `@Throttle` (`10/10m`). |
| `GET` | `/api/v1/support/tickets` | `support.controller.ts` (`listTickets`) | `support.service.ts` (`listCustomerTickets`) | `JwtAuthGuard` | Owner (`user.sub`) | `supportTicketQuerySchema` | `SupportTicket` | `apps/web/src/app/help/page.tsx` | `support-tickets.spec.ts`, `support-tickets.pg.spec.ts` | **Fully implemented** | Cross-customer isolated, paginated descending, omits internal `resolvedBy` actor ID. |

---

### 2.13 Platform (`1` Endpoint)

| Method | Route | Controller | Service | Auth | Authorization | Validation | DB / Cache | Consumer | Tests | Status | Limitations |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `GET` | `/api/v1/platform/config` | PlatformController | PlatformService.publicConfig | Public | Public | None | PostgreSQL and Redis | PlatformProvider | HTTP, Redis and Playwright | **Fully implemented** | Public policy only. |

## 3. WebSocket Gateway Inventory (`apps/api/src/websocket/consultations.gateway.ts`)

Namespace: `/consultations` | The gateway validates bearer and cookie JWTs at connection, on every incoming event and before protected room delivery. A suspended customer receives `session:error` with `ACCOUNT_DISABLED` and disconnects.

| Event Name | Direction | Payload | Auth & Room Check | Backend Action | Frontend Consumer | Status | Limitations / Remaining Work |
|---|---|---|---|---|---|---|---|
| `session:join` | Client -> Server | `{ sessionId }` | Verified JWT (`AuthSessionValidatorService`); calls `getSession` | Joins canonical Socket.IO room `session.id`, emits `session:presence`, `session:state`, and initial `session:tick` or `session:end` replay | `consultation/[id]/page.tsx`, `call/page.tsx` | **Fully implemented** | Resolves both `session.id` & `bookingId` into canonical room `session.id`. |
| `session:message` | Client -> Server | `{ sessionId, content, messageType?, clientMessageId? }` | Verified JWT; validated via `postMessageSchema`; calls `saveMessage` | Persists `ConsultationMessage` (deduped by `clientMessageId`), enforces `ASTROLOGER`/`ADMIN` on `REMEDY`/`SYSTEM`, broadcasts to canonical room | `consultation/[id]/page.tsx`, `call/page.tsx` | **Fully implemented** | Works seamlessly for both WS and REST callers on canonical room `session.id`. |
| `session:typing` | Client -> Server | `{ sessionId, isTyping }` | Resolves canonical room `session.id` | Broadcasts `session:typing` to other peers in canonical room | `consultation/[id]/page.tsx` | **Fully implemented** | Live session validation and canonical room membership are required. |
| `session:reconnect` | Client -> Server | `{ sessionId }` | Verified JWT; calls `getSession` | Re-joins canonical room `session.id`, emits `session:state` and `session:end` replay (if completed) or `session:tick` | `consultation/[id]/page.tsx`, `call/page.tsx` | **Fully implemented** | Emitted automatically on Socket.IO reconnect (`hasConnectedOnceRef`). |
| `session:authorize_paid` | Client -> Server | `{ sessionId }` | Verified customer/admin | Persists `paidContinuationAuthorizedAt` when `availableBalancePaise >= ratePaisePerMin`; emits updated `session:state` & `session:tick` | `consultation/[id]/page.tsx` | **Fully implemented** | Prevents unexpected billing after 300s free-trial expiry. |
| `session:tick` | Server -> Room | `ConsultationSessionTickEvent` | Emitted under distributed Redis lock (`tryAcquireLock`) | Emits server-authoritative elapsed/paused/billed/balance telemetry every 5s and auto-ends on trial limit (`FREE_TRIAL_LIMIT_REACHED`) or low funds (`INSUFFICIENT_BALANCE_AUTO_END`) | `consultation/[id]/page.tsx`, `call/page.tsx` | **Fully implemented** | Protected across instances by Redis lock (`consult:tick:lock:<sessionId>`). |
| `session:end` | Server -> Room | `ConsultationSessionEndEvent` | Emitted atomically once inside `endSession` CAS transition | Notifies connected peers of final settled totals + replayed on completed reconnect | `consultation/[id]/page.tsx`, `call/page.tsx` | **Fully implemented** | Both customer & astrologer redirect cleanly to `/consultation/${sessionId}/completed`. |

---

## 4. Remaining Missing REST Endpoints (`17` Endpoints)

Implemented additions are crossed out below and listed in section 2.

1. ~~`GET /api/v1/platform/config`~~ (Implemented in Phase 2C.4A.)
2. `PATCH /api/v1/users/me/notifications/read-all` — Mark all authenticated user notifications as read.
3. ~~`GET /api/v1/wallet/auto-recharge`~~ *(Implemented in Phase 2B.2 — see Section 2.6).*
4. ~~`PUT /api/v1/wallet/auto-recharge`~~ *(Implemented in Phase 2B.2 — see Section 2.6).*
5. ~~`POST /api/v1/support/tickets`~~ *(Implemented in Phase 2C.1 — see Section 2.12).*
6. ~~`GET /api/v1/support/tickets`~~ *(Implemented in Phase 2C.1 — see Section 2.12).*
7. ~~`GET /api/v1/admin/tickets`~~ *(Implemented in Phase 2C.1 — see Section 2.11).*
8. ~~`PATCH /api/v1/admin/tickets/:id`~~ *(Implemented in Phase 2C.1 — see Section 2.11).*
9. `GET /api/v1/astrology/kundli/:id` — Fetch single saved Kundli report JSON by ID (owner-scoped).
10. `GET /api/v1/astrology/tarot` — List authenticated user's Tarot reading history.
11. `GET /api/v1/astrology/pooja` — List authenticated user's Pooja Sankalp orders.
12. `POST /api/v1/astrology/dossiers` — Order paid personalized Vedic Dossier (`DOSSIER` category; `DossierOrder` added locally in Phase 2A.1 schema).
13. `GET /api/v1/astrology/dossiers` — List authenticated user's Dossier orders.
14. ~~`POST /api/v1/consultations/:id/pause`~~ *(Implemented in Phase 2B.3 — see Section 2.7).*
15. ~~`POST /api/v1/consultations/:id/resume`~~ *(Implemented in Phase 2B.3 — see Section 2.7).*
16. ~~`GET /api/v1/astrologer-panel/bookings`~~ (Implemented in Phase 2C.3.)
17. ~~`PATCH /api/v1/astrologer-panel/profile`~~ (Implemented in Phase 2C.3.)
18. ~~`PATCH /api/v1/astrologer-panel/bookings/:id/status`~~ (Implemented in Phase 2C.3.)
19. ~~`GET /api/v1/astrologer-panel/payouts`~~ (Implemented in Phase 2C.3.)
20. ~~`POST /api/v1/astrologer-panel/payouts`~~ (Implemented in Phase 2C.3.)
21. ~~`PATCH /api/v1/admin/customers/:id/status`~~ (Implemented in Phase 2C.4B.)
22. ~~`PATCH /api/v1/admin/astrologers/:id`~~ *(Implemented in Phase 2C.4C — see Section 2.11.)*
23. ~~`GET /api/v1/admin/services`~~ *(Implemented in Phase 2C.5 — see Section 2.11.)*
24. ~~`PATCH /api/v1/admin/bookings/:id/status`~~ *(Implemented in Phase 2C.6 — see Section 2.11.)*
25. `GET /api/v1/admin/consultations` — List consultation sessions with telemetry & moderator flags.
26. `POST /api/v1/admin/consultations/:id/force-end` — Force-close stuck/flagged live session with atomic settlement.
27. `PATCH /api/v1/admin/consultations/:id/moderation` — Attach moderator note & safety flag to session (`isFlagged`/`moderatorNote` added locally in Phase 2A.1 schema).
28. `POST /api/v1/admin/wallets/:userId/adjust` — Atomic `ADMIN_ADJUSTMENT` credit or debit.
29. `GET /api/v1/admin/wallets/adjustments` — Paginated `ADMIN_ADJUSTMENT` ledger history.
30. ~~`GET /api/v1/admin/refunds`~~ *(Implemented in Phase 2B.2 — see Section 2.11).*
31. ~~`GET /api/v1/admin/reviews`~~ (Implemented in Phase 2C.2, section 2.11.)
32. ~~`PATCH /api/v1/admin/reviews/:id/moderation`~~ (Implemented in Phase 2C.2, section 2.11.)
33. `GET /api/v1/admin/notifications/broadcasts` — List platform notification broadcasts (`NotificationBroadcast` added locally in Phase 2A.1 schema).
34. `POST /api/v1/admin/notifications/broadcast` — Dispatch broadcast to `ALL` / `SEEKERS` / `ASTROLOGER`.
35. `GET /api/v1/admin/audit-logs` — Paginated & searchable `AdminAuditLog` explorer.
36. ~~`GET /api/v1/admin/settings`~~ (Implemented in Phase 2C.4A.)
37. ~~`PATCH /api/v1/admin/settings`~~ (Implemented in Phase 2C.4A.)
38. `GET /api/v1/admin/reports/export` — Export financial reconciliation CSV report.
39. ~~`GET /api/v1/admin/payouts`~~ (Implemented in Phase 2C.3.)
40. ~~`PATCH /api/v1/admin/payouts/:id`~~ (Implemented in Phase 2C.3.)
41. `GET /api/v1/admin/pooja-orders` — List customer Pooja Sankalp orders for Kashi operations.
42. `PATCH /api/v1/admin/pooja-orders/:id` — Update Pooja livestream URL, status, and Prasad courier tracking.
