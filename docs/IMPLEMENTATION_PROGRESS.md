# AstroDev Implementation Progress

> **Primary Project Progress Tracker** — All statuses below are verified directly against source files, git state, and executed verification commands.

---

## 1. Project Status

- **Last Verified Date**: `2026-12-14`
- **Baseline `origin/main` SHA**: [`8e8037bdabf628d2db6dcf3661d959e852bee467`](../.git/refs/heads/main) — *"Merge pull request #1 from singhshubham103codeclub/feature/stitch-frontend-sync"*
- **Active Feature Branch**: `feat/phase-2a2-shared-contracts` (branched from `main` at `8e8037b`)
- **Current Development Phase**: **Phase 2A.2** (Production Shared Contracts & Zod Validation — `COMPLETED`; all local verification checks pass; branch ready for PR CI verification before proceeding to Phase 2A.3)
- **Completed Milestones**:
  - `Phase 0` — Project requirements and design (`COMPLETED`)
  - `Phase 1` — Architecture, monorepo and frontend (`COMPLETED`)
  - `Phase 2 Audit` — Backend API audit and planning (`COMPLETED`)
  - `Phase 2A.1` — Database schema and migrations (`COMPLETED` — verified in GitHub Actions CI run [`48714970938`](https://github.com/singhshubham103codeclub/AstroDev/actions/runs/48714970938) on `fe3e049` and run [`48823602798`](https://github.com/singhshubham103codeclub/AstroDev/actions/runs/48823602798) on `main` `8e8037b`)
  - `Phase 2A.2` — Shared contracts and Zod validation (`COMPLETED` — all 17 Prisma enums, customer/astrologer/admin DTOs, strict Zod schemas, consumer sync, and 100 new contract/parity tests verified locally)
- **Partially Implemented Milestones**:
  - `Phase 2A.3`, `Phase 2B.1`, `Phase 2B.2`, `Phase 2B.3`, `Phase 2C`, `Phase 2D` (`PARTIALLY_IMPLEMENTED` — baseline Phase 1 implementations exist, Phase 2 endpoints (`0 / 42` new REST, `0 / 2` new WS) and security/integration work remain)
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
| **Phase 2A.3** | Authentication and security foundation | `PARTIALLY_IMPLEMENTED` | OTP request/verify, register/login/refresh/logout/me, JWT + HTTP-only cookies, and `JwtAuthGuard`/`RolesGuard` exist; **missing** `@Public()` logout, Redis session/user revocation check in `JwtAuthGuard`, refresh-token reuse family revocation, Redis throttler store, per-route OTP/login throttling, and `ConsoleSmsOtpAdapter` MSG91 DLT template ID. |
| **Phase 2B.1** | Services, availability and bookings | `PARTIALLY_IMPLEMENTED` | `GET /services`, `GET /astrologers/primary`, and booking CRUD exist with atomic `BookingSlot` & `Wallet` holds; **missing** `/astrologers/:id/slots` paused-day (`isActive: false`) & overlap fixes, `birthProfileId` IDOR check, `AstrologerAvailability` shift check in `createBooking`/`rescheduleBooking`, `isOnline` check for instant bookings, `Booking.holdPaise` persistence, and `BOOKING_RELEASE` transaction type usage. |
| **Phase 2B.2** | Wallet, payments and financial safety | `PARTIALLY_IMPLEMENTED` | Wallet summary/transactions, Razorpay order creation, HMAC verify, and rawBody webhook deduplication exist; **missing** `GET/PUT /wallet/auto-recharge`, DB `PromoCode` lookup, `PlatformSetting.minRechargeInr` enforcement, native Razorpay/Stripe webhook parsing, gateway payment capture verification, gateway refunds, and `PoojaOrder.idempotencyKey` DB persistence. |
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
  - `bun run test:e2e`: **3/3** Playwright smoke tests passed.
  - `bun run test:stitch` (**12/12**) & `bun run build:stitch`: Stitch preview tests and build passed cleanly without modifying visual design.
  - Note: Phase 2A.2 adds shared types and schemas only; REST endpoints remain `56` existing / `0 / 42` new implemented in controllers.

---

## 4. Next Recommended Implementation Task

**Phase 2A.3 — Authentication and Security Foundation**:
- Make `POST /api/v1/auth/logout` `@Public()` (accept cookie or body refresh token so expired access tokens still revoke sessions and clear cookies).
- Add Redis-backed session/user revocation checks (`revoked:session:<id>`, `suspended:user:<id>`) in `JwtAuthGuard`, plus refresh-token reuse family revocation (`REUSE_DETECTED`).
- Replace in-memory `ThrottlerModule` storage with Redis throttler storage and apply per-route `@Throttle(...)` limits on OTP, login, Kundli, and support ticket endpoints.
- Wire frontend `401 -> POST /auth/refresh` single-flight retry and `credentials: 'include'` in `admin-api.ts`, and complete MSG91 DLT `template_id` / SMTP configuration hooks.
