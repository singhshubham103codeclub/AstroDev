# AstroDev — Backend Implementation, Database, Integration & Security Audit Plan

> **Phase 2 Master Plan** | Audited Date: 2026-12-07 | Strict Audit Mode (zero code/schema edits performed during audit)

---

## 1. Database & Prisma Audit (`apps/api/prisma/schema.prisma`)

### 1.1 Existing Schema Assessment
The current Prisma schema (`apps/api/prisma/schema.prisma`) defines **26 models** matching `docs/DATABASE.md`:
`Role`, `User`, `UserSession`, `OtpVerification`, `Astrologer`, `AstrologerAvailability`, `Service`, `BookingSlot`, `Booking`, `BookingStatusHistory`, `ConsultationSession`, `ConsultationMessage`, `Wallet`, `WalletTransaction`, `Payment`, `PaymentWebhookEvent`, `Refund`, `BirthProfile`, `KundliReport`, `Horoscope`, `PanchangEntry`, `TarotOrder`, `PoojaOrder`, `Review`, `Notification`, `AdminAuditLog`.

`prisma validate` passes cleanly, **however** six structural gaps prevent production deployment and full frontend parity:

### 1.2 Critical Migration Gap
- **`apps/api/prisma/migrations/` does NOT exist.** CI currently runs `bunx prisma db push --skip-generate`, whereas `apps/api/package.json` `"db:migrate": "prisma migrate deploy"` requires checked-in SQL migrations. Production deployments cannot rely on `db push`.

### 1.3 Missing Models (7 Required)

| Model (Table) | Required By | Key Fields & Relations | Constraints & Indexes |
|---|---|---|---|
| `AutoRechargeConfig` (`auto_recharge_configs`) | `apps/web/src/app/wallet/page.tsx` | `id`, `userId` (1:1 `User`), `enabled`, `thresholdPaise`, `topupPaise`, `paymentMethod` | `@unique([userId])` |
| `SupportTicket` (`support_tickets`) | `apps/web/src/app/help/page.tsx`, `apps/admin/src/app/tickets/page.tsx` | `id`, `ticketCode`, `userId?` (`User`), `fullName`, `mobile`, `category`, `bookingRef?`, `bookingId?`, `message`, `status` (`TicketStatus`), `adminReply?`, `resolvedBy?`, `resolvedAt?` | `@unique([ticketCode])`, `@@index([userId, createdAt])`, `@@index([status, createdAt])` |
| `AstrologerPayout` (`astrologer_payouts`) | `apps/web/src/app/astrologer-panel/page.tsx` | `id`, `payoutCode`, `astrologerId` (`Astrologer`), `amountPaise`, `commissionPaise`, `netAmountPaise`, `bankLabel`, `status` (`PayoutStatus`), `gatewayReference?`, `failureReason?`, `idempotencyKey?`, `processedBy?`, `processedAt?` | `@unique([payoutCode])`, `@unique([idempotencyKey])`, `@@index([astrologerId, status, createdAt])` |
| `PlatformSetting` (`platform_settings`) | `apps/admin/src/app/settings/page.tsx`, runtime config | `id` (`"global"`), `platformCommissionPercent`, `gstPercent`, `minRechargeInr`, `freeTrialEnabled`, `maintenanceBanner`, `maintenanceMode`, `updatedBy?` | Single-row config table |
| `NotificationBroadcast` (`notification_broadcasts`) | `apps/admin/src/app/notifications/page.tsx` | `id`, `broadcastCode`, `title`, `body`, `audience`, `channel`, `recipientCount`, `status`, `createdBy` (`User`), `sentAt` | `@unique([broadcastCode])`, `@@index([createdAt])` |
| `DossierOrder` (`dossier_orders`) | `apps/web/src/app/services/page.tsx` (`DOSSIER` category) | `id`, `orderCode`, `userId` (`User`), `serviceId` (`Service`), `birthProfileId?` (`BirthProfile`), `subjectName`, `birthSnapshot` (`Json`), `status`, `amountPaise`, `pdfStorageKey?`, `idempotencyKey?`, `deliveredAt?` | `@unique([orderCode])`, `@unique([idempotencyKey])`, `@@index([userId, createdAt])` |
| `PromoCode` (`promo_codes`) | `apps/web/src/app/wallet/page.tsx` (replaces hardcoded promos) | `id`, `code`, `minAmountPaise`, `bonusType`, `bonusValue`, `maxBonusPaise`, `isActive`, `validUntil?`, `maxRedemptions?` | `@unique([code])`, `@@index([isActive, validUntil])` |

