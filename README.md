# AstroDev — Single-Astrologer Vedic Astrology Platform

Production-targeted full-stack Vedic astrology platform centered on **Acharya Dev Sharma**, implementing the 24 Stitch Vedic Sanctuary design references (`docs/design-reference/`) with deterministic sidereal Lahiri Ayanamsa calculations (`astronomy-engine`), double-entry PostgreSQL wallet accounting, real-time consultation rooms, and dedicated Astrologer and Admin operational consoles.

> **Current Implementation Status (`2026-12-11` | Baseline Commit `bad373d` + Uncommitted Local Phase 2A.1 Work)**:
> - **Committed `HEAD` (`bad373dbb7d161c8eebf09e6ac65fe0ef7e57bb4`)**: Complete frontend (`apps/web` 25 page routes, `apps/admin` 15 page routes, `packages/ui`), NestJS API with **56 existing REST endpoints** (14 fully implemented, 36 partially implemented, 2 implemented but unconnected, 4 primary external-provider-dependent) and **4 WebSocket handlers** (`2` missing WS events, `42` missing REST endpoints), 26 Prisma models, and `Phase 2` audit documentation.
> - **Uncommitted Local Changes (Phase 2A.1)**: Extended [`apps/api/prisma/schema.prisma`](apps/api/prisma/schema.prisma) to **33 Prisma models** (17 enums), added baseline PostgreSQL 16 migration [`apps/api/prisma/migrations/20261207180000_init/migration.sql`](apps/api/prisma/migrations/20261207180000_init/migration.sql) with `btree_gist` slot-overlap exclusion and `wallets` `CHECK` constraints, updated [`apps/api/prisma/seed.ts`](apps/api/prisma/seed.ts), updated [`.github/workflows/ci.yml`](.github/workflows/ci.yml), and added `schema-migration.spec.ts` / `database.pg.spec.ts`.
> - **Important Verification Note**: Offline tests pass (`26/26` unit/integration tests + `3/3` Playwright smoke tests), and `web`, `admin`, and `worker` build cleanly, **but** root `bun run typecheck`, `bun run lint`, and `bun run build` currently fail in `@astrodev/api` on 3 strict TypeScript `noUncheckedIndexedAccess` errors inside the uncommitted `apps/api/src/database.pg.spec.ts` and `apps/api/src/schema-migration.spec.ts` test files, and live PostgreSQL 16 migration/constraint tests (`test:db`) have not yet been executed against a running PostgreSQL instance.
> - **Tracker**: See [docs/IMPLEMENTATION_PROGRESS.md](docs/IMPLEMENTATION_PROGRESS.md) for verified phase tracking, blockers, and next steps.

---

## Platform Features

### Customer-Facing Website & Consultation Suite (`apps/web`)
- **Public Sanctuary & Discovery**: Landing page (`/`), Acharya Dev Sharma profile (`/astrologer`, `/about`), full offerings catalog (`/services`), verified reviews (`/reviews`), love & relationship guidance (`/love-guidance`), legal policies (`/terms`), and Help Center & Support (`/help` — currently backed by a `localStorage` ticket adapter).
- **Deterministic Vedic Ephemeris Tools**:
  - Free Janam Kundli (`/free-kundli`, `/janam-kundli`) with North/South Indian `NorthIndianChart` (D-1 Lagna & D-9 Navamsha), 9 Graha positions, Vimshottari Mahadasha, Dosha screening, and PDF download (`/api/v1/astrology/kundli/:id/pdf`).
  - 36-Guna Ashtakoot Kundli Matching (`/kundli-matching`).
  - Daily/Weekly/Monthly/Yearly Horoscope (`/horoscope`), Daily Panchang & Muhurat (`/panchang`), Love Compatibility (`/love-calculator`), and 9 Astrology Calculators (`/calculators`).
  - Tarot Spreads (`/tarot`) and Kashi Vedic Pooja & Anushthan Booking (`/pooja`) (history lists currently use `localStorage` adapters until `GET` history endpoints are implemented).
- **Authenticated Seeker Workflows**:
  - OTP & password auth (`/login`), booking flow (`/book`) for Instant Chat or Scheduled IST slots, Dakshina Wallet & passbook (`/wallet` — Auto-Recharge preference currently uses `localStorage`), Customer Dashboard (`/dashboard` — bookings, reschedule/cancel, saved birth profiles, saved Kundli PDFs, notifications, account preferences), and Live Consultation Chat/Call/Completed suites (`/consultation/[id]`, `/consultation/[id]/call`, `/consultation/[id]/completed`).

