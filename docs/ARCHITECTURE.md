# AstroDev Architecture Blueprint

> **Last Verified**: `2026-12-11` | **Stack Runtime**: Bun `1.1.38` + Turborepo `2.3.3` + TypeScript `5.7.2` + Node.js `>=20`
> Explicitly distinguishes **Implemented Architecture** from **Planned / Future Architecture** across applications, packages, security flows, financial ledgers, WebSockets, and deployment infrastructure.

---

## 1. System Overview & Monorepo Structure

AstroDev is a single-astrologer Vedic Astrology platform centered on Acharya Dev Sharma's consultation sanctuary, structured as a monorepo with `4` applications and `5` workspace packages.

### Actual Verified Repository Tree

```text
AstroDev/
├── apps/
│   ├── web/                    # Next.js App Router storefront, astrology tools & Astrologer Panel (port 3000)
│   ├── admin/                  # Next.js App Router operations & governance portal (port 3001)
│   ├── api/                    # NestJS (Express) REST + Socket.IO WebSocket API (port 4000)
│   └── worker/                 # BullMQ worker process (notifications & reconciliation queues)
├── packages/
│   ├── ui/                     # Shared React UI components (MaterialIcon) & design tokens
│   ├── types/                  # Shared domain enums, API envelope & astrology interfaces
│   ├── validations/            # Shared Zod validation schemas & inferred input types
│   ├── utils/                  # INR/IST/pagination formatters & astronomy-engine Vedic math
│   └── config/                 # Shared tsconfig, ESLint, and Tailwind base configs
├── infrastructure/
│   └── docker/                 # Dockerfile.web, Dockerfile.admin, Dockerfile.api, Dockerfile.worker
├── .github/workflows/ci.yml    # GitHub Actions pipeline (PG 16, Redis 7, Bun, Playwright)
├── docs/                       # Architecture, Database, API, Contracts, Integrations, Plans
├── docker-compose.yml          # Local PostgreSQL 16 (`5432`) + Redis 7 (`6379`)
├── package.json                # Bun/Turbo root workspace scripts (`packageManager: bun@1.1.38`)
└── turbo.json                  # Pipeline tasks (dev, build, lint, typecheck, test, clean)
```

> **Tree Note**: No `infrastructure/deployment/` directory or reverse-proxy Nginx manifests exist yet (deployment proxy manifests are **Future Architecture**).

---

## 2. Implemented System Topology

```mermaid
flowchart LR
  Customer["Customer Browser (3000)"] --> WebApp["apps/web Next.js"]
  Acharya["Astrologer Browser (3000)"] --> WebApp
  AdminUser["Admin Browser (3001)"] --> AdminApp["apps/admin Next.js"]

  WebApp -->|"REST /api/v1 & WS /consultations"| ApiApp["apps/api NestJS + Socket.IO (4000)"]
  AdminApp -->|"REST /api/v1 (Bearer JWT)"| ApiApp

  ApiApp -->|"Prisma ORM"| Postgres["PostgreSQL 16 (5432)"]
  ApiApp -->|"ioredis Cache & Health"| Redis["Redis 7 (6379)"]
  ApiApp -->|"BullMQ Enqueue"| Redis
  Redis -->|"BullMQ Consume"| WorkerApp["apps/worker (Logging Stub)"]

  ApiApp -.->|"Http / HMAC Adapters"| Providers["Razorpay / MSG91 / Resend / RTC / Local Disk"]
```

---

## 3. Applications & Shared Packages

### 3.1 Next.js Frontend Applications
- **`apps/web` (Port `3000`)**: Next.js App Router (`transpilePackages` includes `@astrodev/ui`, `@astrodev/types`, `@astrodev/validations`, `@astrodev/utils`, `@astrodev/config`; `images.unoptimized: true`). Hosts public storefront routes, Vedic calculators (`astronomy-engine` client fallback), Kundli charts, booking flow, wallet UI, Socket.IO `/consultations` client room (`consultation/[id]`, `call`, `completed`), and the `/astrologer-panel` workspace.
- **`apps/admin` (Port `3001`)**: Separate Next.js App Router portal (`transpilePackages` includes `@astrodev/ui`, `@astrodev/types`, `@astrodev/utils`, `@astrodev/config`). Connects to `/api/v1/admin/*`, `/api/v1/services`, `/api/v1/astrologers/primary`, `/api/v1/reviews`, and `/api/v1/health`.
- **Current Integration Caveat**: Features lacking backend routes currently use `localStorage` business adapters (`help`, `tarot`, `pooja`, `wallet` auto-recharge, `astrologer-panel` profile/booking statuses/payouts, and several `apps/admin` governance toggles). `apps/admin` currently omits `credentials: 'include'` and uses `sessionStorage` bearer JWTs (see [API_GAP_ANALYSIS.md](./API_GAP_ANALYSIS.md)).