### 1.4 Missing Fields, Constraints & Indexes on Existing Models

| Model | Missing Elements & Rationale |
|---|---|
| `Astrologer` | Add `verifiedStatus String @default("VERIFIED")` (`VERIFIED \| REVIEW`, used by `apps/admin/src/app/astrologers`). |
| `Booking` | Add `holdPaise Int @default(0)` (decouples cancellation release & settlement from mutable astrologer rate). |
| `BookingSlot` | **Critical Anti-Double-Booking Constraint**: `@@unique([astrologerId, slotStartUtc])` only guards identical start timestamps, NOT overlapping ranges (`10:00–10:30` vs `10:15–10:45`). Add raw SQL migration: `CREATE EXTENSION IF NOT EXISTS btree_gist;` and `ALTER TABLE booking_slots ADD CONSTRAINT booking_slots_no_overlap EXCLUDE USING gist (astrologer_id WITH =, tstzrange(slot_start_utc, slot_end_utc, '[)') WITH &&) WHERE (is_reserved = true);`. |
| `ConsultationSession` | Add `pausedAt DateTime?`, `totalPausedSeconds Int @default(0)`, `freeTrialSeconds Int @default(0)`, `isFlagged Boolean @default(false)`, `moderatorNote String?`. |
| `Wallet` | Add SQL `CHECK` constraints via migration: `CHECK (balance_paise >= 0 AND locked_paise >= 0 AND balance_paise >= locked_paise)`. |
| `WalletTransactionType` | Add `DOSSIER_DEBIT` and `BOOKING_RELEASE` (avoid overloading `BOOKING_HOLD` with `amountPaise: 0` on cancellations). |
| `Refund` | Add `idempotencyKey String? @unique`, `refundTarget String @default("WALLET")` (`WALLET \| SOURCE_GATEWAY`). |
| `PoojaOrder` | Add `orderCode String @unique`, `idempotencyKey String? @unique`, `livestreamUrl String?`, `prasadTrackingId String?`, `deliveryAddress String?`. |
| `Review` | Add `moderationStatus String @default("VISIBLE")` (`VISIBLE \| FLAGGED \| HIDDEN`), `format ConsultationFormat?`, `moderatedBy String?`, `moderatedAt DateTime?`, and `@@unique([userId, bookingId])` (PostgreSQL allows multiple NULLs when `bookingId` is omitted). |
| `Notification` | Add `broadcastId String?` (`NotificationBroadcast` optional FK) and `@@index([userId, createdAt])`. |
| `AdminAuditLog` | Add `@@index([action, createdAt])`. |

---

## 2. External Production Integration Audit (Task 6)

No development fallback adapter is classified as production-ready. Current status per domain:

| Domain | Interface & Implementation (`apps/api/src/integrations/`) | Current Real Status | Development Fallback Behavior | Remaining Production Requirements |
|---|---|---|---|---|
| **Payment Gateway** | `PaymentGatewayProvider` / `HmacPaymentGatewayAdapter` | **Partial (Razorpay Order API only)** | Local synthetic `order_sandbox_*` + static `'astrodev-sandbox-secret'` HMAC when `ALLOW_DEV_SANDBOX_GATEWAY=true` in non-prod | (1) Align webhook payload parser to native Razorpay (`x-razorpay-event-id`, `payload.payment.entity`) & Stripe formats; (2) Call Razorpay `GET /v1/payments/:id` during `/verify` to confirm capture & amount; (3) Implement Razorpay `POST /v1/payments/:id/refund` in `AdminController.processRefund`; (4) Wire Razorpay Checkout JS SDK in `apps/web` (`wallet`, `consultation/[id]`). |
| **SMS & OTP** | `SmsOtpProvider` / `ConsoleSmsOtpAdapter` | **Partial (MSG91 API scaffold without DLT template)** | Logs OTP to stdout & returns `devOtpPreview` in non-prod | Add India DLT `template_id` parameter for MSG91 (mandatory for Indian transactional SMS delivery), add Twilio/AWS SNS fallback if needed, add per-identifier throttling, and verify live credentials (`SMS_API_KEY`, `SMS_SENDER_ID`, `SMS_DLT_TEMPLATE_ID`). |
| **Email** | `EmailProvider` / `ConsoleEmailAdapter` | **Partial (Resend API only)** | Logs subject/recipient to stdout in non-prod | `.env.example` lists `EMAIL_PROVIDER=smtp` + `SMTP_HOST/PORT/USER/PASS`, **but `ConsoleEmailAdapter` ONLY supports `resend` via `EMAIL_API_KEY` and ignores all `SMTP_*` variables!** Add `nodemailer` SMTP transport or align `.env.example` to `resend`/SES, plus HTML templates for bookings, refunds, tickets, and broadcasts. |
| **Audio / Video RTC** | `RtcMediaProvider` / `RtcMediaAdapter` | **Scaffold / Unconfigured** | Returns `{ isConfigured: false, token: null, wsUrl: null }` in non-prod; fails `503` in prod | Custom manual HS256 JWT in `RtcMediaAdapter` is untested against LiveKit/Agora; install official `livekit-server-sdk` (or Agora token builder), implement room creation/end webhook hooks, and integrate `@livekit/components-react` / `livekit-client` in `apps/web/src/app/consultation/[id]/call/page.tsx` (currently shows static PNG for remote stream). |
| **Astrology Engine** | `packages/utils/src/vedic-engine.ts` (`astronomy-engine`) | **Real local ephemeris math** | Deterministic VSOP87/ELP2000 + Lahiri Ayanamsa calculations run locally | Fix `AstrologyService.getPanchang` to forward selected city lat/lon/tz instead of Varanasi defaults; refine `Graha Maitri`/`Yoni` Ashtakoot tables; differentiate `horoscope` by `period` & sign; implement per-slug logic in `calculators/:slug`. |
| **Object Storage** | `ObjectStorageProvider` / `LocalDiskStorageAdapter` | **Development local disk only** | Writes to `<cwd>/storage/` on local filesystem; fails `getMode() === 'unconfigured'` in production! | **S3/R2 transport is completely unimplemented!** `LocalDiskStorageAdapter` ignores `S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`, and `AstrologyService.buildKundliPdfBuffer` never calls `OBJECT_STORAGE_PROVIDER` or populates `pdfStorageKey`. Implement `@aws-sdk/client-s3` adapter + signed URLs/streaming. |
| **Redis Caching** | `RedisService` (`apps/api/src/database/redis.service.ts`) | **Real `ioredis` wrapper (fail-open)** | Skips cleanly when `SKIP_REDIS_CONNECT=true` or offline | Add `del()` / pattern invalidation methods; invalidate `services:list:*` on Admin service updates; cache `platform:config` and `astrologer:primary`; add Redis session/user revocation keys; switch `ThrottlerModule` and Socket.IO to Redis adapters for multi-replica scaling. |
| **BullMQ Background Jobs** | `JobsService` (`apps/api/src/jobs/jobs.module.ts`) & `apps/worker/src/main.ts` | **Scaffold / Logging Stub Only** | `JobsService` enqueues to `astrodev-notifications` & `astrodev-reconciliation` | **`apps/worker/src/main.ts` has NO Prisma or Integration dependencies and ONLY prints `console.log`!** Must wire Prisma + Email/SMS/Payment providers in `apps/worker` to actually dispatch notifications, reconcile gateway payments, generate/upload dossier PDFs, and run consultation heartbeat sweepers. |

---

## 3. Security & Performance Audit Findings (Task 7)

### 3.1 Prioritized Security Findings