### Astrologer Panel (`apps/web/src/app/astrologer-panel`)
- Live consultation queue & session history with search, format filters, and pagination (first 30 bookings via `GET /api/v1/astrologer-panel/overview`).
- Customer Birth Chart / `NorthIndianChart` inspection modal (`POST /api/v1/astrology/kundli`).
- Online/offline status toggle (`PATCH /api/v1/astrologer-panel/status`) and 7-day IST availability editor (`PATCH /api/v1/astrologer-panel/availability`).
- Post-session Remedies & Summary prescription (`POST /api/v1/astrologer-panel/sessions/:sessionId/remedies`).
- Profile/rates editor, booking completion (`Mark Done`), and payout settlement requests (currently `localStorage` adapters pending Phase 2C endpoints).

### Admin Operations Portal (`apps/admin`)
- **15 Operational Routes**: Overview (`/`), Astrologer governance (`/astrologers`), Services catalog (`/services`), Customers (`/customers`), Bookings (`/bookings`), Live Consultations (`/consultations`), Reviews (`/reviews`), Support Tickets (`/tickets`), Payments (`/payments`), Wallets & Adjustments (`/wallets`), Refunds (`/refunds`), Notification Broadcasts (`/notifications`), Reports & CSV Export (`/reports`), Immutable Audit Logs (`/audit-logs`), and Platform Settings & Health Probe (`/settings`).
- Connects to live NestJS `/api/v1/admin/*` routes for analytics, customer listing, booking/payment lists (capped at 50), refunds (wallet-only), and service upsert/toggle; remaining governance mutations (`customers/:id/status`, `astrologers/:id`, `wallets/:userId/adjust`, `reviews/:id/moderation`, `tickets`, `notifications`, `settings`, `consultations` moderation/force-end) currently use browser `localStorage` adapters and sandbox preview mode until Phase 2C endpoints are implemented.

---

## Technology Stack

| Layer | Technologies |
|---|---|
| **Monorepo & Runtime** | Bun `1.1.38`, Node.js `>=20` (CI uses Node `22`), Turborepo `^2.3.3`, TypeScript `^5.7.2` |
| **Customer & Admin Frontends** | Next.js `^15.1.3` (App Router), React `^19.0.0`, Tailwind CSS `^3.4.17`, TanStack React Query `^5.62.7`, Zustand `^5.0.2`, React Hook Form `^7.54.2`, `socket.io-client` `^4.8.1`, `@astrodev/ui` |
| **Backend API & Real-Time** | NestJS `^10.4.15` (`@nestjs/platform-express`), Express, Socket.IO `^4.8.1` (`/consultations`), Swagger (`@nestjs/swagger` `^8.0.7`), Helmet `^8.0.0`, `@nestjs/throttler` `^6.2.1`, Zod `^3.24.1`, `bcryptjs`, `pdfkit` `^0.16.0` |
| **Database, Cache & Queue** | PostgreSQL `16` (`postgres:16-alpine`), Prisma `^6.1.0` (Client `v6.19.3`), Redis `7` (`redis:7-alpine`), `ioredis` `^5.4.2`, BullMQ `^5.34.3` |
| **Astrology Engine** | `astronomy-engine` (VSOP87/ELP2000 + Lahiri Chitrapaksha Ayanamsa) inside `@astrodev/utils` |
| **Testing & Quality** | Vitest `^2.1.8`, Supertest `^7.0.0`, Playwright `^1.49.1`, ESLint `^9.17.0`, Prettier `^3.4.2` |

---

## Monorepo Structure