### 3.2 NestJS Backend (`apps/api`, Port `4000`)
Bootstrapped in `apps/api/src/main.ts` with:
- `rawBody: true` (required for `POST /api/v1/payments/webhooks/:provider` HMAC signature verification).
- Security middleware: `helmet()`, `cookieParser()`, `enableCors({ origin, credentials: true })`.
- URI versioning: `setGlobalPrefix('api')` + `VersioningType.URI` (`defaultVersion: '1'`), producing `/api/v1/*`.
- OpenAPI docs served at `/api/docs`.
- **Active Feature Modules (`11` Modules, `56` REST Routes)**:
  `HealthModule`, `AuthModule`, `UsersModule`, `ServicesModule`, `BookingsModule`, `WalletModule`, `ConsultationsModule` (+ `ConsultationsGateway`), `AstrologyModule`, `ReviewsModule`, `AstrologerPanelModule`, `AdminModule`.
- **Infrastructure Global Modules**: `DatabaseModule` (`PrismaService`, `RedisService`), `IntegrationsModule`, `JobsModule`.

### 3.3 Background Worker (`apps/worker`)
- Implemented in `apps/worker/src/main.ts` using `bullmq` `Worker` instances subscribed to `astrodev-notifications` and `astrodev-reconciliation`.
- **Current State**: Consumer handlers log payload summaries to `console.log` without importing Prisma or email/SMS/payment adapters (logging-only development stub).

### 3.4 PostgreSQL, Prisma & Redis
- **PostgreSQL + Prisma**: Committed `HEAD` (`bad373d`) defines `26` models without SQL migrations. Uncommitted local Phase 2A.1 changes expand `schema.prisma` to `33` models and `17` enums alongside `apps/api/prisma/migrations/20261207180000_init/migration.sql` (including `btree_gist`, `booking_slots` GiST overlap exclusion, and `wallets` non-negative CHECK constraints — pending strict-TS spec fixes and live PG 16 verification). See [DATABASE.md](./DATABASE.md).
- **Redis (`RedisService`)**: Fail-open `ioredis` client (`lazyConnect: true`, `enableOfflineQueue: false`) used for health `PING`, `services:list:<category>` (120s TTL), and `panchang:<date>:<loc>` (3600s TTL). Cache invalidation (`del`), token revocation, Redis throttling, and `@socket.io/redis-adapter` are **not yet implemented**.

### 3.5 Shared Packages (`packages/*`)
- `@astrodev/types`: Domain enums, envelope interfaces, and astrology calculation result contracts. *(Sync gap: Phase 2A.1 added `BOOKING_RELEASE` & `DOSSIER_DEBIT`, but the 10 new Prisma enums are not yet exported here.)*
- `@astrodev/validations`: Shared Zod schemas used by `apps/web` forms and `apps/api` `ZodValidationPipe`.
- `@astrodev/utils`: Currency/duration/pagination/IST formatters and real VSOP87/ELP2000 + Lahiri Ayanamsa Vedic calculations (`vedic-engine.ts`).
- `@astrodev/ui`: Minimal shared UI primitives (`MaterialIcon`) and base styles.
- `@astrodev/config`: Shared ESLint, Prettier, TypeScript (`noUncheckedIndexedAccess: true`), and Tailwind presets.

---

## 4. Request Lifecycle, Auth, Authorization & API Envelope

```mermaid
flowchart TD
  Req["Incoming HTTP Request"] --> Mw["Helmet + CookieParser + CORS + rawBody"]
  Mw --> Throttler["ThrottlerGuard (120 req/60s in-memory)"]
  Throttler --> JwtGuard["JwtAuthGuard (Bearer JWT or cookie; @Public bypasses)"]
  JwtGuard --> RoleGuard["RolesGuard (@Roles metadata vs req.user.role)"]
  RoleGuard --> ZodPipe["Per-Route ZodValidationPipe (BadRequest VALIDATION_ERROR)"]
  ZodPipe --> Controller["NestJS Controller & Service"]
  Controller -->|"Success"| Env["ResponseEnvelopeInterceptor ({ success: true, data, meta?, timestamp })"]
  Controller -->|"Error"| Filter["GlobalExceptionFilter ({ success: false, error: { code, message, details? }, timestamp })"]
```

- **Auth & Token Issue (`AuthService`)**:
  - Supports 6-digit HMAC-hashed OTP (`requestOtp` -> `verifyOtp`, max attempts + lockout, auto-provisions `CUSTOMER` + `Wallet`) and password `register`/`login` (`bcryptjs`).
  - Issues short-lived JWT access tokens (`JWT_ACCESS_TTL ?? '15m'`) + 40-byte hex refresh tokens (`30d` stored hashed in `UserSession`) in JSON body and `httpOnly` `sameSite: 'lax'` cookies (`astrodev_access_token`, `astrodev_refresh_token`).
- **Auth Known Security Gaps**:
  - `JwtAuthGuard` verifies JWT signature/expiry only and does not check Redis revocation or `UserSession.revokedAt` / `User.isActive` per request.
  - `POST /auth/logout` is guarded (fails `401` on expired access JWT instead of `@Public()`).
  - Neither frontend retries `401` with `POST /auth/refresh`, and refresh token reuse detection is absent.

