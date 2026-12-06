# AstroDev Architecture Blueprint

## 1. Overview
AstroDev is a production-grade, single-astrologer Vedic Astrology platform centered on Acharya Dev Sharma's consultation sanctuary, offering public astrology tools, OTP-based authentication, booking and slot management, a double-entry wallet & payment ledger, real-time chat/audio/video consultations, and astrologer/admin operational consoles.

## 2. Monorepo Structure

```
astrodev/
├── apps/
│   ├── web/            # Next.js App Router customer & astrologer website (port 3000)
│   ├── admin/          # Next.js App Router operations & admin portal (port 3001)
│   ├── api/            # NestJS + Express REST & Socket.IO WebSocket API (port 4000)
│   └── worker/         # BullMQ background job processor (notifications, billing reconciliation, PDFs)
├── packages/
│   ├── ui/             # Shared Vedic Sanctuary design system components & tokens
│   ├── types/          # Shared TypeScript domain interfaces & API contracts
│   ├── validations/    # Shared Zod schemas for forms and API DTO validation
│   ├── config/         # Shared ESLint, TypeScript, and Tailwind preset configuration
│   └── utils/          # Currency formatting, astronomical helpers, date/IST utilities
├── infrastructure/
│   ├── docker/         # Dockerfiles for web, admin, api, worker
│   └── deployment/     # Nginx/reverse proxy & production compose templates
├── docs/               # Architecture, DB, API, Design System, Integrations, Progress
├── docker-compose.yml
├── turbo.json
└── package.json
```

## 3. Architectural Decisions
- **Shared Packages (`packages/*`)**: Pure TypeScript/React source packages compiled via Next.js `transpilePackages` and `tsc` / NestJS paths so there is zero build-step friction across apps while preserving strict type safety.
- **API Architecture (`apps/api`)**: Modular NestJS (`@nestjs/platform-express`) with `/api/v1` URI versioning, Swagger (`/api/docs`), global `ValidationPipe` (`whitelist: true`, `transform: true`), centralized exception filter returning standardized envelopes (`{ success, data, meta, timestamp }` / `{ success: false, error }`), JWT + HTTP-only cookie auth, and RBAC (`CUSTOMER`, `ASTROLOGER`, `ADMIN`).
- **Financial Integrity**: Wallet balance is derived/maintained strictly inside PostgreSQL serializable/row-locked `$transaction` blocks alongside immutable `wallet_transactions` ledger rows, `payments` verification records, and idempotency keys.
- **Real-time Consultations**: Socket.IO gateway (`/consultations`) authenticated via JWT, managing session lifecycle (`SCHEDULED`, `WAITING`, `ACTIVE`, `PAUSED`, `COMPLETED`, `CANCELLED`), heartbeat reconnection recovery, and per-minute/per-second billing ticks.
- **Real Vedic Calculations**: Astronomical ephemeris & sidereal Lahiri Ayanamsa planetary longitude calculations (`astronomy-engine` / deterministic astronomical formulas clearly separated from interpretive text), Ashtakoot 36-point Guna Milan, Vimshottari Dasha, and Panchang computations.