```text
AstroDev/
├── apps/
│   ├── web/                    # Next.js 15 Customer Website & Astrologer Panel (port 3000)
│   ├── admin/                  # Next.js 15 Admin Operations Portal (port 3001)
│   ├── api/                    # NestJS REST API (/api/v1), Swagger (/api/docs), Socket.IO (/consultations), Prisma (port 4000)
│   └── worker/                 # BullMQ background job processor (notifications & payment reconciliation scaffolds)
├── packages/
│   ├── ui/                     # Shared Vedic Sanctuary UI components & charts (@astrodev/ui)
│   ├── types/                  # Shared TypeScript enums, response envelopes & astrology DTOs (@astrodev/types)
│   ├── validations/            # Shared Zod validation schemas (@astrodev/validations)
│   ├── utils/                  # Currency/date formatters & deterministic Vedic engine (@astrodev/utils)
│   └── config/                 # Shared tsconfig presets, ESLint rules & Tailwind preset (@astrodev/config)
├── docs/                       # Architecture, DB, API, Inventory, Gap Analysis, Contracts, Plan, Progress & Design Reference
├── infrastructure/
│   └── docker/                 # Dockerfile.web, Dockerfile.admin, Dockerfile.api, Dockerfile.worker
├── .github/workflows/
│   └── ci.yml                  # GitHub Actions CI verification pipeline
├── docker-compose.yml          # Local PostgreSQL 16 + Redis 7 services
├── .env.example                # Environment template (copy to .env for local dev)
├── package.json                # Root workspace scripts
└── turbo.json                  # Turborepo task pipeline
```

---

## Prerequisites

- **Bun** `1.1.38` (primary package manager and script runner; see root `package.json`)
- **Node.js** `>= 20.0.0` (NestJS runtime / Next.js tooling; CI uses Node `22`)
- **Docker & Docker Compose** (or local **PostgreSQL 16** with `btree_gist` support and **Redis 7**)

---

## Environment Configuration

Copy the template before starting local services:

```bash
cp .env.example .env
```

Never commit `.env` or expose real secrets in documentation or source files. Key environment variables used across the applications (all placeholders in `.env.example`):

| Group | Variables | Notes |
|---|---|---|
| **URLs & CORS** | `NODE_ENV`, `PORT` (API default `4000`), `APP_URL`, `ADMIN_URL`, `API_URL`, `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_WS_URL`, `CORS_ORIGINS` | `web` expects `NEXT_PUBLIC_API_URL` (`http://localhost:4000/api/v1`) and `NEXT_PUBLIC_WS_URL` (`http://localhost:4000`) |
| **Database & Cache** | `DATABASE_URL`, `REDIS_URL`, `SKIP_DB_CONNECT`, `SKIP_REDIS_CONNECT` | `SKIP_*` flags are for offline unit/integration tests |
| **Auth & Secrets** | `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `JWT_ACCESS_TTL`, `JWT_REFRESH_TTL`, `OTP_HASH_SECRET` | Production `validateEnv` enforces >=32-char non-default distinct secrets |
| **Payments** | `PAYMENT_PROVIDER`, `PAYMENT_KEY_ID`, `PAYMENT_KEY_SECRET`, `PAYMENT_WEBHOOK_SECRET`, `ALLOW_DEV_SANDBOX_GATEWAY` | `ALLOW_DEV_SANDBOX_GATEWAY=true` is rejected in `NODE_ENV=production` |
| **Messaging (SMS / Email)** | `SMS_PROVIDER`, `SMS_API_KEY`, `SMS_SENDER_ID`, `EMAIL_PROVIDER`, `EMAIL_API_KEY`, `EMAIL_FROM` | Note: `ConsoleEmailAdapter` reads `EMAIL_API_KEY` (`resend`), while `.env.example` lists `SMTP_*` placeholders |
| **RTC & Storage** | `RTC_PROVIDER`, `RTC_WS_URL`, `RTC_API_KEY`, `RTC_API_SECRET`, `STORAGE_PROVIDER`, `S3_BUCKET`, `S3_ACCESS_KEY`, `S3_SECRET_KEY` | `LocalDiskStorageAdapter` writes locally in dev; S3 transport is not yet implemented |
| **Seeding & E2E** | `SEED_DEFAULT_PASSWORD`, `ALLOW_DEMO_SEED`, `PLAYWRIGHT_BASE_URL` | `seed.ts` requires explicit `SEED_DEFAULT_PASSWORD` (>=12 chars) in `production` |

---

## Installation & Database Initialization

1. **Install dependencies**:
   ```bash
   bun install
   ```
   *(In CI: `bun install --frozen-lockfile`)*

2. **Start PostgreSQL 16 and Redis 7**:
   ```bash
   docker compose up -d
   ```

3. **Generate Prisma Client**:
   ```bash
   bun run db:generate
   ```

4. **Apply database migrations**:
   ```bash
   bun run db:migrate
   ```
   *(Runs `bun run --cwd apps/api db:migrate` -> `prisma migrate deploy` using `apps/api/prisma/migrations/`.)*

5. **Seed Acharya Dev Sharma, Catalog Services, Platform Settings & Promos**:
   ```bash
   bun run db:seed
   ```
   *(Runs `bun run --cwd apps/api db:seed` -> `tsx prisma/seed.ts`.)*

6. **Validate Prisma schema & migration status** (inside `apps/api`):
   ```bash
   cd apps/api
   bunx prisma validate
   bunx prisma migrate status
   ```

---

## Local Development, Build & Testing Commands

All commands below match the actual scripts in root [`package.json`](package.json) and workspace `package.json` files:

### Development
```bash
bun run dev                        # Start all apps in Turborepo dev mode
bun run --cwd apps/api dev         # NestJS API watch mode (port 4000)
bun run --cwd apps/web dev         # Customer Website & Astrologer Panel (port 3000)
bun run --cwd apps/admin dev       # Admin Operations Portal (port 3001)
bun run --cwd apps/worker dev      # BullMQ background worker
```

### Build
```bash
bun run build                      # Build all apps and packages via Turborepo
bun run --cwd apps/api build       # nest build
bun run --cwd apps/web build       # next build
bun run --cwd apps/admin build     # next build
bun run --cwd apps/worker build    # tsc -p tsconfig.json
```

### Typecheck, Lint & Format
```bash
bun run typecheck                  # turbo run typecheck
bun run lint                       # turbo run lint (ESLint on web/admin, tsc --noEmit on api/worker/packages)
bun run format                     # prettier --write "**/*.{ts,tsx,md,json}"
```

### Testing
```bash
bun run test                       # Unit & mocked integration suites (api, web, utils)
cd apps/api && bun run test:db     # Real PostgreSQL 16 migration & constraint suite (vitest.pg.config.ts)
bun run test:e2e                   # Playwright smoke tests against apps/web (port 3000)
```

---

## Service URLs & Ports

| Service | Local URL / Port | Notes |
|---|---|---|
| **Customer Website & Astrologer Panel (`apps/web`)** | `http://localhost:3000` | Includes `/astrologer-panel` |
| **Admin Operations Portal (`apps/admin`)** | `http://localhost:3001` | Operations console |
| **NestJS REST API (`apps/api`)** | `http://localhost:4000/api/v1` | Global `/api` prefix + URI version `1` |
| **Swagger API Docs (`apps/api`)** | `http://localhost:4000/api/docs` | OpenAPI interactive UI |
| **WebSocket Namespace (`apps/api`)** | `http://localhost:4000/consultations` | Socket.IO authenticated gateway |
| **PostgreSQL 16 (`docker-compose.yml`)** | `localhost:5432` | Database `astrodev` |
| **Redis 7 (`docker-compose.yml`)** | `localhost:6379` | Cache, BullMQ queues |