| Severity | Finding | File & Location | Impact | Required Fix |
|---|---|---|---|---|
| **CRITICAL** | **IDOR on `birthProfileId` in `createBooking`** | `apps/api/src/modules/bookings/bookings.service.ts:186-205` | Any authenticated attacker can attach another customer's `BirthProfile` ID and read victim birth date/time/coordinates inside `getSession`. | Query `birthProfile.findFirst({ where: { id: birthProfileId, userId, deletedAt: null } })`; throw `404`/`403` if absent. |
| **CRITICAL** | **Concurrent Overlapping-Slot Double Booking under `READ COMMITTED`** | `apps/api/src/modules/bookings/bookings.service.ts:39-53` | Concurrent bookings for overlapping times (`10:00` and `10:15` for 30m) have different `slotStartUtc`, bypassing `@@unique` and both passing `findFirst`. | Add PostgreSQL `EXCLUDE USING gist` constraint on `booking_slots` + `pg_advisory_xact_lock` per `astrologerId`. |
| **CRITICAL** | **Silent Billing Truncation & Unlimited Free Trial** | `apps/api/src/modules/consultations/consultations.service.ts:238-255`, `wallet.service.ts:459-461` | (1) `isFreeTrial` sets `ratePaisePerMin = 0` for entire session duration instead of 5m cap; (2) `settleConsultationInTx` caps debit to `available` balance, silently waiving large overruns; (3) No pause time subtraction. | Cap free trial at `300s`, enforce server `session:tick` auto-end on low balance, subtract `totalPausedSeconds`, and store any rare overrun debt explicitly. |
| **CRITICAL** | **Double-Debit Vulnerability in `createPoojaOrder`** | `apps/api/src/modules/astrology/astrology.service.ts:253` | Generates `orderRef = crypto.randomUUID()` per request instead of client `idempotencyKey`. Double-clicks/retries debit wallet multiple times. | Require client `idempotencyKey` in `poojaOrderSchema` and enforce `@unique` constraint on `PoojaOrder.idempotencyKey`. |
| **CRITICAL** | **IDOR & Unvalidated Remedies Prescription** | `apps/api/src/modules/astrologer-panel/astrologer-panel.module.ts:104-116` | Updates `consultationSession` by `:sessionId` without verifying `session.astrologerId === astrologer.id` and without Zod validation. | Add `prescribeRemediesSchema` + verify `session.astrologerId === astrologer.id`. |
| **HIGH** | **Availability DoS & Paused-Day Bypass** | `apps/api/src/modules/astrologer-panel/astrologer-panel.module.ts:67`, `services/services.module.ts:81-122` | (1) Unvalidated `slotMinutes <= 0` causes infinite `while` loop DoS in `/slots`; (2) Setting day `isActive: false` causes `/slots` to fall back to `09:00-21:00` open slots; (3) `createBooking` never checks availability shifts. | Add Zod validation (`slotMinutes` 15..120, `start < end`), return `[]` on paused days, and validate booking times against active shifts. |
| **HIGH** | **JWT Revocation Bypass & Broken Admin Logout** | `apps/api/src/common/guards/auth.guards.ts`, `auth.controller.ts:104`, `AdminProviders.tsx:103` | Logged-out or suspended users remain authenticated until 15m JWT expiry; `logout` requires valid JWT; Admin logout omits `credentials: 'include'` and body refresh token. | Make `/auth/logout` `@Public()`, check Redis revocation/suspension cache in `JwtAuthGuard`, send `credentials: 'include'` in Admin, add refresh-token reuse revocation. |
| **HIGH** | **WebSocket Room Split & Missing Message Validation** | `apps/api/src/websocket/consultations.gateway.ts`, `consultations.service.ts:148`, `astrologer-panel/page.tsx:995` | `astrologer-panel` links to `/consultation/${booking.id}` while customer uses `session.id`. They join separate WS rooms, and `saveMessage` throws `404` on `bookingId`. `CUSTOMER` can spoof `REMEDY`/`SYSTEM` `messageType`. | Canonicalize WS room name to `session.id`, update `saveMessage` to accept `OR: [{ id }, { bookingId }]` and validate `ACTIVE` state & role-allowed `messageType`. |
| **HIGH** | **IDOR on `POST /reviews` & `GET /astrology/kundli/:id/pdf`** | `apps/api/src/modules/reviews/reviews.module.ts:42`, `astrology.module.ts:44` | Any user can link any `bookingId` to fake verified reviews (`isVerified: true`); `@Public()` PDF download leaks user-owned birth charts if ID is known. | Verify `bookingId` ownership + `COMPLETED` + uniqueness on reviews; require owner/admin JWT for user-owned Kundli PDFs. |
| **HIGH** | **Webhook Payload Mismatch & Unverified Payment Capture** | `apps/api/src/modules/wallet/wallet.service.ts:230-323` | Webhook expects custom JSON keys instead of Razorpay/Stripe format; `/verify` does not confirm payment status/amount via Razorpay API; `metadata` shape breaks frontend checkout modal. | Implement native provider webhook parsers (`payment.captured`, `payment.failed`, `refund.*`), add server-side payment status fetch, fix `checkoutConfig` contract. |
| **MEDIUM** | **Missing Per-Route Throttling & In-Memory Store** | `apps/api/src/app.module.ts:29`, `auth.controller.ts` | Global `120 req/min` in-memory throttler allows OTP bombing, login brute force, and anonymous `POST /astrology/kundli` DB spam; fails across multiple API pods. | Configure Redis throttler storage; apply strict `@Throttle` on `/auth/otp/*`, `/auth/login`, `/astrology/kundli`, `/support/tickets`. |
| **MEDIUM** | **Token Storage in `sessionStorage` & Unconditional `/auth/me`** | `apps/web/src/store/auth.store.ts`, `AdminProviders.tsx`, `Providers.tsx` | Storing bearer tokens in `sessionStorage` exposes them to XSS while HTTP-only cookies are already issued; missing silent `/auth/refresh` on 401. | Prefer HTTP-only cookie flow + CSRF origin/SameSite hardening or memory token + silent `/auth/refresh` interceptor. |

