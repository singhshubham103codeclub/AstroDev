# AstroDev — Backend Implementation, Database, Integration & Security Audit Plan

> **Last Verified**: `2026-12-15` | **Baseline `origin/main`**: `6d9df24` | **Active Branch**: `feat/phase-2b1-booking-safety` (Phase 2A.1–2A.3 merged; Phase 2B.1 `COMPLETED` and verified green in GitHub Actions CI [`49487716184`](https://github.com/singhshubham103codeclub/AstroDev/actions/runs/49487716184) across live PostgreSQL 16, Redis 7, offline suites, build, Stitch preview, and Playwright E2E).

---

## 1. Database & Prisma Audit (`apps/api/prisma/`)

### 1.1 Schema & Migration Progression (`bad373d` -> `8e8037b` + Phase 2A.2)

| Artifact | Pre-2A.1 Baseline (`bad373d`) | Current State (`8e8037b` + Phase 2A.2) | Remaining Gap |
|---|---|---|---|
| **Prisma Schema Models** | `26` models | **`33` models, `17` enums** (adds `AutoRechargeConfig`, `SupportTicket`, `AstrologerPayout`, `PlatformSetting`, `NotificationBroadcast`, `DossierOrder`, `PromoCode`, plus Phase 2A.1 columns) | **Phase 2A.2 synced**: all `17` enums and DTO/Zod contracts are now exported in `@astrodev/types` & `@astrodev/validations`; NestJS controllers/services (`0 / 42` new REST, `0 / 2` new WS) still remain to wire the new models/columns in Phases 2A.3–2C. |
| **SQL Migrations** | No `migrations/` directory (CI used `prisma db push`) | `20261207180000_init/migration.sql` (full DDL + Phase 2A.1 constraints) + **`20261215120000_auth_session_family/migration.sql`** (adds `UserSession` `familyId`, `parentSessionId`, `replacedBySessionId`, `rotatedAt`, `revokedReason`, `reuseAttempts`, and family index) | Verified green in GitHub Actions CI run [`49476429039`](https://github.com/singhshubham103codeclub/AstroDev/actions/runs/49476429039) (`prisma migrate deploy` + repeat deploy + live PG 16 `test:db` `10/10`). |
| **Catalog Seed (`seed.ts`)** | Seeded 3 roles, 1 astrologer, 3 consultations, **2** poojas (`0` dossiers) | Seeds 3 roles, astrologer + 7-day availability, optional demo seeker, **13 services** (`3` consultations, **`6` poojas**, **`3` dossiers**, `1` tarot), today's Panchang, `2` reviews, `PlatformSetting` (`global`), and `PromoCode`s (`WELCOME100`, `VEDIC150`) | Minor pricing discrepancy: `navagraha-shanti-pooja` seeded at `310000` paise (`₹3,100`) vs `710000` (`₹7,100`) in `apps/web` fallback data. |
| **Migration, PG & Contract Test Specs** | None | `schema-migration.spec.ts` (`4/4`), `database.pg.spec.ts` (`6/6`), `auth-security.pg.spec.ts` (`4/4`), `booking-safety.pg.spec.ts` (`3/3` live PG concurrency/`23P01`/rollback), `auth-security.spec.ts` (`7/7`), `booking-safety.spec.ts` (`5/5`), `packages/validations/src/index.spec.ts` (`96/96`), `shared-contracts.spec.ts` (`4/4`), `packages/utils/src/auth-refresh.test.ts` (`5/5`), `apps/web/src/lib/web-auth-client.test.ts` (`2/2`), `apps/web/src/lib/booking-time.test.ts` (`2/2`) | Offline test suites (`147/147`) and live PG 16 + Redis 7 `test:db` (`13/13` in CI `49487716184`) all pass. |

---

## 2. External Provider Integration Readiness Summary

> **Policy**: Console fallbacks, static images, local-disk mocks, and logging-only worker stubs are classified strictly as development/scaffold adapters — never production-ready. Full details live in [INTEGRATIONS.md](./INTEGRATIONS.md).

| Domain | Interface & Implementation (`apps/api/src/integrations/`) | Status (`2026-12-11`) | Production Blocker Summary |
|---|---|---|---|
| **Payment Gateway** | `PaymentGatewayProvider` / `HmacPaymentGatewayAdapter` | **Partially implemented** | Supports Razorpay order creation HTTP call only; `/verify` lacks gateway status check (`GET /v1/payments/:id`); webhook expects custom keys rather than native Razorpay/Stripe format; no gateway refund API call; no Razorpay Checkout JS SDK in `apps/web`. |
| **SMS & OTP** | `SmsOtpProvider` / `ConsoleSmsOtpAdapter` | **Partially implemented** | Non-prod console preview; `msg91` HTTP fetch omits mandatory Indian DLT `template_id`; never verified live; no OTP brute-force throttling. |
| **Email** | `EmailProvider` / `ConsoleEmailAdapter` | **Partially implemented** | `resend` REST only (`EMAIL_API_KEY`); **completely ignores** `SMTP_*` env vars from `.env.example`; never verified live. |
| **Audio / Video RTC** | `RtcMediaProvider` / `RtcMediaAdapter` | **Partially implemented** | Crafts manual HS256 JWT without LiveKit/Agora server SDK; unconfigured in dev; `call/page.tsx` shows static PNG with zero WebRTC/LiveKit client SDK. |
| **Object Storage** | `ObjectStorageProvider` / `LocalDiskStorageAdapter` | **Development adapter only** | S3/R2 SDK **Not implemented**; reads/writes `<cwd>/storage/` only; `AstrologyService` regenerates Kundli PDFs inline and ignores `ObjectStorageProvider` / `pdfStorageKey`. |
| **Astrology Engine** | `packages/utils/src/vedic-engine.ts` (`astronomy-engine`) | **Implemented but not live verified** / **Partially implemented** (API) | Core ephemeris math passes 6 unit tests; **API bugs**: `getPanchang` uses Varanasi coords for all cities, `getHoroscope` fallback has static scores & object `transitContext`, `calculators/:slug` ignores `:slug`. |
| **Redis Caching & Rate State** | `RedisService` (`apps/api/src/database/redis.service.ts`), `RedisThrottlerStorage`, `AuthSessionValidatorService` | **Implemented for Auth/Throttling** *(CI Redis 7 verified on PR)* | Redis revocation cache (`auth:revoked:session:*`), login lockout counters, and atomic Lua `RedisThrottlerStorage` implemented; catalog invalidation (`services:list:*`, `platform:config`) & `@socket.io/redis-adapter` remain in Phases 2C / Final. |
| **BullMQ Workers** | `JobsService` & `apps/worker/src/main.ts` | **Development adapter only** | `apps/worker/src/main.ts` only logs jobs via `console.log` with zero Prisma, email, SMS, payment, or PDF integration. |

---

## 3. Comprehensive P0 / P1 / P2 Task Assessment

### 3.1 Priority 0 (`P0`) — Production Blockers

| Task | Current Status | Relevant Files | Dependencies | Remaining Implementation Work | Acceptance Criteria | Verification & Known Blockers |
|---|---|---|---|---|---|---|
| **P0-1: Phase 2A.1 TypeScript Spec Fix & Live PG Verification** | `COMPLETED` | `apps/api/src/database.pg.spec.ts`, `schema-migration.spec.ts`, `prisma/schema.prisma`, `prisma/migrations/*`, `prisma/seed.ts` | CI PostgreSQL 16 service | All TS fixes committed (`fe3e049`) and verified in GitHub Actions CI (`48714970938` & `48823602798`). | `typecheck`, `lint`, `build`, `schema-migration.spec.ts`, and all 6 `database.pg.spec.ts` tests pass against PostgreSQL 16. | **CI Pass**: `48714970938` & `48823602798` (`migrate deploy`, repeat `db:seed`, `test:db` 6/6, `typecheck`, `lint`, `build`, Playwright). |
| **P0-2: Database Integrity Constraints Activation** | `PARTIALLY_IMPLEMENTED` | `prisma/migrations/20261207180000_init/migration.sql`, `bookings.service.ts`, `wallet.service.ts`, `consultations.service.ts` | P0-1 | SQL exclusion/check constraints verified on PG 16 in CI; **Phase 2B.1 wired** `Booking.holdPaise`, `BookingSlot` `23P01` -> `409 SLOT_ALREADY_BOOKED`, and `WalletTransactionType.BOOKING_RELEASE` (verified in CI `49487716184`). Remaining work: Phase 2B.2 (`PoojaOrder.idempotencyKey`, `Refund.idempotencyKey`) & Phase 2B.3 overrun settlement. | DB physically rejects overlapping reserved slots, negative wallet balance/over-lock, and duplicate pooja/refund replays. | Phase 2B.1 live PG `booking-safety.pg.spec.ts` (`3/3`) passed in CI `49487716184`; Phase 2B.2/2B.3 wiring remains. |
| **P0-3: Shared Types & Zod Contracts Sync (Phase 2A.2)** | `COMPLETED` | `packages/types/src/index.ts`, `packages/validations/src/index.ts`, `packages/validations/src/index.spec.ts`, `apps/api/src/shared-contracts.spec.ts`, `apps/web/src/app/pooja/page.tsx` | P0-1 | Exported all 17 Prisma enums + customer/astrologer/admin/platform/WS DTOs; added/hardened all Zod request/query schemas with `.strict()`, strict date/time/HTTPS/idempotency/integer-paise rules; synced `pooja/page.tsx` `idempotencyKey`; added 100 unit/parity tests. | Zero type drift between Prisma, API DTOs, Zod pipes, and frontends. | **Local Pass**: `db:generate`, `typecheck` (8/8), `lint` (8/8), `test` (126/126), `build` (4/4), `test:e2e` (3/3), `test:stitch` (12/12), `build:stitch`. |
| **P0-4: Authentication, Session Revocation & Per-Route Rate Limiting (Phase 2A.3)** | `COMPLETED` *(verified in CI [`49476429039`](https://github.com/singhshubham103codeclub/AstroDev/actions/runs/49476429039))* | `auth.controller.ts`, `auth.service.ts`, `session-security.service.ts`, `auth.guards.ts`, `csrf-origin.guard.ts`, `app-throttler.guard.ts`, `redis-throttler.storage.ts`, `consultations.gateway.ts`, `app.module.ts`, `main.ts`, `packages/utils/src/auth-refresh.ts`, `apps/web/src/lib/web-auth-client.ts`, `apps/admin/src/lib/admin-api.ts`, `AdminProviders.tsx` | PostgreSQL 16 + Redis 7 (`ioredis`) | Implemented `AuthSessionValidatorService` (JWT + `sessionId` + Redis fast revocation + fail-closed PostgreSQL live `UserSession`/`User`/`role` checks on HTTP & WS), additive `20261215120000_auth_session_family` migration, atomic refresh rotation with concurrency & grace-vs-theft `REUSE_DETECTED` family revocation, `@Public()` CSRF-protected logout supporting expired JWTs + matching cookie clearing, `RedisThrottlerStorage` + `@Throttle` + OTP cooldown + password brute-force lockout, strict CORS/proxy/CSRF checks, and shared single-flight `401 -> /auth/refresh` in web & admin. | Revoked, suspended, deleted, or role-changed users blocked immediately across instances without fail-open; concurrent refresh creates 1 session; genuine reuse revokes family; Redis throttling & CSRF active; frontends auto-refresh cleanly. | **Local + CI Pass**: Offline suites (`auth-security.spec.ts` `7/7`, `auth-refresh.test.ts` `5/5`, `web-auth-client.test.ts` `2/2`) and live PG 16 + Redis 7 CI run [`49476429039`](https://github.com/singhshubham103codeclub/AstroDev/actions/runs/49476429039) (`auth-security.pg.spec.ts` `4/4`, `database.pg.spec.ts` `6/6`) all passed. |
| **P0-5: Resource Ownership (IDOR) & Input Validation Remediation** | `PARTIALLY_IMPLEMENTED` | `bookings.service.ts`, `astrologer-panel.module.ts`, `reviews.module.ts`, `users.module.ts`, `astrology.module.ts` | P0-3 | **Completed in Phase 2B.1**: `birthProfileId` ownership check in `createBooking` (`403`/`404`) + Zod validation on `GET /astrologers/:id/slots` & `PATCH /astrologer-panel/availability`. **Remaining**: enforce `session.astrologerId` ownership + Zod pipes on `/remedies` & `/status`, `bookingId` ownership/COMPLETED/uniqueness in `POST /reviews`, user-owned `KundliReport` PDFs, `404` on 0-row deletes/reads in `UsersController`, and anonymous DB spam prevention in `POST /astrology/kundli`. | Automated Supertest IDOR suite passes with `403`/`404` on every cross-user vector. | Booking & availability vectors covered; review/remedy/kundli/users IDOR vectors remain. |
| **P0-6: Availability Validation & Booking Overlap Safety** | `COMPLETED` *(verified in CI [`49487716184`](https://github.com/singhshubham103codeclub/AstroDev/actions/runs/49487716184))* | `availability.service.ts`, `services.module.ts`, `bookings.service.ts`, `wallet.service.ts`, `astrologer-panel.module.ts`, `apps/web/src/lib/booking-time.ts`, `apps/web/src/app/book/page.tsx`, `apps/web/src/app/dashboard/page.tsx` | P0-1, P0-2 | Implemented `AvailabilityService` (IST calendar date resolution, disabled-day `slots: []`, multi-shift support & overlap rejection), active/verified astrologer & `isOnline` instant checks, full interval overlap + `23P01`/`P2002` `409 SLOT_ALREADY_BOOKED` translation in `createBooking` & `rescheduleBooking`, persisted `Booking.holdPaise` + `WalletTransactionType.BOOKING_RELEASE`, and IST date/local-slot handling in `book/page.tsx` & `dashboard/page.tsx`. | Paused weekdays return `slots: []`; overlapping reservations fail with `409 SLOT_ALREADY_BOOKED`; holds persist cleanly. | **Local + CI Pass**: Offline `booking-safety.spec.ts` (`5/5`) & `booking-time.test.ts` (`2/2`) and live PG 16 CI run [`49487716184`](https://github.com/singhshubham103codeclub/AstroDev/actions/runs/49487716184) (`booking-safety.pg.spec.ts` `3/3`, `database.pg.spec.ts` `6/6`) all passed. |
| **P0-7: Wallet Transaction Safety, Payment Verification, Webhook Idempotency & Pooja Idempotency** | `PARTIALLY_IMPLEMENTED` | `wallet.service.ts`, `admin.module.ts`, `astrology.service.ts`, `default-providers.adapter.ts`, `wallet/page.tsx` | P0-1, P0-3, P0-4 | Enforce `PlatformSetting.minRechargeInr` and DB `PromoCode` resolution; verify captured gateway state via Razorpay API; parse native Razorpay/Stripe webhook payloads + handle `payment.failed` / `refund.*`; require & persist `PoojaOrder.idempotencyKey` and `Refund.idempotencyKey`; reconcile `navagraha-shanti-pooja` price (`310000` vs `710000`). | Concurrent recharge verify/webhook & double pooja/refund submits credit/debit exactly once. | External provider credentials not present/verified locally. |
| **P0-8: Consultation Billing Safety, Pause/Resume & WebSocket Room Unification** | `PARTIALLY_IMPLEMENTED` | `consultations.service.ts`, `consultations.gateway.ts`, `astrologer-panel/page.tsx`, `consultation/[id]/*` | P0-1, P0-4, P0-7 | Canonicalize room key to `ConsultationSession.id` (fix `astrologer-panel` `booking.id` link + `saveMessage` OR lookup + WS broadcast + `REMEDY` role guard); implement `/pause` & `/resume` using `totalPausedSeconds`; cap free trial at `300s`; stop waiving balance overruns; increment `totalConsultations`; emit WS `session:tick` (with low-balance auto-end) & `session:end`. | Customer & Acharya always join the same room; timer pauses accurately; overruns/free trials cannot exploit wallet billing. | Pending Phase 2B.3 implementation. |

### 3.2 Priority 1 (`P1`) — Operational Completeness & Integrations

| Task | Current Status | Relevant Files | Dependencies | Remaining Implementation Work | Acceptance Criteria | Verification & Known Blockers |
|---|---|---|---|---|---|---|
| **P1-1: Customer & Admin Support Tickets** | `NOT_STARTED` *(schema added locally)* | New `modules/support/*`, `apps/web/src/app/help/page.tsx`, `apps/admin/src/app/tickets/page.tsx` | P0-1, P0-3, P0-4 | Implement `POST/GET /support/tickets`, `GET/PATCH /admin/tickets`; persist `SupportTicket`; remove `localStorage` mocks. | Customer tickets appear immediately in Admin `/tickets` and replies notify customers. | Schema exists locally; API & UI wiring pending. |
| **P1-2: Reviews Moderation, Histograms & Filtering** | `PARTIALLY_IMPLEMENTED` | `reviews.module.ts`, `admin.module.ts`, `reviews/page.tsx`, `admin/reviews/page.tsx` | P0-1, P0-5 | Implement `GET /admin/reviews` & `PATCH /admin/reviews/:id/moderation`; recalculate `Astrologer.ratingAvg`; add real rating histogram & filters to public `/reviews`. | Admin moderation updates storefront review visibility and ratings immediately. | `Review.moderationStatus` added locally in schema only. |
| **P1-3: Astrologer Profile, Queue & Payout Settlement Flow** | `PARTIALLY_IMPLEMENTED` | `astrologer-panel.module.ts`, `admin.module.ts`, `astrologer-panel/page.tsx` | P0-1, P0-3, P0-8 | Implement `GET /bookings`, `PATCH /profile`, `PATCH /bookings/:id/status`, `GET/POST /payouts` (with concurrency lock) and `GET/PATCH /admin/payouts`; remove Astrologer Panel `localStorage` mocks; fix `isRead` vs `readAt`. | All panel queues, rate edits, statuses, and payout requests persist in PostgreSQL & surface in Admin. | `AstrologerPayout` exists locally in schema only. |
| **P1-4: Remaining Admin Portal APIs, Broadcasts, Settings, Reports & Audit Logs** | `PARTIALLY_IMPLEMENTED` | `admin.module.ts`, new `platform` routes, `apps/admin/src/app/*`, `SiteHeader.tsx` | P0-1..P0-8 | Implement 15+ missing Admin/Platform endpoints (`GET /platform/config`, `GET/PATCH /admin/settings`, `PATCH /admin/customers/:id/status`, `PATCH /admin/astrologers/:id`, `GET /admin/services`, `PATCH /admin/bookings/:id/status`, `GET/POST/PATCH /admin/consultations/*`, `POST/GET /admin/wallets/*`, `GET /admin/refunds`, `GET/POST /admin/notifications/broadcast*`, `GET /admin/audit-logs`, `GET /admin/reports/export` with CSV formula escaping, `GET/PATCH /admin/pooja-orders`); invalidate Redis caches; record `beforeJson` & `ipAddress`. | Zero `localStorage` admin mocks remain; `/services` displays disabled catalog items; CSV exports full dataset safely. | Missing Admin UI pages still needed for Payout Approvals & Pooja Fulfillment. |
| **P1-5: Dossier Ordering & Astrology History APIs** | `PARTIALLY_IMPLEMENTED` | `astrology.module.ts`, `astrology.service.ts`, `services/page.tsx`, `tarot/page.tsx`, `pooja/page.tsx` | P0-1, P0-7 | Implement `POST/GET /astrology/dossiers`, `GET /astrology/kundli/:id`, `GET /astrology/tarot`, `GET /astrology/pooja`; align Tarot 6-card `CELTIC_CROSS` + randomness; clear `localStorage` history adapters. | Paid dossiers debit atomically and generate PDFs; tarot/pooja histories persist across devices. | `DossierOrder` exists locally in schema only. |
| **P1-6: BullMQ Worker Processing** | `PARTIALLY_IMPLEMENTED` *(Stub only)* | `apps/worker/src/main.ts`, `apps/api/src/jobs/jobs.module.ts` | P0-7, P1-7 | Connect worker to Prisma + Email/SMS/Payment/Storage adapters; process `astrodev-notifications`, `astrodev-reconciliation`, Dossier PDF generation, and stuck session sweeper. | Worker executes real side-effects with retry/DLQ safety instead of `console.log`. | Needs standalone Prisma/integration bootstrap inside `apps/worker`. |
| **P1-7: External Provider Transports & Client SDKs** | `PARTIALLY_IMPLEMENTED` *(External)* | `default-providers.adapter.ts`, `apps/web/src/app/wallet/page.tsx`, `call/page.tsx` | External accounts & keys | Implement `@aws-sdk/client-s3` storage adapter; add `nodemailer` SMTP or align `.env.example` to Resend; add MSG91 DLT `template_id`; wire LiveKit server + `@livekit/components-react` client SDK & Razorpay Checkout JS SDK. | Live test recharge, OTP SMS/Email, S3 PDF storage, and live 2-party A/V call succeed end-to-end. | Blocked on external sandbox credentials & client SDK installation (`@livekit/*`, `@aws-sdk/client-s3`). |

### 3.3 Priority 2 (`P2`) — Optimization & Enhancements

| Task | Current Status | Relevant Files | Remaining Implementation Work | Acceptance Criteria |
|---|---|---|---|---|
| **P2-1: Caching & Cache Invalidation** | `PARTIALLY_IMPLEMENTED` | `redis.service.ts`, `services.module.ts`, `admin.module.ts` | Add `del()` / pattern deletion (`services:list:*`, `platform:config`, `astrologer:primary`); cache primary astrologer & platform config cleanly. | Admin updates reflect immediately across public reads with bounded DB load. |
| **P2-2: Server Pagination, Filtering & Projection** | `PARTIALLY_IMPLEMENTED` | `bookings.service.ts`, `wallet.service.ts`, `users.module.ts`, `admin.module.ts`, `reviews.module.ts` | Add `status`/`search`/`filter`/`sort` query params to list endpoints; project summary columns on `GET /users/me/kundli-reports`; remove `take: 50` caps in admin lists. | Large datasets paginate cleanly across frontend tabs/search controls. |
| **P2-3: Horizontal Scaling Adapters** | `NOT_STARTED` | `app.module.ts`, `consultations.gateway.ts`, `main.ts` | Add `@socket.io/redis-adapter` to `/consultations` gateway and `ThrottlerStorageRedisService` to `ThrottlerModule`; enable HTTP `503` readiness probe when DB is down. | Multi-instance API deployment syncs WebSocket rooms and rate limits consistently. |
| **P2-4: Astrology Calculator Refinements & Cleanup Jobs** | `PARTIALLY_IMPLEMENTED` | `astrology.service.ts`, `packages/utils/src/vedic-engine.ts` | Resolve selected city coordinates/timezone for `getPanchang` + compute Night Choghadiya + use `PanchangEntry` table; differentiate `horoscope` period/signs & fix `transitContext` type; implement per-slug logic in `calculators/:slug`; refine Ashtakoot Graha Maitri/Yoni matrices; purge anonymous expired `KundliReport` previews. | All 5 quick cities compute localized Panchang; all 9 calculators produce domain-specific Vedic metrics; orphan DB growth eliminated. |

---

## 4. Dependency Graph & Phase Roadmap

```text
Phase 2A.1 (Schema + SQL Migration + Seed Parity — COMPLETED & VERIFIED IN CI #48714970938 / #48823602798)
   │
   ├──► Phase 2A.2 (Shared Enum & Zod Schema Sync — COMPLETED on feat/phase-2a2-shared-contracts)
   │       │
   │       ▼
   └──► Phase 2A.3 (Auth Logout/Revocation, Redis Throttler, Cache Invalidation, IDOR Baseline — NEXT)
           │
           ├──► Phase 2B.1 (Services/Slots Day-Off Fix + Booking Concurrency/Ownership)
           ├──► Phase 2B.2 (Wallet Auto-Recharge, Promos, Gateway Verify/Webhooks, Pooja Idempotency)
           └──► Phase 2B.3 (Consultations Pause/Resume, Trial Cap, WS Room Fix + session:tick/end)
                   │
                   ▼
           Phase 2C (Support Tickets, Review Moderation, Astrologer Panel/Payouts,
                     Admin Endpoints + Export, Dossiers, BullMQ Worker, S3/SMTP/LiveKit)
                   │
                   ▼
           Phase 2D (Remove localStorage Mocks, 401 Silent Refresh, Razorpay + LiveKit Client SDKs)
                   │
                   ▼
           Final Phase (Live Provider Verification, Docker/Staging Smoke, Security & Release Sign-Off)
```

---

## 5. Exact Next Recommended Implementation Task

**Next Task (`P0-7`): Phase 2B.2 — Wallet, Payments, Refunds, and Financial Safety.**

1. Enforce `PlatformSetting.minRechargeInr` and DB-driven `PromoCode` bonus resolution in `WalletService`.
2. Add gateway payment capture verification (`GET /v1/payments/:id`), native Razorpay/Stripe webhook parsing (`payment.failed`, `refund.*`), and external gateway refund dispatch (`Refund.refundTarget` / `Refund.idempotencyKey`).
3. Implement `GET`/`PUT /api/v1/wallet/auto-recharge`, enforce `PoojaOrder.idempotencyKey`, and replace `localStorage` auto-recharge mocks in `apps/web/src/app/wallet/page.tsx`.

---

## 6. Verification Results (Executed 2026-12-15)

All checks below were executed on **2026-12-15** on branch `feat/phase-2b1-booking-safety` (host tools: `bun 1.1.38`, `node v24.21.0`; no local PostgreSQL/Redis server installed — live PG 16 + Redis 7 `test:db` suite runs in GitHub Actions CI):

| Check | Command Executed | Result | Passed / Failed / Skipped | Notes & Environment Limitations |
|---|---|---|---|---|
| **Prisma Generate** | `bun run db:generate` | **PASS** | Client `v6.19.3` generated | Schema valid (`33` models, `17` enums). |
| **Monorepo Typecheck** | `bun run typecheck` | **PASS** (exit `0`) | Turbo: `8/8` successful | All 8 workspace typecheck tasks pass. |
| **Monorepo Lint** | `bun run lint` | **PASS** (exit `0`) | Turbo: `8/8` successful | `web` ESLint: `0` errors (`1` warning); `admin` ESLint: `0` errors (`3` warnings); TS packages/API: `0` errors. |
| **Unit, Booking & Security Suites (Offline)** | `SKIP_DB_CONNECT=true SKIP_REDIS_CONNECT=true bun run test` | **PASS** (exit `0`) | **147/147 passed** across `13` files | `@astrodev/api`: `34/34` (`booking-safety.spec.ts` `5`, `booking-wallet.spec.ts` `6`, `auth-security.spec.ts` `7`, `api.spec.ts` `8`, `schema-migration.spec.ts` `4`, `shared-contracts.spec.ts` `4`); `@astrodev/utils`: `11/11` (`auth-refresh.test.ts` `5`, `vedic-engine.test.ts` `6`); `@astrodev/validations`: `96/96`; `@astrodev/web`: `6/6` (`booking-time.test.ts` `2`, `web-auth-client.test.ts` `2`, `astrology.test.ts` `1`, `cities.test.ts` `1`). Mocked/simulated DB & Redis only. |
| **Live PostgreSQL 16 + Redis 7 Suite** | CI `cd apps/api && SKIP_DB_CONNECT=false SKIP_REDIS_CONNECT=false bun run test:db` | **PASS in CI** ([`49487716184`](https://github.com/singhshubham103codeclub/AstroDev/actions/runs/49487716184)) | **13/13 passed** across `3` files | `database.pg.spec.ts` (`6/6`) + `booking-safety.pg.spec.ts` (`3/3`) + `auth-security.pg.spec.ts` (`4/4`) passed against CI `postgres:16-alpine` & `redis:7-alpine` (local host lacks PG/Redis binaries). |
| **Monorepo Production Build** | `bun run build` | **PASS** (exit `0`) | Turbo: `4/4` successful | `@astrodev/api`, `@astrodev/admin` (`18` routes), `@astrodev/web` (`25` routes), `@astrodev/worker`. |
| **Playwright E2E Smoke** | `bun run test:e2e` | **PASS** (exit `0`) | **3/3 passed** (`38.6s`) | Headless Chromium smoke suite against Next.js dev server (`127.0.0.1:3000`). |
| **Stitch Preview Verification** | `bun run test:stitch` & `bun run build:stitch` | **PASS** (exit `0`) | `21/21` tests (`10/10` web + `11/11` utils) + full preview build | Confirms `apps/web` IST booking-time utilities and dashboard changes preserve Stitch preview (`30` web + `18` admin static pages). |
