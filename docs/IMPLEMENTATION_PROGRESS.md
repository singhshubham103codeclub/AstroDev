# AstroDev Implementation Progress

> **Primary Project Progress Tracker** — All statuses below are verified directly against source files, git state, and executed verification commands.

---

## 1. Project Status

- **Last Verified Date**: `2026-12-15`
- **Baseline `origin/main` SHA**: [`d41f18d`](../.git/refs/heads/main)
- **Active Feature Branch**: `feat/phase-2b2-wallet-payments` (branched from `main` at `d41f18d`)
- **Current Development Phase**: **Phase 2B.2** (Wallet, Payments, Refunds, and Financial Safety — `IN_PROGRESS` locally; awaiting live PostgreSQL 16 CI verification)
- **Completed Milestones**:
  - `Phase 0` — Project requirements and design (`COMPLETED`)
  - `Phase 1` — Architecture, monorepo and frontend (`COMPLETED`)
  - `Phase 2 Audit` — Backend API audit and planning (`COMPLETED`)
  - `Phase 2A.1` — Database schema and migrations (`COMPLETED` — verified in GitHub Actions CI run [`48714970938`](https://github.com/singhshubham103codeclub/AstroDev/actions/runs/48714970938) on `fe3e049` and run [`48823602798`](https://github.com/singhshubham103codeclub/AstroDev/actions/runs/48823602798) on `main` `8e8037b`)
  - `Phase 2A.2` — Shared contracts and Zod validation (`COMPLETED` — merged into `main` PR #3)
  - `Phase 2A.3` — Authentication and security foundation (`COMPLETED` — verified in GitHub Actions CI run [`49476429039`](https://github.com/singhshubham103codeclub/AstroDev/actions/runs/49476429039) including live PostgreSQL 16 + Redis 7 `test:db` `10/10`, merged into `main` `6d9df24`)
  - `Phase 2B.1` — Booking ownership, availability validation, and double-booking protection (`COMPLETED` — verified in GitHub Actions CI run [`49487716184`](https://github.com/singhshubham103codeclub/AstroDev/actions/runs/49487716184) including live PostgreSQL 16 + Redis 7 `test:db` `13/13`, merged into `main` `d41f18d`)
- **In-Progress / Partially Implemented Milestones**:
  - `Phase 2B.2` (`IN_PROGRESS` — code, additive migration `20261215150000_payment_promo_code`, 3 new REST routes (`59` total / `39` missing remaining), and offline tests complete; pending PR CI live PG `test:db`; live Razorpay merchant keys not yet tested)
  - `Phase 2B.3`, `Phase 2C`, `Phase 2D` (`PARTIALLY_IMPLEMENTED` — remaining Phase 2 operational endpoints (`39` missing REST, `2` missing WS) scheduled next)
- **Not Started Milestones**:
  - `Final Phase` — Production readiness and deployment (`NOT_STARTED`)

---

## 2. Phase Tracking

Status definitions: `COMPLETED` | `IN_PROGRESS` | `PARTIALLY_IMPLEMENTED` | `NOT_STARTED` | `BLOCKED`
*(A milestone is marked `COMPLETED` only when all acceptance criteria are verified in code and checks.)*

| Phase | Description | Status | Verified Summary |
|---|---|---|---|
| **Phase 0** | Project requirements and design | `COMPLETED` | Extracted 24 Stitch HTML screens & 4 PNG assets into `docs/design-reference/`; authored initial Architecture, Database, API, Design System, Integrations, and Technical Decisions docs. |
| **Phase 1** | Architecture, monorepo and frontend | `COMPLETED` | Turborepo monorepo (`apps/web`, `apps/admin`, `apps/api`, `apps/worker`, `packages/*`), `@astrodev/ui` design system, 25 `apps/web` page routes, 15 `apps/admin` routes, NestJS 11-module API scaffold (56 endpoints), BullMQ worker scaffold, and initial 26-model Prisma schema built and verified. |
| **Phase 2 Audit** | Backend API audit and planning | `COMPLETED` | Audited all 56 REST endpoints, `/consultations` WS gateway, frontend `localStorage` adapters, 26-model schema, security posture, and external providers; authored `API_INVENTORY.md`, `API_GAP_ANALYSIS.md`, `API_CONTRACTS.md`, and `BACKEND_IMPLEMENTATION_PLAN.md`. |
| **Phase 2A.1** | Database schema and migrations | `COMPLETED` | Extended `schema.prisma` to **33 models** & **17 enums**; created `20261207180000_init/migration.sql` with `btree_gist` slot overlap exclusion & `wallets` `CHECK` constraints; updated `seed.ts` & `ci.yml`; fixed `database.pg.spec.ts` & `schema-migration.spec.ts`. Verified green in GitHub Actions CI ([`48714970938`](https://github.com/singhshubham103codeclub/AstroDev/actions/runs/48714970938) & [`48823602798`](https://github.com/singhshubham103codeclub/AstroDev/actions/runs/48823602798)): database migration deployed successfully, repeat seed checks passed, all 6 live PostgreSQL constraint tests passed, and typecheck, lint, build, and Playwright passed. |
| **Phase 2A.2** | Shared contracts and Zod validation | `COMPLETED` | Exported all **17** Prisma enums (`10` newly added) + customer/astrologer/admin/platform/WS DTOs in `packages/types/src/index.ts`; implemented and hardened all request/query Zod schemas in `packages/validations/src/index.ts` (strict unknown-field rejection, integer-paise bounds, strict calendar/time/HTTPS/idempotency rules, `z.infer` input types); updated `apps/web/src/app/pooja/page.tsx` for required `idempotencyKey`; added 96 validation tests (`packages/validations/src/index.spec.ts`) and 4 Prisma/pipe/envelope parity tests (`apps/api/src/shared-contracts.spec.ts`). Note: REST controllers remain at `56` existing / `0 / 42` new. |
| **Phase 2A.3** | Authentication and security foundation | `COMPLETED` | Implemented `AuthSessionValidatorService` (JWT + `sessionId` + Redis fast-revocation + fail-closed PostgreSQL `UserSession`/`User`/live-role checks across HTTP & WS gateway), additive `20261215120000_auth_session_family` migration with atomic refresh rotation + grace/theft `REUSE_DETECTED` family revocation, `@Public()` CSRF-protected logout supporting expired access tokens + consistent cookie clearing, `RedisThrottlerStorage` atomic Lua throttling + per-route auth `@Throttle` + OTP cooldown + password brute-force lockout, `CsrfOriginGuard` + `TRUST_PROXY` + strict `CORS_ORIGINS`, and shared `createAuthFetchClient` single-flight `401 -> /auth/refresh` in `apps/web` & `apps/admin`. Verified green in GitHub Actions CI run [`49476429039`](https://github.com/singhshubham103codeclub/AstroDev/actions/runs/49476429039) (`migrate deploy`, repeat seed, typecheck, lint, `test:db` `10/10` on live PG 16 + Redis 7, build, Playwright `3/3`). |
| **Phase 2B.1** | Services, availability and bookings | `COMPLETED` | Implemented [`AvailabilityService`](../apps/api/src/modules/services/availability.service.ts) (IST weekday resolution, disabled-day `slots: []`, multi-shift sorting & overlap rejection, interval overlap slot checks, Zod slot-query/rule validation), `birthProfileId` ownership check (`403`/`404`), `astrologer.isOnline` instant-booking enforcement, recursive Prisma `P2002` + PostgreSQL SQLSTATE `23P01` (`booking_slots_no_overlap_excl`) -> `409 SLOT_ALREADY_BOOKED` translation across `createBooking` & `rescheduleBooking`, persisted `Booking.holdPaise` + `WalletTransactionType.BOOKING_RELEASE`, IST booking date handling in `book/page.tsx` & `dashboard/page.tsx` (`booking-time.ts`), and offline + live PG suites. Verified green in GitHub Actions CI run [`49487716184`](https://github.com/singhshubham103codeclub/AstroDev/actions/runs/49487716184) (`13/13` live PG/Redis `test:db` including `booking-safety.pg.spec.ts` `3/3`; existing endpoints hardened, `0 / 42` new REST). |
| **Phase 2B.2** | Wallet, payments and financial safety | `IN_PROGRESS` | Implemented DB-driven `PlatformSetting.minRechargeInr` + `PromoCode` policy validation (`Payment.promoCode` via `20261215150000_payment_promo_code`), `GET`/`PUT /wallet/auto-recharge` (`PREFERENCE_ONLY_UNCONFIGURED`), server-filtered `/wallet/transactions`, authoritative Razorpay `GET /v1/payments/:id` capture verification, native Razorpay webhooks (`payment.captured`, `payment.failed`, `refund.*`), `RefundTarget.WALLET` & `SOURCE_GATEWAY` refund flows + `GET /admin/refunds`, `PoojaOrder.idempotencyKey` + `navagraha-shanti-pooja` price alignment (`310000`), Razorpay Checkout JS SDK in `wallet/page.tsx`, and live `/admin/refunds` console (`59` REST total / `39` missing remaining). Offline suites (`155/155`) pass; live PG `wallet-payments.pg.spec.ts` queued in PR CI; live Razorpay merchant keys pending. |
| **Phase 2B.3** | Consultation lifecycle and WebSockets | `PARTIALLY_IMPLEMENTED` | `start`/`get`/`messages`/`end`/`media-token` and WS `session:join`/`message`/`typing`/`reconnect` exist; **missing** `POST /pause` & `/resume`, WS `session:tick` & `session:end`, 300s free-trial cap, overrun accounting, `Astrologer.totalConsultations` increment, `session.id` vs `bookingId` room unification, `REMEDY` role guard, and LiveKit/Agora client SDK. |
| **Phase 2C** | Remaining operational backend modules | `PARTIALLY_IMPLEMENTED` | Basic `reviews`, `astrologer-panel` (4 routes), and `admin` (7 routes) exist; **missing** Support Tickets module, `GET /platform/config`, Tarot/Pooja/Dossier endpoints, Kundli detail/S3 PDF/city-aware Panchang/calculator branching, 5 Astrologer Panel endpoints, 16 Admin endpoints, real `AdminAuditLog` `beforeJson`/`ipAddress`, Redis cache invalidation, and real `apps/worker` job handlers. |
| **Phase 2D** | Frontend-backend integration | `PARTIALLY_IMPLEMENTED` | Customer auth, bookings, wallet passbook, kundli, matching, love calc, reviews, and live chat connect to APIs (with offline fallbacks); `tarot`, `pooja`, `help`, `wallet` auto-recharge, `astrologer-panel` profile/mark-done/payouts, and 10+ `apps/admin` pages still persist to `localStorage` adapters; missing 401 silent `/auth/refresh`, `credentials: 'include'` in `admin-api.ts`, Razorpay Checkout, and LiveKit SDK. |
| **Final Phase** | Production readiness and deployment | `NOT_STARTED` | `infrastructure/docker/Dockerfile.*` and `.github/workflows/ci.yml` exist; production deployment guide, reverse-proxy/TLS manifests, live external provider verification, Redis horizontal adapters (`@socket.io/redis-adapter`, Redis throttler), and full-stack live E2E remain unstarted. |

---

## 3. Implementation Evidence for Completed Milestones

### Phase 0 — Project Requirements and Design (`COMPLETED`)
- **Implemented Functionality**: Full design-token, typography, asset, and 24-screen layout extraction from Stitch HTML references plus baseline specification suite.
- **Relevant Files**:
  - [`docs/design-reference/extracted-assets/`](./design-reference/extracted-assets/) (4 PNG assets mirrored in `apps/web/public/images/`)
  - [`docs/DESIGN_SYSTEM.md`](./DESIGN_SYSTEM.md), [`docs/PROJECT_PLAN.md`](./PROJECT_PLAN.md), [`docs/TECHNICAL_DECISIONS.md`](./TECHNICAL_DECISIONS.md)
- **Database / API / Tests**: Specification-only phase (zero runtime regressions).
- **Verification**: All 24 screen routes and design tokens mapped to `apps/web` routes and `packages/config/tailwind.preset.ts`.

### Phase 1 — Architecture, Monorepo and Frontend (`COMPLETED`)
- **Implemented Functionality**:
  - Shared `@astrodev/ui` design system (`Button`, `Card`, `Charts`, `Input`, `Modal`, `Table`, `Tabs`, `Toast`, offline-safe `MaterialIcon`).
  - Complete `apps/web` application (**25 application page routes**: 24 customer routes + `/astrologer-panel`), including deterministic Vedic calculations via `@astrodev/utils` (`astronomy-engine`).
  - Complete `apps/admin` application (**15 operational routes**) with live API integration for core metrics/listings and interactive sandbox preview mode.
  - Baseline `apps/api` NestJS backend (**56 REST endpoints** across 11 modules + `/consultations` Socket.IO gateway) and `apps/worker` BullMQ scaffold.
- **Relevant Source Files**:
  - [`apps/web/src/app/`](../apps/web/src/app/), [`apps/admin/src/app/`](../apps/admin/src/app/), [`apps/api/src/`](../apps/api/src/), [`apps/worker/src/main.ts`](../apps/worker/src/main.ts)
  - [`packages/ui/src/`](../packages/ui/src/), [`packages/utils/src/vedic-engine.ts`](../packages/utils/src/vedic-engine.ts), [`packages/validations/src/index.ts`](../packages/validations/src/index.ts), [`packages/types/src/index.ts`](../packages/types/src/index.ts), [`packages/config/`](../packages/config/)
- **Tests & Verification Results**:
  - Baseline suites pass cleanly (`@astrodev/utils` 6/6, `@astrodev/web` 2/2, `api.spec.ts` 8/8, `booking-wallet.spec.ts` 6/6).

### Phase 2 Audit — Backend API Audit and Planning (`COMPLETED`)
- **Implemented Functionality**: Full codebase and schema audit producing synchronized baseline contracts, gap matrices, and prioritized implementation plan.
- **Relevant Files**:
  - [`docs/API_INVENTORY.md`](./API_INVENTORY.md) (56 existing REST, 42 missing REST, 4 existing / 2 missing WS events)
  - [`docs/API_GAP_ANALYSIS.md`](./API_GAP_ANALYSIS.md) (page-by-page `apps/web` & `apps/admin` integration mapping)
  - [`docs/API_CONTRACTS.md`](./API_CONTRACTS.md) (contracts for 42 missing REST, 2 WS events & remediations)
  - [`docs/BACKEND_IMPLEMENTATION_PLAN.md`](./BACKEND_IMPLEMENTATION_PLAN.md) (P0/P1/P2 roadmap, security & provider audit)

### Phase 2A.1 — Database Schema & Baseline Migration (`COMPLETED`)
- **Implemented Functionality**:
  - Extended [`apps/api/prisma/schema.prisma`](../apps/api/prisma/schema.prisma) from 26 to **33 models** and **17 enums**.
  - Created baseline PostgreSQL 16 migration [`apps/api/prisma/migrations/20261207180000_init/migration.sql`](../apps/api/prisma/migrations/20261207180000_init/migration.sql) and `migration_lock.toml` enforcing `btree_gist` overlap exclusion (`booking_slots_no_overlap_excl`), slot interval validity (`booking_slots_valid_range_check`), and 3 `wallets` `CHECK` constraints.
  - Updated [`apps/api/prisma/seed.ts`](../apps/api/prisma/seed.ts) to idempotently seed 6 Poojas, 3 Dossiers, `PlatformSetting` (`global`), and `PromoCode`s (`WELCOME100`, `VEDIC150`).
  - Added [`apps/api/src/schema-migration.spec.ts`](../apps/api/src/schema-migration.spec.ts) (`4/4`) and [`apps/api/src/database.pg.spec.ts`](../apps/api/src/database.pg.spec.ts) (`6/6`).
- **CI Verification Evidence**:
  - GitHub Actions CI run [`48714970938`](https://github.com/singhshubham103codeclub/AstroDev/actions/runs/48714970938) (on `fe3e049`) and [`48823602798`](https://github.com/singhshubham103codeclub/AstroDev/actions/runs/48823602798) (on `main` `8e8037b`): both succeeded across all steps — `prisma migrate deploy` (including repeat deploy + status check), repeat `db:seed`, `typecheck`, `lint`, `test`, `test:db` (all 6 live PostgreSQL 16 constraint tests passed), `build`, and `test:e2e` (Playwright).

### Phase 2A.2 — Shared Contracts & Zod Validation (`COMPLETED`)
- **Implemented Functionality**:
  - Exported the 10 missing Prisma enums (`AstrologerVerificationStatus`, `TicketStatus`, `PayoutStatus`, `DossierOrderStatus`, `BroadcastAudience`, `BroadcastChannel`, `BroadcastStatus`, `PromoBonusType`, `RefundTarget`, `ReviewModerationStatus`) alongside the 7 core enums in [`packages/types/src/index.ts`](../packages/types/src/index.ts), bringing `@astrodev/types` to full 17/17 Prisma enum parity.
  - Added documented shared TypeScript request/response/filter DTO interfaces across Customer, Astrologer, Admin, Platform, and WebSocket contracts while preserving all existing public types and omitting sensitive credentials/hashes/keys from response contracts.
  - Implemented and hardened all Phase 2 Zod schemas in [`packages/validations/src/index.ts`](../packages/validations/src/index.ts) with `.strict()` unknown-field rejection on mutation schemas, safe integer-paise monetary bounds, real Gregorian calendar/time/ISO-datetime validation, HTTPS URL validation, strict idempotency-key validation (`poojaOrderSchema` required, `processRefundSchema` optional with `RefundTarget`), and exported `z.infer` types.
  - Updated [`apps/web/src/app/pooja/page.tsx`](../apps/web/src/app/pooja/page.tsx) to include `idempotencyKey` on Pooja order submissions.
- **Tests & Verification Results (Executed `2026-12-14` on `feat/phase-2a2-shared-contracts`)**:
  - `bun run db:generate`: Prisma Client `v6.19.3` generated cleanly.
  - `bun run typecheck`: **8/8** workspace tasks passed (`strict` + `noUncheckedIndexedAccess`).
  - `bun run lint`: **8/8** workspace tasks passed (`0` errors; 4 pre-existing Next.js font warnings in `layout.tsx`).
  - `bun run test` (`NODE_ENV=test SKIP_DB_CONNECT=true SKIP_REDIS_CONNECT=true`): **126/126** tests passed across 8 files (`@astrodev/validations` `96/96`, `@astrodev/api` `22/22` including `shared-contracts.spec.ts` `4/4` and `schema-migration.spec.ts` `4/4`, `@astrodev/utils` `6/6`, `@astrodev/web` `2/2`).
  - `bun run build`: **4/4** app builds succeeded (`@astrodev/api`, `@astrodev/admin`, `@astrodev/web`, `@astrodev/worker`).
  - `bun run test:e2e`: **3/3** Playwright smoke tests passed (`38.6s` local; `3.4s` in CI).
  - **GitHub Actions CI ([`49487716184`](https://github.com/singhshubham103codeclub/AstroDev/actions/runs/49487716184) on `2d596a6`, PR [`#5`](https://github.com/singhshubham103codeclub/AstroDev/pull/5))**: **ALL PASSED** — repeat `prisma migrate deploy`, repeat `db:seed`, `typecheck`, `lint`, offline `test` (**`147/147` passed**), live PostgreSQL 16 + Redis 7 `test:db` (**`13/13` passed** across 3 files: `database.pg.spec.ts` `6/6`, `booking-safety.pg.spec.ts` `3/3`, `auth-security.pg.spec.ts` `4/4`), `build`, and Playwright `test:e2e` (**`3/3` passed**).
  - `bun run test:stitch` (**12/12**) & `bun run build:stitch`: Stitch preview tests and build passed cleanly without modifying visual design.
  - Note: Phase 2A.2 adds shared types and schemas only; REST endpoints remain `56` existing / `0 / 42` new implemented in controllers.

### Phase 2A.3 — Authentication & Security Foundation (`COMPLETED`)
- **Implemented Security Architecture**:
  - **Session Lifecycle (`AuthSessionValidatorService`, `JwtAuthGuard`, `ConsultationsGateway`)**: Requires signed `sessionId` claim on every access token; checks monotonic Redis key `auth:revoked:session:<id>` for cross-instance speed while ALWAYS verifying `UserSession` (`revokedAt`, `expiresAt`) and live `User` (`isActive`, `deletedAt`, `role.code`) in PostgreSQL when Redis misses or is unavailable (fail-closed authorization). WebSocket handshakes and live room actions validate tokens via the same service.
  - **Refresh Token Rotation & Reuse Detection**: Additive migration [`20261215120000_auth_session_family/migration.sql`](../apps/api/prisma/migrations/20261215120000_auth_session_family/migration.sql) adds `familyId`, `parentSessionId`, `replacedBySessionId`, `rotatedAt`, `revokedReason`, and `reuseAttempts` to `UserSession`. Tokens are hashed via domain-separated HMAC-SHA256 (`JWT_REFRESH_SECRET`). Atomic `$transaction` CAS rotates `S1 -> S2` cleanly, prevents duplicate active sessions under concurrent races, allows at most 1 untouched-child retry with matching User-Agent/IP inside `AUTH_REFRESH_REUSE_GRACE_MS` (`5000ms`), and revokes the entire `familyId` (`REUSE_DETECTED`) in PostgreSQL + Redis on any genuine reuse or stolen replay.
  - **Hardened Logout**: `POST /api/v1/auth/logout` is `@Public()` (protected by `CsrfOriginGuard`), revokes via refresh token (body or HTTP-only cookie) OR signed access token (verified with `ignoreExpiration: true`), propagates `auth:revoked:session:<id>` to Redis immediately, clears both cookies with matching attributes (`httpOnly`, `sameSite: 'lax'`, `path: '/'`, optional `COOKIE_DOMAIN`, `secure` in prod), and returns `{ loggedOut: true }` idempotently without leaking token validity.
  - **Redis-Backed Rate Limiting & Brute-Force Protection**: [`RedisThrottlerStorage`](../apps/api/src/common/throttling/redis-throttler.storage.ts) uses an atomic Lua `EVAL` script shared across API instances (falling back cleanly to bounded in-memory throttling unless `RATE_LIMIT_FAIL_CLOSED=true`), paired with [`AppThrottlerGuard`](../apps/api/src/common/throttling/app-throttler.guard.ts) keying trusted `req.ip` (`TRUST_PROXY`), normalized identifier digests, refresh-token digests, and user/session IDs. Strict `@Throttle` rules protect `otp/request` (`5/60s`), `otp/verify` (`10/60s`), `login` (`10/60s` + 5-failure lockout), `register` (`5/300s`), `refresh` (`30/60s`), and `logout` (`30/60s`), alongside `OTP_RESEND_COOLDOWN_SECONDS` (`30s`).
  - **Browser, Cookie & CSRF Security**: Express `trust proxy` configured via `TRUST_PROXY`; `validateEnv` rejects wildcard/empty `CORS_ORIGINS` in production; [`CsrfOriginGuard`](../apps/api/src/common/guards/csrf-origin.guard.ts) blocks disallowed `Origin`/`Referer`/`Sec-Fetch-Site: cross-site` mutations and enforces `application/json` / `X-Requested-With` / `X-CSRF-Token` on cookie-backed state-changing requests.
  - **Frontend & Admin Auto-Refresh**: Shared [`createAuthFetchClient`](../packages/utils/src/auth-refresh.ts) powers [`web-auth-client.ts`](../apps/web/src/lib/web-auth-client.ts) (`apps/web`) and [`admin-api.ts`](../apps/admin/src/lib/admin-api.ts) (`apps/admin`, now using `credentials: 'include'`) with single-flight `401 -> /auth/refresh`, max 1 retry, auth-route exclusion, safe non-idempotent POST/PATCH non-replay without `idempotencyKey`, and strict `UserRole.ADMIN` session cleanup in `AdminProviders.tsx`. Refresh tokens are never stored in browser storage.
- **Remaining Security Limitations (Scheduled Next)**:
  - Live external SMS/Email delivery (MSG91 DLT `template_id` / SMTP `nodemailer`), `@socket.io/redis-adapter` for multi-pod WebSocket pub/sub broadcast, and Phase 2B IDOR/booking/wallet service wiring remain scheduled in Phases 2B–2C.
- **Tests & Verification Results (Executed `2026-12-15` on `feat/phase-2a3-auth-security`)**:
  - `bun run db:generate`: Prisma Client `v6.19.3` generated cleanly.
  - `bun run typecheck`: **8/8** workspace tasks passed.
  - `bun run lint`: **8/8** workspace tasks passed (`0` errors; 4 pre-existing Next.js font warnings).
  - `bun run test` (`SKIP_DB_CONNECT=true SKIP_REDIS_CONNECT=true`): **140/140** tests passed across `11` files (`@astrodev/api` `29/29` including `auth-security.spec.ts` `7/7`, `api.spec.ts` `8/8`, `booking-wallet.spec.ts` `6/6`, `schema-migration.spec.ts` `4/4`, `shared-contracts.spec.ts` `4/4`; `@astrodev/utils` `11/11` including `auth-refresh.test.ts` `5/5`; `@astrodev/validations` `96/96`; `@astrodev/web` `4/4` including `web-auth-client.test.ts` `2/2`). *(Simulated DB/Redis suite; real PG 16 + Redis 7 live integration suite `auth-security.pg.spec.ts` runs in CI `test:db`.)*
  - `bun run build`: **4/4** app builds succeeded (`@astrodev/api`, `@astrodev/admin`, `@astrodev/web`, `@astrodev/worker`).
  - `bun run test:e2e`: **3/3** Playwright smoke tests passed (`38.6s` local; `3.4s` in CI).
  - **GitHub Actions CI ([`49487716184`](https://github.com/singhshubham103codeclub/AstroDev/actions/runs/49487716184) on `2d596a6`, PR [`#5`](https://github.com/singhshubham103codeclub/AstroDev/pull/5))**: **ALL PASSED** — repeat `prisma migrate deploy`, repeat `db:seed`, `typecheck`, `lint`, offline `test` (**`147/147` passed**), live PostgreSQL 16 + Redis 7 `test:db` (**`13/13` passed** across 3 files: `database.pg.spec.ts` `6/6`, `booking-safety.pg.spec.ts` `3/3`, `auth-security.pg.spec.ts` `4/4`), `build`, and Playwright `test:e2e` (**`3/3` passed**).
  - `bun run test:stitch` (**19/19**: `8/8` web + `11/11` utils) & `bun run build:stitch` (`30` web + `18` admin static pages): passed without modifying Stitch design reference assets.
  - **GitHub Actions CI (`49476429039` on `60e577c`, PR `#4`)**: **ALL PASSED** — `prisma migrate deploy` (including additive `20261215120000_auth_session_family` migration), repeat `db:seed`, `typecheck`, `lint`, offline `test`, live PostgreSQL 16 + Redis 7 `test:db` (**`10/10` passed**: `database.pg.spec.ts` `6/6` + `auth-security.pg.spec.ts` `4/4`), `build`, and `test:e2e` (**`3/3` passed**).

### Phase 2B.1 — Booking Ownership, Availability Validation & Double-Booking Protection (`COMPLETED`)
- **Implemented Functionality**:
  - **Birth Profile Ownership (`BookingsService`)**: `resolveOwnedBirthProfileId()` enforces `deletedAt: null` (`404 BIRTH_PROFILE_NOT_FOUND`) and `birthProfile.userId === userId` (`403 BIRTH_PROFILE_FORBIDDEN`) without leaking foreign record details, while preserving inline `birthDetails` creation owned by the authenticated user.
  - **Reusable IST Availability Engine (`AvailabilityService`, `ServicesModule`, `AstrologerPanelModule`)**: Resolves `Asia/Kolkata` calendar dates, distinguishes disabled days (`isActive: false` with 0 active rules -> `slots: []`, rejecting bookings with `400 ASTROLOGER_UNAVAILABLE`) from unconfigured days (`09:00–21:00 IST`, `30 min`), supports multiple active shifts per weekday, validates and rejects invalid/overlapping `updateAvailabilitySchema` rules (`OVERLAPPING_AVAILABILITY_RULES` / `INVALID_AVAILABILITY_RULE`), enforces `slotMinutes` bounds (`15..120`) via `astrologerSlotQuerySchema`, rejects past slots (`SLOT_IN_PAST`), and checks full overlapping intervals (`existing.start < requested.end && existing.end > requested.start`).
  - **Booking & Reschedule Safety (`BookingsService`)**: Verifies active service and active/verified astrologer, rejects instant bookings when `!astrologer.isOnline` (`400 ASTROLOGER_OFFLINE`), enforces slot availability & overlap checks in both `createBooking` and `rescheduleBooking`, generates collision-resistant `bookingCode`s, atomically swaps old & new `BookingSlot` rows inside `$transaction`, and recursively translates Prisma `P2002` and PostgreSQL SQLSTATE `23P01` (`booking_slots_no_overlap_excl`) driver errors into `409 ConflictException` (`SLOT_ALREADY_BOOKED`).
  - **Wallet Hold Accounting (`BookingsService`, `WalletService`)**: Persists `Booking.holdPaise` (`0` for free trial, `ratePerMin * 5` otherwise) during creation, releases the persisted `Booking.holdPaise` on cancellation (immune to subsequent rate changes), fixes `WalletService.releaseHoldInTx` to log `WalletTransactionType.BOOKING_RELEASE`, and guards duplicate cancellations idempotently.
  - **Frontend IST Date & Slot Handling (`apps/web`)**: Added [`booking-time.ts`](../apps/web/src/lib/booking-time.ts) and updated [`book/page.tsx`](../apps/web/src/app/book/page.tsx) and [`dashboard/page.tsx`](../apps/web/src/app/dashboard/page.tsx) to build IST date strips, send UTC ISO timestamps to the API, render slot labels in local time with IST context tooltips, block disabled-slot selection, and clear/refresh slots after failed reservations.
- **Note**: Hardens existing endpoints only; implemented REST endpoint count remains `56` existing (`0 / 42` new operational REST routes).
- **Tests & Verification Results (Executed `2026-12-15` on `feat/phase-2b1-booking-safety`)**:
  - `bun run db:generate`: Prisma Client `v6.19.3` generated cleanly.
  - `bun run typecheck`: **8/8** workspace tasks passed.
  - `bun run lint`: **8/8** workspace tasks passed (`0` errors; 4 pre-existing Next.js font warnings).
  - `bun run test` (`SKIP_DB_CONNECT=true SKIP_REDIS_CONNECT=true`): **147/147** tests passed across `13` files (`@astrodev/api` `34/34` including `booking-safety.spec.ts` `5/5`, `booking-wallet.spec.ts` `6/6`, `auth-security.spec.ts` `7/7`, `api.spec.ts` `8/8`, `schema-migration.spec.ts` `4/4`, `shared-contracts.spec.ts` `4/4`; `@astrodev/utils` `11/11`; `@astrodev/validations` `96/96`; `@astrodev/web` `6/6` including `booking-time.test.ts` `2/2`). *(Simulated DB/Redis suite; live PostgreSQL 16 concurrency & `23P01` exclusion integration tests in [`booking-safety.pg.spec.ts`](../apps/api/src/booking-safety.pg.spec.ts) run in PR CI `test:db`.)*
  - `bun run build`: **4/4** app builds succeeded (`@astrodev/api`, `@astrodev/admin`, `@astrodev/web`, `@astrodev/worker`).
  - `bun run test:stitch` (**21/21**: `10/10` web + `11/11` utils) & `bun run build:stitch` (`30` web + `18` admin static pages): passed without modifying Stitch design assets.
  - `bun run test:e2e`: **3/3** Playwright smoke tests passed (`38.6s` local; `3.4s` in CI).
  - **GitHub Actions CI ([`49487716184`](https://github.com/singhshubham103codeclub/AstroDev/actions/runs/49487716184) on `2d596a6`, PR [`#5`](https://github.com/singhshubham103codeclub/AstroDev/pull/5))**: **ALL PASSED** — repeat `prisma migrate deploy`, repeat `db:seed`, `typecheck`, `lint`, offline `test` (**`147/147` passed**), live PostgreSQL 16 + Redis 7 `test:db` (**`13/13` passed** across 3 files: `database.pg.spec.ts` `6/6`, `booking-safety.pg.spec.ts` `3/3`, `auth-security.pg.spec.ts` `4/4`), `build`, and Playwright `test:e2e` (**`3/3` passed**).

### Phase 2B.2 — Wallet, Payments, Refunds & Financial Safety (`IN_PROGRESS`)
- **Implemented Functionality**:
  - **Database-Driven Recharge Policy (`WalletService`, `20261215150000_payment_promo_code`)**: Replaces hardcoded promo rules with `PlatformSetting.minRechargeInr`, persisted `PromoCode` validation (`isActive`, `validUntil`, `minAmountPaise`, `maxRedemptions`, per-user duplicate check), integer paise calculations, and `Payment.promoCode` + `bonusPaise` persistence blocking idempotency parameter drift (`409 IDEMPOTENCY_KEY_CONFLICT`).
  - **Auto-Recharge Preference APIs (`WalletController`, `WalletService`)**: Added authenticated owner-only `GET /api/v1/wallet/auto-recharge` and `PUT /api/v1/wallet/auto-recharge` backed by `AutoRechargeConfig`, enforcing `topupInr >= minRechargeInr` and explicitly reporting `executionAvailable: false` / `executionStatus: 'PREFERENCE_ONLY_UNCONFIGURED'` until recurring gateway mandates exist.
  - **Authoritative Gateway Verification & Native Razorpay Webhooks (`HmacPaymentGatewayAdapter`, `WalletService`)**: Calls Razorpay `GET /v1/payments/:id` to verify `captured` status, `order_id`, integer `amount`, and `currency` before wallet credit; blocks duplicate `gatewayPaymentId` reuse (`409 GATEWAY_PAYMENT_ALREADY_USED`); verifies raw-body webhook HMACs and parses native Razorpay `payment.captured`, `payment.failed` (out-of-order safe), `refund.created`, `refund.processed`, and `refund.failed` events while rejecting unsupported providers (`'stripe'`).
  - **Refund Safety & History (`AdminController`)**: Added paginated/filtered `GET /api/v1/admin/refunds` (`status`, `paymentId`, `refundTarget`) and upgraded `POST /api/v1/admin/refunds` to support `RefundTarget.WALLET` (`REFUND_CREDIT`) and `RefundTarget.SOURCE_GATEWAY` (`POST /v1/payments/:id/refund` without double-crediting internal wallet) with `FOR UPDATE` row locking and `Refund.idempotencyKey`.
  - **Pooja Idempotency & Frontend Integration (`AstrologyService`, `apps/web`, `apps/admin`)**: Wired `PoojaOrder.idempotencyKey`, reconciled `navagraha-shanti-pooja` fallback pricing (`310000` paise matching `seed.ts`), integrated live `/wallet/auto-recharge`, server-filtered passbook, and isolated Razorpay Checkout JS SDK (`apps/web/src/lib/razorpay.ts`), and connected `apps/admin/src/app/refunds/page.tsx` to `GET /admin/refunds`.
- **REST Endpoint Delta**: Added **3** planned REST endpoints (`GET /wallet/auto-recharge`, `PUT /wallet/auto-recharge`, `GET /admin/refunds`); implemented REST total increases from `56` to **`59`** (`39 / 42` missing routes remaining).
- **Tests & Verification Results (Executed `2026-12-15` on `feat/phase-2b2-wallet-payments`)**:
  - `bun run db:generate`: Prisma Client `v6.19.3` generated cleanly.
  - `bun run typecheck`: **8/8** workspace tasks passed.
  - `bun run lint`: **8/8** workspace tasks passed (`0` errors; 4 pre-existing Next.js font warnings).
  - `bun run test` (`SKIP_DB_CONNECT=true SKIP_REDIS_CONNECT=true`): **155/155** tests passed across `15` files (`@astrodev/api` `40/40` including `wallet-payments.spec.ts` `6/6`; `@astrodev/utils` `11/11`; `@astrodev/validations` `96/96`; `@astrodev/web` `8/8` including `wallet-helpers.test.ts` `2/2`). *(Mocked DB, Redis & Razorpay HTTP responses; live PostgreSQL 16 concurrency & migration suite in [`wallet-payments.pg.spec.ts`](../apps/api/src/wallet-payments.pg.spec.ts) runs in PR CI `test:db`.)*
  - `bun run build`: **4/4** app builds succeeded.
  - `bun run test:stitch` (**23/23**: `12/12` web + `11/11` utils) & `bun run build:stitch` (`30` web + `18` admin static pages): passed cleanly.
  - `bun run test:e2e`: **3/3** Playwright smoke tests passed (`48.4s`).

---

## 4. Next Recommended Implementation Task

**Phase 2B.3 — Consultation Lifecycle, Billing, and WebSocket Reliability**:
- Unify WebSocket room keys (`ConsultationSession.id`), implement `POST /consultations/:id/pause` & `/resume`, enforce 300s free-trial caps & overrun accounting, and emit `session:tick` / `session:end` events.
