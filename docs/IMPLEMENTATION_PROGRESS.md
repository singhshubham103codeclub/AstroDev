# AstroDev Implementation Progress

> **Primary Project Progress Tracker** — All statuses below are verified directly against source files, git state, and executed verification commands.

---

## 1. Project Status

- **Last Verified Date**: `2026-12-11`
- **Latest Committed SHA (`HEAD` / `origin/main`)**: [`0940c9a2e88c86754e7aba9ad67b8c58b5a5cf3c`](../.git/refs/heads/main) — *"chore: Update integration documentation and project plan with current status and requirements"*
- **Uncommitted Local Changes Present**: Yes — TypeScript `noUncheckedIndexedAccess` fixes in `apps/api/src/database.pg.spec.ts` and `apps/api/src/schema-migration.spec.ts` plus documentation status updates (`IMPLEMENTATION_PROGRESS.md`, `BACKEND_IMPLEMENTATION_PLAN.md`, `DATABASE.md`). (The Phase 2A.1 schema, migration, seed, CI workflow, test suites, and `packages/types/src/index.ts` enum updates were committed in `0940c9a`.)
- **Current Development Phase**: **Phase 2A.1** (Database Schema & Baseline Migration — TypeScript spec fixes verified locally with passing `typecheck`/`lint`/`test`/`build`/`test:e2e`; awaiting live PostgreSQL 16 `test:db` verification in GitHub Actions CI)
- **Completed Milestones**:
  - `Phase 0` — Project requirements and design (`COMPLETED`)
  - `Phase 1` — Architecture, monorepo and frontend (`COMPLETED`)
  - `Phase 2 Audit` — Backend API audit and planning (`COMPLETED`)
- **In-Progress Milestones**:
  - `Phase 2A.1` — Database schema and migrations (`IN_PROGRESS`)
- **Partially Implemented Milestones**:
  - `Phase 2A.2`, `Phase 2A.3`, `Phase 2B.1`, `Phase 2B.2`, `Phase 2B.3`, `Phase 2C`, `Phase 2D` (`PARTIALLY_IMPLEMENTED` — baseline Phase 1 implementations exist, Phase 2 gaps and missing endpoints remain)
- **Not Started / Blocked Milestones**:
  - `Final Phase` — Production readiness and deployment (`NOT_STARTED`; `Phase 2A.1` live PostgreSQL `test:db` verification remains `BLOCKED` locally by absence of a PostgreSQL 16 runtime/Docker daemon and awaits CI execution)

---

## 2. Phase Tracking

Status definitions: `COMPLETED` | `IN_PROGRESS` | `PARTIALLY_IMPLEMENTED` | `NOT_STARTED` | `BLOCKED`
*(A milestone is marked `COMPLETED` only when all acceptance criteria are verified in code and checks.)*

