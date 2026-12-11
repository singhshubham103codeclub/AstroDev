# AstroDev — Backend Implementation, Database, Integration & Security Audit Plan

> **Last Verified**: `2026-12-11` | **Committed Baseline**: `0940c9a2e88c86754e7aba9ad67b8c58b5a5cf3c` | **Local Tree State**: Phase 2A.1 schema/migration/seed/CI/test suites are committed at `0940c9a`; the 3 strict TypeScript errors in `database.pg.spec.ts` and `schema-migration.spec.ts` are fixed locally (uncommitted), returning `typecheck`, `lint`, `test`, `build`, and `test:e2e` to passing, while live PostgreSQL `test:db` awaits CI verification.

---

## 1. Database & Prisma Audit (`apps/api/prisma/`)

### 1.1 Schema & Migration Progression (`bad373d` -> `0940c9a` + Local TS Fixes)

| Artifact | Pre-2A.1 Baseline (`bad373d`) | Current State (`0940c9a` + Local TS Fixes) | Remaining Gap |
|---|---|---|---|
| **Prisma Schema Models** | `26` models | **`33` models, `17` enums** (adds `AutoRechargeConfig`, `SupportTicket`, `AstrologerPayout`, `PlatformSetting`, `NotificationBroadcast`, `DossierOrder`, `PromoCode`, plus `Booking.holdPaise`, `Booking.idempotencyKey`, `ConsultationSession.pausedAt` / `totalPausedSeconds` / `freeTrialSeconds` / `isFlagged` / `moderatorNote`, `Astrologer.verifiedStatus`, `Review.moderationStatus` / `format` / `@@unique([userId, bookingId])`, `PoojaOrder.idempotencyKey` / `livestreamUrl` / `prasadTrackingId` / `deliveryAddress`, `Refund.refundTarget` / `idempotencyKey`, `Notification.broadcastId`) | None of the NestJS services, controllers, `@astrodev/validations` Zod schemas, or frontends wire the new Phase 2A.1 models/columns yet (`WalletTransactionType.BOOKING_RELEASE` & `DOSSIER_DEBIT` were added in `@astrodev/types`, while the 10 new Prisma enums are not exported yet). |
| **SQL Migrations** | No `migrations/` directory (CI used `prisma db push`) | `apps/api/prisma/migrations/migration_lock.toml` + `20261207180000_init/migration.sql` (full DDL + custom `btree_gist`, `"astrodev_utc_tstzrange"`, `booking_slots_valid_range_check`, `booking_slots_no_overlap_excl`, and 3 `wallets` `CHECK` constraints) | Committed in `0940c9a`; initial `prisma migrate deploy` & repeat `db:seed` verified on CI PostgreSQL 16; live `test:db` constraint execution still pending CI run with fixed specs. Missing staging/production baselining runbook execution if upgrading an existing `db push` database. |
| **Catalog Seed (`seed.ts`)** | Seeded 3 roles, 1 astrologer, 3 consultations, **2** poojas (`0` dossiers) | Seeds 3 roles, astrologer + 7-day availability, optional demo seeker, **13 services** (`3` consultations, **`6` poojas**, **`3` dossiers**, `1` tarot), today's Panchang, `2` reviews, `PlatformSetting` (`global`), and `PromoCode`s (`WELCOME100`, `VEDIC150`) | Minor pricing discrepancy: `navagraha-shanti-pooja` seeded at `310000` paise (`₹3,100`) vs `710000` (`₹7,100`) in `apps/web` fallback data. |
| **Migration / PG Test Specs** | None | `schema-migration.spec.ts` (`4/4` offline tests pass) and `database.pg.spec.ts` (`6` PG tests); `3` `noUncheckedIndexedAccess` TS errors fixed with type-safe guards (`database.pg.spec.ts:174-179`, `schema-migration.spec.ts:144-149`) | `typecheck`, `lint`, `test`, `build`, and `test:e2e` all pass locally. **Blocker**: live PG tests (`test:db`) cannot run locally because PostgreSQL 16 / Docker is absent; must run on CI PostgreSQL 16 after committing fixes. |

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
| **Redis Caching** | `RedisService` (`apps/api/src/database/redis.service.ts`) | **Partially implemented** | Fail-open `ioredis` works (`getJson`/`setJson`/`checkHealth`), unverified locally without Redis server; misses `del()`/invalidation, token revocation store, Redis throttler & Socket.IO adapter. |
| **BullMQ Workers** | `JobsService` & `apps/worker/src/main.ts` | **Development adapter only** | `apps/worker/src/main.ts` only logs jobs via `console.log` with zero Prisma, email, SMS, payment, or PDF integration. |

---

## 3. Comprehensive P0 / P1 / P2 Task Assessment