---

## Current Production-Readiness Limitations

AstroDev is **not yet production-ready**; the following P0/P1 gaps remain open:
1. **Uncommitted & Unverified Phase 2A.1 Database Work**: The 33-model Prisma schema and `20261207180000_init` SQL migration exist only as uncommitted local changes, have not been executed against a live PostgreSQL 16 instance in this workspace, and currently introduce 3 `tsc` (`noUncheckedIndexedAccess`) errors in `apps/api/src/database.pg.spec.ts` and `apps/api/src/schema-migration.spec.ts` that block `bun run typecheck`, `bun run lint`, and `bun run build`.
2. **Backend P0 Security & Correctness Gaps**: `JwtAuthGuard` does not verify Redis session/user revocation, `POST /auth/logout` rejects expired access tokens, `ServicesController` has a paused-day slot fallback bug, `BookingsService` lacks `birthProfileId` IDOR validation and shift checks, `ConsultationsService` caps overrun charges silently and lacks `pause`/`resume`/WS `session:tick`/`session:end` and room ID alignment, and `AstrologyService.createPoojaOrder` lacks client `idempotencyKey`.
3. **42 Missing REST Endpoints & Frontend `localStorage` Adapters**: Support tickets (`/help` & `/admin/tickets`), wallet auto-recharge, dossier ordering, tarot/pooja history lists, astrologer profile/status/payouts, and most admin governance mutations currently persist only to browser `localStorage`.
4. **External Providers & Worker**: Razorpay checkout/verification/refund/native webhook parsing, MSG91 DLT template dispatch, SMTP email transport, LiveKit/Agora RTC media client + server SDK, S3/R2 object storage, and real BullMQ worker processors (`apps/worker/src/main.ts` only logs to stdout) are incomplete or unverified against live services.