### 3.2 Performance & Scalability Findings

| Area | Issue | Impact | Fix |
|---|---|---|---|
| **Stale Redis Cache** | `AdminController.upsertService` & `toggleService` never clear `services:list:*`. | Customers see deleted/old-priced services for up to 120s. | Inject `RedisService` into `AdminModule` (or `ServicesService`) and delete `services:list:*` + `platform:config` on mutations. |
| **Admin Disabled-Service Visibility** | `apps/admin/src/app/services/page.tsx` calls public `GET /services` (`isActive: true`). | Disabled services disappear from Admin UI permanently. | Switch Admin UI to `GET /api/v1/admin/services`. |
| **Unbounded / Heavy Queries** | `GET /users/me/kundli-reports` selects full `calculationJson` for 20 reports; `/admin/bookings` & `/admin/payments` hardcode `take: 50` without pagination; `POST /astrology/kundli` writes anonymous DB rows forever. | High payload sizes, truncated admin views, unbounded `kundli_reports` growth. | Paginate all admin endpoints, project lightweight columns in list queries, avoid persisting unauthenticated `KundliReport` rows (or expire via worker). |
| **Horizontal Scaling Gaps** | Socket.IO `/consultations` lacks Redis adapter; `ThrottlerModule` is in-memory; PDF generation is synchronous on request thread without S3 caching. | Multi-instance API breaks WebSocket room sync and rate limits; repeated PDF CPU spikes. | Add `@socket.io/redis-adapter`, Redis throttler store, and cache generated PDFs in S3 via `pdfStorageKey`. |

---

## 4. Module-Wise Implementation Roadmap & Sequencing