| Phase | Description | Status | Verified Summary |
|---|---|---|---|
| **Phase 0** | Project requirements and design | `COMPLETED` | Extracted 24 Stitch HTML screens & 4 PNG assets into `docs/design-reference/`; authored initial Architecture, Database, API, Design System, Integrations, and Technical Decisions docs. |
| **Phase 1** | Architecture, monorepo and frontend | `COMPLETED` | Turborepo monorepo (`apps/web`, `apps/admin`, `apps/api`, `apps/worker`, `packages/*`), `@astrodev/ui` design system, 25 `apps/web` page routes, 15 `apps/admin` routes, NestJS 11-module API scaffold (56 endpoints), BullMQ worker scaffold, and initial 26-model Prisma schema built and verified. |
| **Phase 2 Audit** | Backend API audit and planning | `COMPLETED` | Audited all 56 REST endpoints, `/consultations` WS gateway, frontend `localStorage` adapters, 26-model schema, security posture, and external providers; authored `API_INVENTORY.md`, `API_GAP_ANALYSIS.md`, `API_CONTRACTS.md`, and `BACKEND_IMPLEMENTATION_PLAN.md`. |
| **Phase 2A.1** | Database schema and migrations | `IN_PROGRESS` | **Committed in `0940c9a` + local TS fixes**: Extended `schema.prisma` to **33 models** & 17 enums; created `20261207180000_init/migration.sql` with `btree_gist` slot overlap exclusion & `wallets` `CHECK` constraints; updated `seed.ts` & `ci.yml`; added `schema-migration.spec.ts` (4/4 offline pass) & `database.pg.spec.ts`. Fixed all 3 `tsc` `noUncheckedIndexedAccess` errors locally so `db:generate`, `typecheck` (8/8), `lint` (8/8), `test` (26/26), `build` (4/4), and `test:e2e` (3/3) pass. **Remaining blocker**: live PostgreSQL `test:db` (`database.pg.spec.ts`, 6 tests) could not execute locally (no PostgreSQL 16 / Docker runtime) and awaits CI verification after commit/push. |
| **Phase 2A.2** | Shared contracts and Zod validation | `PARTIALLY_IMPLEMENTED` | `packages/types/src/index.ts` updated (`0940c9a`) with `BOOKING_RELEASE` & `DOSSIER_DEBIT` in `WalletTransactionType`; **missing** 10 new Prisma enum exports + Phase 2 DTO interfaces in `@astrodev/types`, and all new/updated Zod schemas in `packages/validations/src/index.ts`. |
| **Phase 2A.3** | Authentication and security foundation | `PARTIALLY_IMPLEMENTED` | OTP request/verify, register/login/refresh/logout/me, JWT + HTTP-only cookies, and `JwtAuthGuard`/`RolesGuard` exist; **missing** `@Public()` logout, Redis session/user revocation check in `JwtAuthGuard`, refresh-token reuse family revocation, Redis throttler store, per-route OTP/login throttling, and `ConsoleSmsOtpAdapter` MSG91 DLT template ID. |
| **Phase 2B.1** | Services, availability and bookings | `PARTIALLY_IMPLEMENTED` | `GET /services`, `GET /astrologers/primary`, and booking CRUD exist with atomic `BookingSlot` & `Wallet` holds; **missing** `/astrologers/:id/slots` paused-day (`isActive: false`) & overlap fixes, `birthProfileId` IDOR check, `AstrologerAvailability` shift check in `createBooking`/`rescheduleBooking`, `isOnline` check for instant bookings, `Booking.holdPaise` persistence, and `BOOKING_RELEASE` transaction type usage. |
| **Phase 2B.2** | Wallet, payments and financial safety | `PARTIALLY_IMPLEMENTED` | Wallet summary/transactions, Razorpay order creation, HMAC verify, and rawBody webhook deduplication exist; **missing** `GET/PUT /wallet/auto-recharge`, DB `PromoCode` lookup, `PlatformSetting.minRechargeInr` enforcement, native Razorpay/Stripe webhook parsing, gateway payment capture verification, gateway refunds, and `PoojaOrder.idempotencyKey`. |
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
- **Tests & Verification Results (Re-verified `2026-12-11`)**:
  - `bun run test` (`NODE_ENV=test SKIP_DB_CONNECT=true SKIP_REDIS_CONNECT=true`): **22/22** baseline tests pass (`@astrodev/utils` 6/6, `@astrodev/web` 2/2, `api.spec.ts` 8/8, `booking-wallet.spec.ts` 6/6) — plus 4 tests in `schema-migration.spec.ts` = **26/26** total.
  - `bun run typecheck` (**8/8**), `bun run lint` (**8/8**, 0 errors; 4 Next.js font warnings), and `bun run build` (**4/4** across `@astrodev/api`, `@astrodev/admin`, `@astrodev/web`, `@astrodev/worker`) all pass cleanly.
  - `bun run test:e2e`: **3/3 Playwright smoke tests pass** against `http://127.0.0.1:3000`.
- **Known Limitations**: Backend services (`PostgreSQL`, `Redis`), external third-party adapters, and Phase 2 operational endpoints remain partially implemented or stubbed with `localStorage` adapters on the frontend.

### Phase 2 Audit — Backend API Audit and Planning (`COMPLETED`)
- **Implemented Functionality**: Full codebase and schema audit producing synchronized baseline contracts, gap matrices, and prioritized implementation plan.
- **Relevant Files**:
  - [`docs/API_INVENTORY.md`](./API_INVENTORY.md) (56 existing REST, 42 missing REST, 4 existing / 2 missing WS events)
  - [`docs/API_GAP_ANALYSIS.md`](./API_GAP_ANALYSIS.md) (page-by-page `apps/web` & `apps/admin` integration mapping)
  - [`docs/API_CONTRACTS.md`](./API_CONTRACTS.md) (contracts for 42 missing REST, 2 WS events & remediations)
  - [`docs/BACKEND_IMPLEMENTATION_PLAN.md`](./BACKEND_IMPLEMENTATION_PLAN.md) (P0/P1/P2 roadmap, security & provider audit)