---

## Project Documentation

| Document | Purpose |
|---|---|
| [Implementation Progress](docs/IMPLEMENTATION_PROGRESS.md) | **Primary progress tracker** — milestone statuses, implementation evidence, verification results & next task |
| [Project Plan](docs/PROJECT_PLAN.md) | High-level phase checklist (historical baseline; see `IMPLEMENTATION_PROGRESS.md` for live status) |
| [Architecture](docs/ARCHITECTURE.md) | Monorepo structure, implemented vs target flows, financial & WebSocket architecture |
| [Database Schema](docs/DATABASE.md) | PostgreSQL 16 / Prisma 33-table schema, baseline migration, constraints & seeding guide |
| [API Specification](docs/API.md) | Complete specification of all 56 implemented REST endpoints, `/consultations` WS gateway & proposed APIs |
| [API Inventory](docs/API_INVENTORY.md) | Endpoint-by-endpoint audit classification (56 existing, 42 missing, WS events) |
| [API Gap Analysis](docs/API_GAP_ANALYSIS.md) | Page-by-page `apps/web` and `apps/admin` integration audit & `localStorage` mock inventory |
| [API Contracts](docs/API_CONTRACTS.md) | Target contracts for all 42 missing endpoints, 2 WS events & existing endpoint remediations |
| [Backend Implementation Plan](docs/BACKEND_IMPLEMENTATION_PLAN.md) | Prioritized P0/P1/P2 roadmap, security findings, integration audit & dependency sequence |
| [External Integrations](docs/INTEGRATIONS.md) | Provider boundaries, adapter implementations, env vars, fallback behavior & production readiness |
| [Design System](docs/DESIGN_SYSTEM.md) | Stitch Vedic Sanctuary color tokens, typography & 24-screen inventory |
| [Technical Decisions](docs/TECHNICAL_DECISIONS.md) | Architectural decision records (ADR log) |

---

## Documentation Maintenance Rules

Documentation synchronization is part of the **Definition of Done** for every future implementation task and milestone. Any pull request or milestone that modifies or adds any of the following **must** update the corresponding documentation files in the same change set:

| Change Scope | Required Documentation Updates |
|---|---|
| **REST APIs** (routes, auth/RBAC, query/body/response shapes, error codes) | [`docs/API.md`](docs/API.md), [`docs/API_INVENTORY.md`](docs/API_INVENTORY.md), [`docs/API_CONTRACTS.md`](docs/API_CONTRACTS.md), [`docs/API_GAP_ANALYSIS.md`](docs/API_GAP_ANALYSIS.md) |
| **WebSocket Events** (namespace, client/server payloads, room semantics) | [`docs/API.md`](docs/API.md), [`docs/API_INVENTORY.md`](docs/API_INVENTORY.md), [`docs/API_CONTRACTS.md`](docs/API_CONTRACTS.md), [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) |
| **Database Schema & Migrations** (models, enums, indexes, SQL constraints, seed) | [`docs/DATABASE.md`](docs/DATABASE.md) |
| **Shared Types & Validation Contracts** (`@astrodev/types`, `@astrodev/validations`) | [`docs/API_CONTRACTS.md`](docs/API_CONTRACTS.md), [`docs/API.md`](docs/API.md) |
| **Environment Variables & Scripts** (`.env.example`, `package.json`, `env.ts`) | [`README.md`](README.md), [`docs/INTEGRATIONS.md`](docs/INTEGRATIONS.md) |
| **External Providers & Worker Jobs** (payment, SMS, email, RTC, storage, BullMQ) | [`docs/INTEGRATIONS.md`](docs/INTEGRATIONS.md), [`docs/BACKEND_IMPLEMENTATION_PLAN.md`](docs/BACKEND_IMPLEMENTATION_PLAN.md) |
| **Architecture & Deployment** (apps, modules, caching, scaling, Docker/CI) | [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md), [`README.md`](README.md) |
| **Milestone Completion & Verification** (tests, builds, blockers) | [`docs/IMPLEMENTATION_PROGRESS.md`](docs/IMPLEMENTATION_PROGRESS.md), [`docs/BACKEND_IMPLEMENTATION_PLAN.md`](docs/BACKEND_IMPLEMENTATION_PLAN.md) |

Never describe development fallbacks, `localStorage` adapters, or unverified migrations/integrations as production-ready. Always record actual verification commands and outcomes rather than copying prior runs.