### Priority Definitions
- **P0 (Launch Blockers)**: Security/IDOR fixes, financial & double-booking atomicity, Prisma migrations, Auth/session lifecycle, consultation billing & room sync, core missing endpoints backing active customer/astrologer/admin mutations, and real Payment/OTP/Storage integrations.
- **P1 (Operational Completeness)**: Remaining Admin portal CRUD/moderation/broadcast/analytics/export endpoints, Dossier ordering, Astrologer payout settlement workflow, BullMQ worker consumers, and real RTC audio/video SDK wiring.
- **P2 (Polish & Enhancements)**: Server-side passbook/review filtering, horoscope period/sign content generation, per-calculator specialization, Ashtakoot matrix refinements, and automated cleanup jobs.

### Dependency Order & Implementation Sequence

```
Phase 2A (P0 Foundation):
  1. Prisma Schema Updates + Initial SQL Migrations + Seed Parity
  2. Shared Types & Zod Schemas (packages/types, packages/validations)
  3. Security, Auth, Throttling & Redis Cache Infrastructure
       │
       ▼
Phase 2B (P0 Core Domain Fixes & Financial Safety):
  4. Services & Slots Fix + Booking Concurrency/Ownership Fixes
  5. Wallet Auto-Recharge + Payment Gateway/Webhook Alignment + Pooja Idempotency
  6. Consultations Billing Cap, Pause/Resume, WS Room Unification & session:tick/end
       │
       ▼
Phase 2C (P1 Operational Modules & Worker):
  7. Support Tickets (Customer + Admin) & Reviews Integrity/Moderation
  8. Astrologer Panel Profile, Queue Pagination, Booking Status & Payouts
  9. Admin Portal Endpoints (Customers, Astrologers, Services, Bookings, Consultations,
     Wallets, Refunds, Notifications, Settings, Analytics, Audit Logs, Export, Pooja)
 10. BullMQ Worker Consumers + External Providers (S3, SMTP/Resend, MSG91, LiveKit)
       │
       ▼
Phase 2D (P1/P2 Frontend Integration & E2E):
 11. Replace all frontend localStorage adapters in apps/web & apps/admin with live API calls
 12. Add 401 silent refresh + LiveKit RTC client + Razorpay Checkout client
```

### Detailed Module-Wise Task Matrix