### 3.1 Priority 0 (`P0`) — Production Blockers

| Task | Current Status | Relevant Files | Dependencies | Remaining Implementation Work | Acceptance Criteria | Verification & Known Blockers |
|---|---|---|---|---|---|---|
| **P0-1: Phase 2A.1 TypeScript Spec Fix & Live PG Verification** | `IN_PROGRESS` | `apps/api/src/database.pg.spec.ts`, `schema-migration.spec.ts`, `prisma/schema.prisma`, `prisma/migrations/*`, `prisma/seed.ts` | CI PostgreSQL 16 service (or local PG 16) | TS errors in `database.pg.spec.ts` & `schema-migration.spec.ts` fixed locally; commit/push (once authorized) and execute `test:db` on CI PostgreSQL 16 (`migrate deploy` & repeat `seed.ts` already succeeded on CI in `0940c9a`). | `typecheck`, `lint`, `build`, `schema-migration.spec.ts`, and all 6 `database.pg.spec.ts` tests pass against PostgreSQL 16. | **Local Pass**: `db:generate`, `typecheck` (8/8), `lint` (8/8), `test` (26/26), `build` (4/4), `test:e2e` (3/3). **Blocker**: `test:db` fails locally (`Can't reach database server at localhost:5432`; no local PG/Docker). |
| **P0-2: Database Integrity Constraints Activation** | `PARTIALLY_IMPLEMENTED` | `prisma/migrations/20261207180000_init/migration.sql`, `bookings.service.ts`, `wallet.service.ts`, `consultations.service.ts` | P0-1 | Verify SQL exclusion/check constraints against live PG 16, AND wire `Booking.holdPaise`, `BookingSlot` transaction lock/error translation (`23P01`), `WalletTransactionType.BOOKING_RELEASE`, and `PoojaOrder.idempotencyKey` in services. | DB physically rejects overlapping reserved slots, negative wallet balance/over-lock, and duplicate pooja/refund replays. | Blocked on P0-1 live PG verification + Phase 2B service wiring. |
| **P0-3: Shared Types & Zod Contracts Sync (Phase 2A.2)** | `PARTIALLY_IMPLEMENTED` | `packages/types/src/index.ts`, `packages/validations/src/index.ts` | P0-1 | Export the 10 new Prisma enums in `@astrodev/types`; add all missing Zod request/query schemas (`autoRechargeConfigSchema`, `createSupportTicketSchema`, `updateAvailabilitySchema`, `prescribeRemediesSchema`, etc.) and required `idempotencyKey` on `poojaOrderSchema`. | Zero type drift between Prisma, API DTOs, Zod pipes, and frontends. | Pending (`packages/*` currently untouched except 2 `WalletTransactionType` members). |
| **P0-4: Authentication, Session Revocation & Per-Route Rate Limiting (Phase 2A.3)** | `PARTIALLY_IMPLEMENTED` | `auth.controller.ts`, `auth.service.ts`, `auth.guards.ts`, `app.module.ts`, `redis.service.ts`, `AdminProviders.tsx`, `lib/api.ts` | Redis (`ioredis`) | Make `POST /auth/logout` `@Public()`; cache revoked `sessionId` & suspended `userId` in Redis checked by `JwtAuthGuard`; add refresh reuse family revocation; replace in-memory throttler with Redis storage + add `@Throttle` on OTP/login/kundli/tickets; wire `401 -> /auth/refresh` + admin `credentials: 'include'`. | Suspended or logged-out users blocked within milliseconds; OTP bombing blocked; frontends refresh seamlessly. | Blocked on Phase 2A.1 + live Redis verification. |
| **P0-5: Resource Ownership (IDOR) & Input Validation Remediation** | `PARTIALLY_IMPLEMENTED` | `bookings.service.ts`, `astrologer-panel.module.ts`, `reviews.module.ts`, `users.module.ts`, `astrology.module.ts` | P0-3 | Check `birthProfileId` ownership in `createBooking`; enforce `session.astrologerId` ownership + Zod pipes in `astrologer-panel`; enforce `bookingId` ownership/COMPLETED/uniqueness in `POST /reviews`; protect user-owned `KundliReport` PDFs; throw `404` on 0-row deletes/reads in `UsersController`; prevent anonymous DB spam in `POST /astrology/kundli`. | Automated Supertest IDOR suite passes with `403`/`404` on every cross-user vector. | Zero code changes applied yet. |
| **P0-6: Availability Validation & Booking Overlap Safety** | `PARTIALLY_IMPLEMENTED` | `services.module.ts`, `bookings.service.ts` | P0-1, P0-2 | Fix paused-day `isActive: false` fallback bug (`09:00-21:00`) in `GET /astrologers/:id/slots`; check multi-shifts & interval overlap; enforce `slotMinutes >= 15`; validate booking/reschedule slots against availability + `astrologer.isOnline` for instant calls; fix `UTC` vs `IST` date selection in `book/page.tsx`. | Paused weekdays return `slots: []`; overlapping reservations fail with `409 SLOT_ALREADY_BOOKED`. | Zero fixes applied yet. |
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
Phase 2A.1 (Schema + SQL Migration + Seed Parity — TS FIXED & LOCAL CHECKS GREEN; AWAITING PG16 test:db IN CI)
   │
   ├──► Phase 2A.2 (Shared Enum & Zod Schema Sync in packages/types & packages/validations)
   │       │
   │       ▼
   └──► Phase 2A.3 (Auth Logout/Revocation, Redis Throttler, Cache Invalidation, IDOR Baseline)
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