---

## 5. Core Domain Flows (Implemented vs Planned)

### 5.1 Financial & Wallet Transaction Flow (Implemented Core)
- **Ledger Model**: Double-entry balance snapshot (`Wallet.balancePaise`, `Wallet.lockedPaise`) paired with append-only `WalletTransaction` (`idempotencyKey @unique`, `balanceAfterPaise`).
- **Recharge Flow**: `POST /payments/recharge/initiate` creates `INITIATED` `Payment` + gateway order -> `POST /payments/recharge/verify` (or raw-body HMAC `POST /payments/webhooks/:provider`) atomically transitions `Payment` (`updateMany` guard) -> increments `Wallet.balancePaise` -> creates `RECHARGE_CREDIT` (+ `PROMO_BONUS` if promo matched) -> enqueues `reconciliationQueue`.
- **Known Financial Gaps**: Gateway `/verify` checks local HMAC only without querying Razorpay capture API; webhooks expect custom JSON shape rather than native Razorpay/Stripe format; `AdminController.processRefund` credits internal wallet without calling gateway refund API; `PoojaOrder` lacks client `idempotencyKey`; `settleConsultationInTx` caps settlement debit at `availablePaise`.

### 5.2 Booking & Consultation Lifecycle

```mermaid
stateDiagram-v2
  [*] --> CONFIRMED: "POST /bookings (holds 5m rate or free trial)"
  CONFIRMED --> RESCHEDULED: "PATCH /bookings/:id/reschedule"
  CONFIRMED --> CANCELLED: "PATCH /bookings/:id/cancel (releases slot + hold)"
  RESCHEDULED --> CANCELLED: "PATCH /bookings/:id/cancel"
  CONFIRMED --> IN_PROGRESS: "POST /consultations/:bookingId/start (session -> ACTIVE)"
  RESCHEDULED --> IN_PROGRESS: "POST /consultations/:bookingId/start"
  IN_PROGRESS --> COMPLETED: "POST /consultations/:id/end (settles billedSeconds)"
```

- **WebSocket Gateway (`/consultations`)**: Verifies JWT during `handleConnection` and handles `session:join`, `session:message`, `session:typing`, and `session:reconnect` (participant access checked via `ConsultationsService`).
- **Known Lifecycle Gaps**: Slot availability ignores `isActive: false` paused days (`09:00–21:00` fallback bug); bookings skip `birthProfileId` IDOR & availability checks; `astrologer-panel` navigates using `booking.id` while customer uses `session.id` (splitting Socket.IO rooms); `/pause`, `/resume`, `session:tick`, and `session:end` are **not yet implemented**.

---

## 6. Configuration & Environment Variables Architecture

`apps/api/src/config/env.ts` (`validateEnv`) validates core API config at startup (`NODE_ENV === 'production'` enforces >=32-char non-default `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `OTP_HASH_SECRET`, distinct JWT secrets, and `ALLOW_DEV_SANDBOX_GATEWAY !== 'true'`).

> **Observed `.env.example` vs Runtime Discrepancies**:
> - Variables in `.env.example` currently **unused** by API/adapter code: `COOKIE_SECRET`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `S3_ENDPOINT`, `ASTROLOGY_PROVIDER`, `ASTRO_API_KEY`. (`S3_BUCKET`/`S3_ACCESS_KEY`/`S3_SECRET_KEY` are mode-checked only; no S3 SDK uploads exist.)
> - Variables read by runtime/tests/seed **absent** from `.env.example`: `EMAIL_API_KEY` (Resend), `PORT` (`4000`), `SKIP_DB_CONNECT`, `SKIP_REDIS_CONNECT`, `SEED_DEFAULT_PASSWORD`, `ALLOW_DEMO_SEED`, `PLAYWRIGHT_BASE_URL`.

---

## 7. Implemented vs Future Architecture Summary

| Architectural Layer | Implemented Today (`2026-12-11`) | Future / Planned Architecture |
|---|---|---|
| **Runtime Topology** | Single-node Next (`3000`, `3001`), NestJS (`4000`), BullMQ stub worker, Compose Postgres `16` (`5432`) + Redis `7` (`6379`) | Multi-replica horizontal scaling (`@socket.io/redis-adapter`, `ThrottlerStorageRedisService`), Nginx/TLS ingress under `infrastructure/deployment/` |
| **Database Layer** | Committed `26` models; uncommitted Phase 2A.1 `33` models + `20261207180000_init` SQL migration (unapplied locally) | Verified PG 16 migration deployment, strict booking/wallet constraint error translation, S3 `pdfStorageKey` lifecycle |
| **Worker & Async** | `JobsService` enqueue + `console.log` stub in `apps/worker` | Prisma + Resend/SMTP + MSG91 + Razorpay reconciliation + PDF generation workers |
| **Realtime & Media** | Socket.IO chat/presence/typing (`4` handlers) + manual HS256 RTC stub + static call view | `session:tick` / `session:end` wallet billing loop, `/pause` & `/resume`, LiveKit server/client SDK media streams |