| Seq | Module / Scope | Priority | Exact Files Requiring Changes | Dependencies | Database Migration Needed | Testing Requirements | Acceptance Criteria |
|---|---|---|---|---|---|---|---|
| **1** | **Database Schema & Baseline Migration** | **P0** | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/*`, `apps/api/prisma/seed.ts` | None | **Yes**: initial baseline migration + 7 new models + `BookingSlot` GiST exclusion + `Wallet` CHECK constraints + missing columns (`holdPaise`, `verifiedStatus`, `moderationStatus`, pause/trial fields, `PoojaOrder.idempotencyKey`) | `prisma migrate deploy` & `prisma db seed` against PostgreSQL 16 | Clean migration from empty DB; seed populates all 6 poojas, 3 dossiers, global `PlatformSetting`, and initial `PromoCode`s. |
| **2** | **Shared Contracts (`packages/*`)** | **P0** | `packages/types/src/index.ts`, `packages/validations/src/index.ts`, `packages/utils/src/vedic-engine.ts` | Step 1 | No | Unit tests in `packages/utils` + Zod validation tests | All new DTOs, enums (`TicketStatus`, `PayoutStatus`, `ModerationStatus`), and schemas exported without type errors. |
| **3** | **Auth, Session & Security Core** | **P0** | `apps/api/src/app.module.ts`, `apps/api/src/common/guards/auth.guards.ts`, `apps/api/src/database/redis.service.ts`, `apps/api/src/modules/auth/*`, `apps/api/src/modules/users/users.module.ts` | Steps 1–2 | Uses `UserSession`, `OtpVerification` | Unit + Supertest tests: OTP rate limit, `@Public()` logout, suspended-user immediate 401, refresh reuse family revocation, 404 on unowned delete/read | `JwtAuthGuard` rejects suspended/revoked sessions immediately; `/users/me/notifications` includes `isRead`; `/notifications/read-all` works; Redis throttler active. |
| **4** | **Platform Config, Services & Slots** | **P0** | `apps/api/src/modules/services/services.module.ts`, new `PlatformModule` (or inside `AdminModule`/`ServicesModule`) | Steps 1–3 | Uses `PlatformSetting`, `PromoCode`, `BookingSlot` GiST | Integration tests: paused-day returns `[]`, multi-shift, overlapping booking slots disabled, `slotMinutes` bounds | `GET /platform/config` live; `/astrologers/:id/slots` honors paused days and overlapping durations; Redis cache invalidates on updates. |
| **5** | **Bookings & Wallet / Payments** | **P0** | `apps/api/src/modules/bookings/*`, `apps/api/src/modules/wallet/*`, `apps/api/src/integrations/adapters/default-providers.adapter.ts` | Steps 1–4 | Uses `AutoRechargeConfig`, `Booking.holdPaise`, `PromoCode` | Concurrency tests (Postgres + Vitest): overlapping slots rejected, `birthProfileId` IDOR returns 403/404, native Razorpay webhook parsed idempotently, gateway payment verification, auto-recharge CRUD | Zero double-bookings on overlapping slots; `birthProfileId` ownership enforced; `/wallet/auto-recharge` persisted; Razorpay & webhook payloads match real gateway schemas. |
| **6** | **Consultations & WebSocket Gateway** | **P0** | `apps/api/src/modules/consultations/*`, `apps/api/src/websocket/consultations.gateway.ts` | Steps 3, 5 | Uses `ConsultationSession` pause/free-trial fields | Unit + WS integration tests: room unification (`session.id` vs `bookingId`), 300s free-trial cap, pause/resume billing math, balance-exhaustion auto-end, `REMEDY` role guard | Customer & Astrologer always share same room; billing pauses during `PAUSED`; `session:tick` & `session:end` broadcast cleanly; overruns cannot be silently waived. |
| **7** | **Astrology, Dossiers, Pooja & PDFs** | **P1** | `apps/api/src/modules/astrology/*`, `apps/api/src/integrations/adapters/*` | Steps 1–2, 5 | Uses `DossierOrder`, `PoojaOrder.idempotencyKey` | Integration tests: Pooja idempotency replay, Dossier atomic debit, city-specific Panchang coordinates, period-aware Horoscope, calculator slug branching, PDF ownership & S3 storage | `GET /tarot`, `GET /pooja`, `POST/GET /dossiers`, `GET /kundli/:id` live; PDFs stored via `ObjectStorageProvider` with ownership check on user reports. |
| **8** | **Support Tickets & Reviews** | **P1** | New `apps/api/src/modules/support/*`, `apps/api/src/modules/reviews/reviews.module.ts` | Steps 1–3 | Uses `SupportTicket`, `Review` fields | Integration tests: guest/auth ticket creation, admin triage + notification, review `bookingId` ownership + duplicate rejection + `ratingAvg` recalculation | `/help` and `/admin/tickets` share live DB tickets; unverified/duplicate review exploits blocked; review moderation toggles storefront visibility. |
| **9** | **Astrologer Panel Enhancements** | **P0/P1** | `apps/api/src/modules/astrologer-panel/*` | Steps 1–6 | Uses `AstrologerPayout` | Integration tests: Zod validation on availability/remedies, session ownership check on remedies, status transitions (`NO_SHOW` hold release), concurrent payout overdraw rejection | All 5 missing Astrologer Panel endpoints live; zero `localStorage` mocks left in `astrologer-panel`. |
| **10** | **Admin Operations Suite** | **P0/P1** | `apps/api/src/modules/admin/*` | Steps 1–9 | Uses all new Admin/Audit models | RBAC + transaction + audit-log diff tests for all 16+ Admin endpoints; CSV formula injection test | All 15 Admin portal pages backed by PostgreSQL + immutable `AdminAuditLog` with `beforeJson`, `afterJson`, and `ipAddress`. |
| **11** | **BullMQ Worker & Real Providers** | **P1** | `apps/worker/src/main.ts`, `apps/api/src/integrations/adapters/*` | Steps 5–10 | Uses `Payment`, `NotificationBroadcast`, `DossierOrder` | Worker job handler unit tests + adapter contract tests | Worker sends real emails/SMS/notifications, reconciles payments with gateway, generates dossier PDFs; S3/SMTP/MSG91/LiveKit adapters implemented. |
| **12** | **Frontend Integration & E2E Wiring** | **P1** | `apps/web/src/lib/api.ts`, `apps/web/src/services/*`, `apps/web/src/app/*`, `apps/admin/src/lib/admin-api.ts`, `apps/admin/src/app/*` | Steps 3–11 | No | Updated Vitest + Playwright E2E suite against live API + Postgres + Redis | Zero `localStorage` business mocks remain; 401 token refresh works; Razorpay & LiveKit SDKs integrated cleanly without altering UI design. |

---

## 5. Recommended First Backend Implementation Task

**Recommended First Task (P0): Step 1 + Step 3/4 Foundation — Database Schema & Migration Baseline + Auth/Security & Slot Concurrency Hardening.**
Specifically, start with:
1. Update `apps/api/prisma/schema.prisma` to add the 7 missing models (`AutoRechargeConfig`, `SupportTicket`, `AstrologerPayout`, `PlatformSetting`, `NotificationBroadcast`, `DossierOrder`, `PromoCode`) and missing columns/constraints (`Booking.holdPaise`, `BookingSlot` GiST overlap exclusion, `Wallet` non-negative CHECK constraints, `ConsultationSession` pause/free-trial/moderation columns, `PoojaOrder.idempotencyKey`, `Review.moderationStatus` & unique `(userId, bookingId)`, `Astrologer.verifiedStatus`).
2. Generate the initial PostgreSQL migration under `apps/api/prisma/migrations/` and align `apps/api/prisma/seed.ts` with all catalog poojas, dossiers, and default `PlatformSetting` / `PromoCode` records.
3. Immediately follow with the P0 security & correctness fixes in `Auth` (`@Public()` logout, Redis revocation check), `Services` (paused-day slot bug & cache invalidation), and `Bookings` (`birthProfileId` IDOR check & shift validation), since every subsequent module depends on this schema and security foundation.

---

## 6. Baseline Verification Results (Executed 2026-12-07)

All checks below were executed cleanly without skipping (using `--force` to bypass Turborepo caches) prior to documentation authoring:

| Check | Command Executed | Scope / Conditions | Observed Result |
|---|---|---|---|
| **Prisma Schema Validation** | `cd apps/api && DATABASE_URL=... bunx prisma validate` | `apps/api/prisma/schema.prisma` | **Passed** (`schema.prisma` valid; note no `migrations/` directory exists yet) |
| **TypeScript Typecheck** | `bunx turbo run typecheck --force` | 8 packages (`types`, `worker`, `ui`, `utils`, `validations`, `admin`, `api`, `web`) | **Passed** (8/8 successful, 0 errors) |
| **ESLint / Lint** | `bunx turbo run lint --force` | 8 packages (`tsc --noEmit` in libs/api/worker, `eslint src` in `web`/`admin`) | **Passed** (8/8 successful, 0 errors; 4 existing Next.js custom-font warnings in `layout.tsx`) |
| **Unit & Integration Tests** | `NODE_ENV=test SKIP_DB_CONNECT=true SKIP_REDIS_CONNECT=true bunx turbo run test --force` | 3 test suites (`@astrodev/utils`, `@astrodev/web`, `@astrodev/api`) | **Passed** with mocked DB/Redis (`utils`: 6/6, `web`: 2/2, `api`: 14/14 = **22/22 tests passed**). Live PostgreSQL/Redis connection tests were NOT run because `DATABASE_URL`/`REDIS_URL` services are not running locally. |
| **Production Builds** | `bunx turbo run build --force` | 4 buildable apps (`worker`, `api`, `admin`, `web`) | **Passed** (4/4 successful: `worker` `tsc`, `api` `nest build`, `admin` 18 routes, `web` 25 routes) |
| **Playwright E2E Smoke Tests** | `bun run test:e2e` | `apps/web/e2e/smoke.spec.ts` against `next dev -p 3000` (offline fallback mode) | **Passed** (3/3 tests passed in 22.4s) |
