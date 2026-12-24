# AstroDev — Backend Implementation, Database, Integration & Security Audit Plan

> Phase 2C.3 merged in [PR #10](https://github.com/singhshubham103codeclub/AstroDev/pull/10) at [`bba5d31`](https://github.com/singhshubham103codeclub/AstroDev/commit/bba5d31a95a69a997adb7f49a95086a825f16009). [Main CI 50036501337](https://github.com/singhshubham103codeclub/AstroDev/actions/runs/50036501337) passed. Phase 2C.4B merged in [PR #12](https://github.com/singhshubham103codeclub/AstroDev/pull/12) at [`480e56d`](https://github.com/singhshubham103codeclub/AstroDev/commit/480e56d). [Main CI 50481097561](https://github.com/singhshubham103codeclub/AstroDev/actions/runs/50481097561) passed. Phase 2C.4C merged in [PR #13](https://github.com/singhshubham103codeclub/AstroDev/pull/13) at [`0923d279`](https://github.com/singhshubham103codeclub/AstroDev/commit/0923d279). [Main CI 51622129198](https://github.com/singhshubham103codeclub/AstroDev/actions/runs/51622129198) passed. Phase 2C.5 merged in [PR #14](https://github.com/singhshubham103codeclub/AstroDev/pull/14) at [`2359f346`](https://github.com/singhshubham103codeclub/AstroDev/commit/2359f346). [Main CI 51628303200](https://github.com/singhshubham103codeclub/AstroDev/actions/runs/51628303200) passed. Phase 2C.6 adds admin booking lifecycle governance, bringing the inventory to **81** REST routes. Of 42 planned additions, **25** are implemented and **17** remain. All six core WebSocket events are preserved.

---

## 1. Database & Prisma Audit (`apps/api/prisma/`)

### 1.1 Schema and migration progression through Phase 2C.6

| Artifact | Pre-2A.1 Baseline (`bad373d`) | Current State (Phase 2C.6) | Remaining Gap |
|---|---|---|---|
| **Prisma Schema Models** | 26 models | 34 models and 18 enums including ConsultationAdjustment and AdjustmentStatus. | 81 REST routes implemented. 17 of 42 planned additions remain. |
| **SQL Migrations** | No migration history | Six migrations through `20261217130000_astrologer_earnings`. | Check legacy references and deploy before enabling the new API. |
| **Catalog Seed (`seed.ts`)** | Seeded 3 roles, 1 astrologer, 3 consultations, **2** poojas (`0` dossiers) | Seeds 3 roles, astrologer + 7-day availability, optional demo seeker, **13 services** (`3` consultations, **`6` poojas**, **`3` dossiers**, `1` tarot), today's Panchang, no seeded reviews, `PlatformSetting` (`global`), and `PromoCode`s (`WELCOME100`, `VEDIC150`) | `navagraha-shanti-pooja` price aligned at `310000` paise (`₹3,100`) across seed and frontend fallback. |
| **Migration, PG & Contract Test Specs** | None | 179 unit and mocked integration tests and 40 PostgreSQL 16 and Redis 7 tests, including socket revocation, concurrency and rollback. | See verification below. |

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
| **Redis Caching & Rate State** | `RedisService` (`apps/api/src/database/redis.service.ts`), `RedisThrottlerStorage`, `AuthSessionValidatorService` | **Implemented for Auth/Throttling** *(CI Redis 7 verified on PR)* | Redis revocation cache (`auth:revoked:session:*`), login lockout counters, and atomic Lua `RedisThrottlerStorage` implemented; platform invalidation implemented. Further catalog caching and `@socket.io/redis-adapter` remain in Phases 2C / Final. |
| **BullMQ Workers** | `JobsService` & `apps/worker/src/main.ts` | **Development adapter only** | `apps/worker/src/main.ts` only logs jobs via `console.log` with zero Prisma, email, SMS, payment, or PDF integration. |

---

## 3. Comprehensive P0 / P1 / P2 Task Assessment

### 3.1 Priority 0 (`P0`) — Production Blockers

| Task | Current Status | Relevant Files | Dependencies | Remaining Implementation Work | Acceptance Criteria | Verification & Known Blockers |
|---|---|---|---|---|---|---|
| **P0-1: Phase 2A.1 TypeScript Spec Fix & Live PG Verification** | `COMPLETED` | `apps/api/src/database.pg.spec.ts`, `schema-migration.spec.ts`, `prisma/schema.prisma`, `prisma/migrations/*`, `prisma/seed.ts` | CI PostgreSQL 16 service | All TS fixes committed (`fe3e049`) and verified in GitHub Actions CI (`48714970938` & `48823602798`). | `typecheck`, `lint`, `build`, `schema-migration.spec.ts`, and all 6 `database.pg.spec.ts` tests pass against PostgreSQL 16. | **CI Pass**: `48714970938` & `48823602798` (`migrate deploy`, repeat `db:seed`, `test:db` 6/6, `typecheck`, `lint`, `build`, Playwright). |
| **P0-2: Database Integrity Constraints Activation** | `PARTIALLY_IMPLEMENTED` | `prisma/migrations/20261207180000_init/migration.sql`, `bookings.service.ts`, `wallet.service.ts`, `astrology.service.ts`, `admin.module.ts`, `consultations.service.ts` | P0-1 | SQL exclusion/check constraints verified on PG 16 in CI; **Phase 2B.1** wired `Booking.holdPaise`, `BookingSlot` `23P01`, `BOOKING_RELEASE`; **Phase 2B.2** wired `PoojaOrder.idempotencyKey`, `Refund.idempotencyKey`, and `Payment.promoCode`. Remaining: Phase 2B.3 consultation overrun settlement. | DB physically rejects overlapping reserved slots, negative wallet balance/over-lock, and duplicate pooja/refund replays. | Phase 2B.1 PG checks passed; Phase 2B.2 `wallet-payments.pg.spec.ts` queued in PR CI. |
| **P0-3: Shared Types & Zod Contracts Sync (Phase 2A.2)** | `COMPLETED` | `packages/types/src/index.ts`, `packages/validations/src/index.ts`, `packages/validations/src/index.spec.ts`, `apps/api/src/shared-contracts.spec.ts`, `apps/web/src/app/pooja/page.tsx` | P0-1 | Exported all 17 Prisma enums + customer/astrologer/admin/platform/WS DTOs; added/hardened all Zod request/query schemas with `.strict()`, strict date/time/HTTPS/idempotency/integer-paise rules; synced `pooja/page.tsx` `idempotencyKey`; added 100 unit/parity tests. | Zero type drift between Prisma, API DTOs, Zod pipes, and frontends. | **Local Pass**: `db:generate`, `typecheck` (8/8), `lint` (8/8), `test` (126/126), `build` (4/4), `test:e2e` (3/3), `test:stitch` (12/12), `build:stitch`. |
| **P0-4: Authentication, Session Revocation & Per-Route Rate Limiting (Phase 2A.3)** | `COMPLETED` *(verified in CI [`49476429039`](https://github.com/singhshubham103codeclub/AstroDev/actions/runs/49476429039))* | `auth.controller.ts`, `auth.service.ts`, `session-security.service.ts`, `auth.guards.ts`, `csrf-origin.guard.ts`, `app-throttler.guard.ts`, `redis-throttler.storage.ts`, `consultations.gateway.ts`, `app.module.ts`, `main.ts`, `packages/utils/src/auth-refresh.ts`, `apps/web/src/lib/web-auth-client.ts`, `apps/admin/src/lib/admin-api.ts`, `AdminProviders.tsx` | PostgreSQL 16 + Redis 7 (`ioredis`) | Implemented `AuthSessionValidatorService` (JWT + `sessionId` + Redis fast revocation + fail-closed PostgreSQL live `UserSession`/`User`/`role` checks on HTTP & WS), additive `20261215120000_auth_session_family` migration, atomic refresh rotation with concurrency & grace-vs-theft `REUSE_DETECTED` family revocation, `@Public()` CSRF-protected logout supporting expired JWTs + matching cookie clearing, `RedisThrottlerStorage` + `@Throttle` + OTP cooldown + password brute-force lockout, strict CORS/proxy/CSRF checks, and shared single-flight `401 -> /auth/refresh` in web & admin. | Revoked, suspended, deleted, or role-changed users blocked immediately across instances without fail-open; concurrent refresh creates 1 session; genuine reuse revokes family; Redis throttling & CSRF active; frontends auto-refresh cleanly. | **Local + CI Pass**: Offline suites (`auth-security.spec.ts` `7/7`, `auth-refresh.test.ts` `5/5`, `web-auth-client.test.ts` `2/2`) and live PG 16 + Redis 7 CI run [`49476429039`](https://github.com/singhshubham103codeclub/AstroDev/actions/runs/49476429039) (`auth-security.pg.spec.ts` `4/4`, `database.pg.spec.ts` `6/6`) all passed. |
| **P0-5: Resource Ownership (IDOR) & Input Validation Remediation** | `PARTIALLY_IMPLEMENTED` | `bookings.service.ts`, `astrologer-panel.module.ts`, `reviews.module.ts`, `users.module.ts`, `astrology.module.ts` | P0-3 | **Completed in Phase 2B.1**: `birthProfileId` ownership check in `createBooking` (`403`/`404`) + Zod validation on `GET /astrologers/:id/slots` & `PATCH /astrologer-panel/availability`. Phase 2C.3 enforces panel ownership and validates presence and remedies. Remaining work covers user-owned `KundliReport` PDFs, `404` on 0-row deletes/reads in `UsersController`, and anonymous DB spam prevention in `POST /astrology/kundli`. | Automated Supertest IDOR suite passes with `403`/`404` on every cross-user vector. | Booking & availability vectors covered; review ownership and eligibility are covered in Phase 2C.2. Kundli and user checks remain. |
| **P0-6: Availability Validation & Booking Overlap Safety** | `COMPLETED` *(verified in CI [`49487716184`](https://github.com/singhshubham103codeclub/AstroDev/actions/runs/49487716184))* | `availability.service.ts`, `services.module.ts`, `bookings.service.ts`, `wallet.service.ts`, `astrologer-panel.module.ts`, `apps/web/src/lib/booking-time.ts`, `apps/web/src/app/book/page.tsx`, `apps/web/src/app/dashboard/page.tsx` | P0-1, P0-2 | Implemented `AvailabilityService` (IST calendar date resolution, disabled-day `slots: []`, multi-shift support & overlap rejection), active/verified astrologer & `isOnline` instant checks, full interval overlap + `23P01`/`P2002` `409 SLOT_ALREADY_BOOKED` translation in `createBooking` & `rescheduleBooking`, persisted `Booking.holdPaise` + `WalletTransactionType.BOOKING_RELEASE`, and IST date/local-slot handling in `book/page.tsx` & `dashboard/page.tsx`. | Paused weekdays return `slots: []`; overlapping reservations fail with `409 SLOT_ALREADY_BOOKED`; holds persist cleanly. | **Local + CI Pass**: Offline `booking-safety.spec.ts` (`5/5`) & `booking-time.test.ts` (`2/2`) and live PG 16 CI run [`49487716184`](https://github.com/singhshubham103codeclub/AstroDev/actions/runs/49487716184) (`booking-safety.pg.spec.ts` `3/3`, `database.pg.spec.ts` `6/6`) all passed. |
| **P0-7: Wallet Transaction Safety, Payment Verification, Webhook Idempotency & Pooja Idempotency** | `COMPLETED` *(merged PR `#6` `656b1d5`; live Razorpay keys pending external creds)* | `wallet.service.ts`, `wallet.module.ts`, `admin.module.ts`, `astrology.service.ts`, `default-providers.adapter.ts`, `apps/web/src/app/wallet/page.tsx`, `apps/web/src/lib/razorpay.ts`, `apps/admin/src/app/refunds/page.tsx` | P0-1, P0-3, P0-4 | Implemented `PlatformSetting.minRechargeInr` + DB `PromoCode` validation, `GET`/`PUT /wallet/auto-recharge`, `GET /admin/refunds`, `RefundTarget.WALLET` & `SOURCE_GATEWAY` refund flows, authoritative Razorpay `GET /v1/payments/:id` check, native webhooks, `PoojaOrder.idempotencyKey`, and Razorpay Checkout SDK. | Concurrent recharge verify/webhook & double pooja/refund submits credit/debit once. | Merged via PR `#6` (`656b1d5`); live Razorpay merchant credentials remain external dependency. |
| **P0-8: Consultation Billing Safety, Pause/Resume & WebSocket Room Unification** | `COMPLETED` *(merged PR `#7` `ce09d4c`; live A/V RTC SDK pending external creds)* | `consultations.service.ts`, `consultations.module.ts`, `billing-ticker.service.ts`, `consultations.gateway.ts`, `astrologer-panel.module.ts`, `astrologer-panel/page.tsx`, `consultation/[id]/*`, `consultation-helpers.ts` | P0-1, P0-4, P0-7 | Canonicalized WS/REST room to `ConsultationSession.id`; added `/pause` & `/resume`; excluded pause intervals in settlement; enforced `300s` free trial + `paidContinuationAuthorizedAt`; honored persisted `Booking.holdPaise`; added Redis-locked `ConsultationBillingTickerService` (`session:tick` & `session:end` auto-end); unified REST/WS chat + `clientMessageId` dedup + `REMEDY` RBAC; enforced `astrologerId` ownership on `/remedies`. | Both peers share canonical room `session.id`; pause excludes billing; 300s trial & low-balance auto-end cannot overcharge; remedies IDOR blocked. | Merged via PR [`#7`](https://github.com/singhshubham103codeclub/AstroDev/pull/7) (`ce09d4c`) with live PG 16 + Redis 7 CI green; live A/V RTC SDK remains external dependency. |

### 3.2 Priority 1 (`P1`) — Operational Completeness & Integrations

| Task | Current Status | Relevant Files | Dependencies | Remaining Implementation Work | Acceptance Criteria | Verification & Known Blockers |
|---|---|---|---|---|---|---|
| **P1-1: Customer & Admin Support Tickets** | `COMPLETED` (PR #8) | `apps/api/src/modules/support/*`, `admin.module.ts`, `apps/web/src/app/help/page.tsx`, `sanctuary.service.ts`, `support-helpers.ts`, `apps/admin/src/app/tickets/page.tsx`, `admin-api.ts` | P0-1, P0-3, P0-4 | Implemented authenticated `POST/GET /support/tickets`, `@Roles(ADMIN)` `GET/PATCH /admin/tickets`, workflow transitions + `409` CAS lock, `AdminAuditLog` + in-app `Notification`, and live `/help` & `/tickets` UIs. External Email/SMS ticket alerts await provider credentials. | Customer tickets & booking ownership persist in PostgreSQL; admin updates create atomic audit log & customer notification without conflicts or localStorage fallback. | Offline `support-tickets.spec.ts` (`3/3`) & `support-helpers.test.ts` (`3/3`) pass; live PG `support-tickets.pg.spec.ts` passed in main CI 49618099175; SMS/Email ticket dispatch awaits SMTP/MSG91 config. |
| **P1-2: Reviews Moderation, Histograms & Filtering** | `COMPLETED` | `ReviewsService`, customer and admin reviews pages | P0-1, P0-5 | Verified consultation evidence, moderation, low-rating alerts and public aggregates are wired. | Approval publishes, flagging and hiding unpublish. The same transaction updates profile ratings and logs decisions. | HTTP, PostgreSQL and browser tests cover the review lifecycle. |
| **P1-3 Astrologer operations** | `COMPLETED` | Astrologer panel, consultations, payouts and both clients | P0-1, P0-3, P0-8 | Linked profile, queue, rates, settlement, earnings, reconciliation and manual payout recording. | Net reservations and decisions serialize per astrologer. | Database concurrency, HTTP and browser tests. |
| **P1-4: Remaining Admin Portal APIs** | `PARTIALLY_IMPLEMENTED` | Admin and platform modules | P0-1..P0-8 | Phase 2C.4A implements live settings, Phase 2C.4B adds customer status and revocation (PR #12, `480e56d`), Phase 2C.4C adds astrologer governance (PR #13, `0923d279`), Phase 2C.5 adds service catalog governance (PR #14, `2359f346`), and Phase 2C.6 adds admin booking lifecycle governance (`PATCH /admin/bookings/:id/status` + filtered `GET /admin/bookings`). Moderation, adjustments, broadcasts and reporting remain separate work. |
| **P1-5: Dossier Ordering & Astrology History APIs** | `PARTIALLY_IMPLEMENTED` | `astrology.module.ts`, `astrology.service.ts`, `services/page.tsx`, `tarot/page.tsx`, `pooja/page.tsx` | P0-1, P0-7 | Implement `POST/GET /astrology/dossiers`, `GET /astrology/kundli/:id`, `GET /astrology/tarot`, `GET /astrology/pooja`; align Tarot 6-card `CELTIC_CROSS` + randomness; clear `localStorage` history adapters. | Paid dossiers debit atomically and generate PDFs; tarot/pooja histories persist across devices. | `DossierOrder` exists locally in schema only. |
| **P1-6: BullMQ Worker Processing** | `PARTIALLY_IMPLEMENTED` *(Stub only)* | `apps/worker/src/main.ts`, `apps/api/src/jobs/jobs.module.ts` | P0-7, P1-7 | Connect worker to Prisma + Email/SMS/Payment/Storage adapters; process `astrodev-notifications`, `astrodev-reconciliation`, Dossier PDF generation, and stuck session sweeper. | Worker executes real side-effects with retry/DLQ safety instead of `console.log`. | Needs standalone Prisma/integration bootstrap inside `apps/worker`. |
| **P1-7: External Provider Transports & Client SDKs** | `PARTIALLY_IMPLEMENTED` *(External)* | `default-providers.adapter.ts`, `apps/web/src/app/wallet/page.tsx`, `call/page.tsx` | External accounts & keys | Implement `@aws-sdk/client-s3` storage adapter; add `nodemailer` SMTP or align `.env.example` to Resend; add MSG91 DLT `template_id`; wire LiveKit server + `@livekit/components-react` client SDK & Razorpay Checkout JS SDK. | Live test recharge, OTP SMS/Email, S3 PDF storage, and live 2-party A/V call succeed end-to-end. | Blocked on external sandbox credentials & client SDK installation (`@livekit/*`, `@aws-sdk/client-s3`). |

### 3.3 Priority 2 (`P2`) — Optimization & Enhancements

| Task | Current Status | Relevant Files | Remaining Implementation Work | Acceptance Criteria |
|---|---|---|---|---|
| **P2-1: Caching & Cache Invalidation** | `PARTIALLY_IMPLEMENTED` | RedisService, PlatformService | Settings invalidate after commit. Broader catalog caching remains separate. | PostgreSQL validates every configuration read. |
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

## 5. Phase 2C.3 deployment and reconciliation

Deploy `20261217130000_astrologer_earnings` before rolling out the API. Pause settlement writes during rollout so older processes cannot finish sessions without a snapshot. The migration checks for conflicting transfer references and aborts atomically on duplicates. Identify conflicts before deployment with the following query and resolve them against bank records.

```sql
SELECT upper(btrim(gateway_reference)), count(*)
FROM astrologer_payouts WHERE gateway_reference IS NOT NULL
GROUP BY 1 HAVING count(*) > 1;
```

Only completed, positive-duration consultations with a matching completed booking and a single matching customer wallet debit contribute earnings. The migration snapshots the global commission for eligible historical rows. Each new settlement stores the configured percentage. For each consultation, subtract applied adjustments from the charge, multiply the result by the snapshot percentage, then round once to the nearest paise with ties rounded up. Unrelated recharge refunds have no effect.

### Confirmed consultation deductions

Run the internal command with restricted database access. Supply the active administrator's user ID, the canonical session ID, a unique evidence reference and a positive integer deduction in paise. Never include banking credentials. The default is a dry run.

```bash
bun run --cwd apps/api earnings:reconcile --operatorId "$ADMIN_ID" --sessionId "$SESSION_ID" --amountPaise 12500 --evidenceReference "$EVIDENCE_REF" --dry-run
```

Replace `--dry-run` with `--apply` after verifying evidence. The command checks charge eligibility and cumulative deductions and locks the astrologer row, as do requests and decisions. It records operator, amount, evidence, timestamps and audit history. A deduction that would leave reservations or settled payouts uncovered stays PENDING. Further withdrawals and settlements are blocked. Rejections remain possible for untransferred requests. Once new earnings or released reservations restore coverage, rerun the same evidence and amount with `--apply`. Repeating an applied deduction is harmless. Conflicting reuse fails. Completed transfers are never reversed automatically.

### Manual disbursement

Check the current request, recipient and amount in bank records before recording a transfer in `/payouts`. Only record a completed transfer with its unique reference and explicit verification. The console does not perform bank transfers. Reconcile uncertain bank outcomes before any further action. A different administrator must handle personal requests. Audit entries exclude raw references, bank labels and free-text reasons. In-app alerts are persisted. Bank automation, external notification transport and live media integration remain outside this release.

## 6. Phase 2C.2 verification

[PR #9](https://github.com/singhshubham103codeclub/AstroDev/pull/9) passed [CI run 49991271485](https://github.com/singhshubham103codeclub/AstroDev/actions/runs/49991271485) on `7d7e524`, including PostgreSQL 16, Redis 7, production builds and Playwright. Phase 2C.2 merged in [PR #9](https://github.com/singhshubham103codeclub/AstroDev/pull/9) at [`8f323dd`](https://github.com/singhshubham103codeclub/AstroDev/commit/8f323ddb4af7b8ec2e57c6e1f38f33d12c708078). [Main CI 49992582330](https://github.com/singhshubham103codeclub/AstroDev/actions/runs/49992582330) passed.

| Check | Local result |
|---|---|
| Prisma generation and isolated migration deployment | Passed, including repeat deployment and seed |
| Typecheck and lint | 8/8 tasks each, four existing Next.js font warnings |
| Unit and HTTP tests | 174/174 across 20 files |
| PostgreSQL 16 and Redis 7 | 25/25 across seven files |
| Production build | 4/4 applications |
| Playwright | 7/7 including browser tests with intercepted review APIs |
| Stitch | 30/30 tests and preview build |

Deploy the migration before rolling out the API and customer forms together. Legacy clients omitting the booking ID receive 400. The existing in-app notification table is authoritative for low-rating alerts. The worker remains responsible for external transport.

## 7. Phase 2C.4A deployment and recovery

Deploy all API instances before enabling the new UI or switching on maintenance. Older instances do not enforce suspension. No migration is needed. Startup and configuration reads insert the global row only if absent. Existing seed values are preserved.

Read the administrator summary, PATCH the observed version and verify the public banner and mode on another instance. Monitor 503 error codes, cache connectivity, audit inserts, payment confirmations and session settlement. Keep workers and payment callbacks running. Recover by reloading the latest administrator summary and saving `maintenanceMode: false`. Clear the notice separately if desired. Verify public reads and the audit entry before rolling back to any older API.

The [maintenance policy](API_CONTRACTS.md#maintenance-policy) lists exactly which operations pause. Redis failure increases database load. PostgreSQL remains required. An already dispatched gateway order can expire unused, and an open foreground tab can take 30 seconds to refresh. The backend enforces changes at commit regardless of browser refresh.

## 8. Phase 2C.4B deployment and recovery

Deploy all API instances before enabling the live customer controls. Older instances lack the session issuance lock and protected socket delivery checks. No migration or backfill is needed. Monitor Redis subscription failures and failed revocation writes. PostgreSQL remains authoritative when Redis is unavailable. During a pub/sub outage an idle remote socket can stay connected until its next event or delivery check.

To reverse an incorrect suspension, reactivate the customer and require a new login. Never clear session revocations. Customer access changes do not settle consultations or change billing. Merged in [PR #12](https://github.com/singhshubham103codeclub/AstroDev/pull/12) at [`480e56d`](https://github.com/singhshubham103codeclub/AstroDev/commit/480e56d) ([Main CI 50481097561](https://github.com/singhshubham103codeclub/AstroDev/actions/runs/50481097561)).

## 9. Phase 2C.4C deployment and operations

No database migration is required. Deploy the API before enabling the updated `/astrologers` console. `PATCH /api/v1/admin/astrologers/:id` coordinates with `BookingsService`'s `FOR SHARE` lock using `FOR UPDATE`, writes `AdminAuditLog` (`ASTROLOGER_UPDATED`) atomically with changed before/after values and `changedFields`, and invalidates primary catalog Redis keys after commit. Existing confirmed bookings, active consultations, payments, payouts, and earnings remain immutable when tariffs or verification status change. Merged in [PR #13](https://github.com/singhshubham103codeclub/AstroDev/pull/13) at [`0923d279`](https://github.com/singhshubham103codeclub/AstroDev/commit/0923d279) ([Main CI 51622129198](https://github.com/singhshubham103codeclub/AstroDev/actions/runs/51622129198)).

## 10. Phase 2C.5 deployment and cache consistency

No database migration is required. Deploy the updated API before rolling out the updated Admin `/services` and public `/services`/`/pooja` views. Service mutations serialize with `FOR UPDATE`, preserve `isActive` during edits, write atomic `AdminAuditLog` rows (`SERVICE_UPSERTED` / `SERVICE_TOGGLED`), and delete `services:list:all` plus previous and updated category keys after commit without using `KEYS` or `FLUSHALL`. `BookingsService.createBooking` and `AstrologyService.createPoojaOrder` re-verify active eligibility and pricing under `FOR SHARE` in PostgreSQL, keeping purchases safe even during Redis outages or stale cache TTLs.