**Next Task (`P0` Finish & Transition): Verify `test:db` on CI PostgreSQL 16, then Start Phase 2A.2.**

1. Commit and push the TypeScript guard fixes ([`apps/api/src/database.pg.spec.ts:174-179`](../apps/api/src/database.pg.spec.ts#L174-L179) and [`apps/api/src/schema-migration.spec.ts:144-149`](../apps/api/src/schema-migration.spec.ts#L144-L149)) and documentation updates when authorized.
2. Verify GitHub Actions CI passes all workflow steps, specifically `cd apps/api && bun run test:db` against PostgreSQL 16, and then mark **Phase 2A.1** `COMPLETED`.
3. Immediately proceed to **Phase 2A.2** (`packages/types` & `packages/validations` sync) followed by **Phase 2A.3** (Auth/Security/Redis baseline).

---

## 6. Verification Results (Executed 2026-12-11)

All checks below were executed on **2026-12-11** in `/home/shubh/AstroDev` after the final code edits (host tools: `bun 1.1.38`, `node v24.21.0`; no `docker`, `psql`, `postgres`, or `.env` present locally):

| Check | Command Executed | Result | Passed / Failed / Skipped | Notes & Environment Limitations |
|---|---|---|---|---|
| **Prisma Generate & Validate** | `bun run db:generate` & `cd apps/api && DATABASE_URL=... bunx prisma validate` | **PASS** | Client `v6.19.3` generated; Schema valid (`33` models, `17` enums) | `prisma validate` requires `DATABASE_URL` env var (`P1012` when omitted without `.env`); no live DB connection required. |
| **Monorepo Typecheck** | `bun run typecheck` | **PASS** (exit `0`) | Turbo: `8/8` successful (`3` fresh + `5` cached) | All 8 workspace typecheck tasks including `@astrodev/api` pass with strict `noUncheckedIndexedAccess: true`. |
| **Monorepo Lint** | `bun run lint` | **PASS** (exit `0`) | Turbo: `8/8` successful (`3` fresh + `5` cached) | `web` ESLint: `0` errors, `1` warning (`layout.tsx:33`); `admin` ESLint: `0` errors, `3` warnings (`layout.tsx:16,20`); `@astrodev/api` runs `tsc --noEmit` (`0` errors). |
| **Unit & Integration Tests (Offline)** | `NODE_ENV=test SKIP_DB_CONNECT=true SKIP_REDIS_CONNECT=true bun run test` | **PASS** (exit `0`) | **26/26 passed** across `6` files (`utils`: 6, `web`: 2, `api`: 18 including `schema-migration.spec.ts` 4/4) | **Mocked DB/Redis** (`SKIP_DB_CONNECT=true`, `SKIP_REDIS_CONNECT=true`); `database.pg.spec.ts` explicitly excluded by `apps/api/vitest.config.ts`. |
| **PostgreSQL Migration & Constraint Suite** | `bun run --cwd apps/api test:db` (and with `SKIP_DB_CONNECT=false DATABASE_URL=postgresql://astrodev:astrodev_secret@localhost:5432/astrodev?schema=public`) | **FAIL** (exit `1`) | `beforeAll` rejected; `6` tests skipped | Requires live PostgreSQL 16 (`DATABASE_URL`); fails with `Can't reach database server at localhost:5432` because PostgreSQL/Docker is unavailable locally. |
| **Monorepo Production Build** | `bun run build` | **PASS** (exit `0`) | Turbo: `4/4` successful (`@astrodev/api` `nest build`, `@astrodev/admin` `18` static pages, `@astrodev/web` `25` routes, `@astrodev/worker` cached `tsc`) | Complete clean production build across all 4 apps. |
| **Playwright E2E Smoke** | `bun run test:e2e` | **PASS** (exit `0`) | **3/3 passed** (`29.0s`) | Executed outside sandbox against `http://127.0.0.1:3000` (existing AstroDev server on port `3000` handled requests while `next dev -p 3000` logged `EADDRINUSE :::3000`). |