- **Verification**: Cross-verified in `2026-12-11` audit against all controller, service, Prisma, and frontend files; committed in `bad373d` and synchronized with Phase 2A.1 local state.

---

## 4. Phase 2A.1 Implementation Status & Remaining Blocker

- **What Has Been Implemented & Verified (`0940c9a` + Local TS Fixes)**:
  - Extended [`apps/api/prisma/schema.prisma`](../apps/api/prisma/schema.prisma) from 26 to **33 models** (`AutoRechargeConfig`, `SupportTicket`, `AstrologerPayout`, `PlatformSetting`, `NotificationBroadcast`, `DossierOrder`, `PromoCode`) and 17 enums (`BOOKING_RELEASE` & `DOSSIER_DEBIT` added to `WalletTransactionType` and synced to [`packages/types/src/index.ts`](../packages/types/src/index.ts)).
  - Created baseline PostgreSQL 16 migration [`apps/api/prisma/migrations/20261207180000_init/migration.sql`](../apps/api/prisma/migrations/20261207180000_init/migration.sql) and `migration_lock.toml` enforcing `btree_gist` overlap exclusion (`booking_slots_no_overlap_excl`), slot interval validity (`booking_slots_valid_range_check`), and `wallets` `CHECK` constraints.
  - Updated [`apps/api/prisma/seed.ts`](../apps/api/prisma/seed.ts) to idempotently upsert all 6 Poojas, 3 Dossiers, `PlatformSetting` (`global`), and `PromoCode`s (`WELCOME100`, `VEDIC150`).
  - Updated [`.github/workflows/ci.yml`](../.github/workflows/ci.yml) to use `prisma migrate deploy` + repeat migration/seed idempotency + `bun run test:db`. (CI on `0940c9a` already deployed the initial migration and ran repeated seed verification before failing on `typecheck`.)
  - Fixed all 3 strict `noUncheckedIndexedAccess` TypeScript errors using explicit type-safe guards in [`apps/api/src/database.pg.spec.ts`](../apps/api/src/database.pg.spec.ts#L174-L179) and [`apps/api/src/schema-migration.spec.ts`](../apps/api/src/schema-migration.spec.ts#L144-L149).
  - Verified locally after final code edits: `bun run db:generate` (Prisma Client `v6.19.3`), `bun run typecheck` (`8/8`), `bun run lint` (`8/8`, 0 errors), `bun run test` (`26/26`, including `schema-migration.spec.ts` `4/4`), `bun run build` (`4/4`), and `bun run test:e2e` (`3/3`).
- **Remaining Blocker Preventing `Phase 2A.1` Completion (`2026-12-11`)**:
  1. **Live PostgreSQL `test:db` Verification Pending**: Local PostgreSQL (`postgres`/`psql`/`docker`) is absent in this workspace; `bun run --cwd apps/api test:db` (`database.pg.spec.ts`, 6 tests) fails at `beforeAll` locally (`Can't reach database server at localhost:5432` when `DATABASE_URL` is provided; requires `SKIP_DB_CONNECT !== "true"` and a reachable PostgreSQL 16 instance). Execution of `test:db` on GitHub Actions CI PostgreSQL 16 is required before marking `Phase 2A.1` `COMPLETED`.
  2. **Local Edits Pending Commit/Push**: The TypeScript fixes in `database.pg.spec.ts` and `schema-migration.spec.ts` (plus doc updates) are currently local/uncommitted awaiting authorization to commit and push.

---

## 5. Next Recommended Implementation Task

1. **Complete CI Verification of Phase 2A.1**:
   - Commit and push the TypeScript spec fixes and documentation updates once authorized, confirm GitHub Actions CI passes all steps including `cd apps/api && bun run test:db` against PostgreSQL 16, and then mark `Phase 2A.1` `COMPLETED`.
2. **Proceed to Phase 2A.2 & Phase 2A.3**:
   - Export the 10 new Prisma enums and Phase 2 DTO contracts in `packages/types/src/index.ts` and add all missing/remediation Zod schemas in `packages/validations/src/index.ts`.
   - Harden Auth & Security (`@Public()` logout, Redis session/user revocation checks in `JwtAuthGuard`, refresh-token reuse detection, Redis throttler store, per-identifier OTP throttling).
