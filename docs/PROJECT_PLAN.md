# AstroDev Implementation Plan & Checklist

> **Historical Checklist (Updated `2026-12-11`)**
> For authoritative milestone statuses, commit baselines (`bad373dbb7d161c8eebf09e6ac65fe0ef7e57bb4` + uncommitted Phase 2A.1 work), and verification evidence, see **[IMPLEMENTATION_PROGRESS.md](./IMPLEMENTATION_PROGRESS.md)**.

## Phase 0 — Workspace & Source Inspection
- [x] Inspect empty workspace (`/home/shubh/AstroDev`) and host tooling
- [x] Extract Stitch design reference archive into `docs/design-reference/` without modifying source zip
- [x] Inventory all 24 HTML files, shell types, color tokens, typography, and embedded PNG assets
- [x] Extract 4 unique PNG assets to `docs/design-reference/extracted-assets/`
- [x] Document Architecture, Database, API, Design System, Integrations, and Technical Decisions

## Phase 1 — Project Foundation
- [x] Configure Turborepo monorepo (`package.json`, `turbo.json`, `docker-compose.yml`)
- [x] Create shared packages (`packages/config`, `packages/types`, `packages/validations`, `packages/utils`, `packages/ui`) *(pending Phase 2A.2 additions for new Phase 2A.1 enums & Zod DTOs)*
- [x] Scaffold `apps/api` (NestJS + Express + Swagger + Prisma + Redis/BullMQ + health check)
- [x] Scaffold `apps/web` (Next.js App Router + Tailwind + React Query + React Hook Form + Zod)
- [x] Scaffold `apps/admin` (Next.js App Router operations portal)
- [x] Scaffold `apps/worker` (BullMQ worker stub — consumer logic pending Phase 2C)
- [ ] Verify install, Prisma client generation, TypeScript check, and linting *(blocked on 3 `noUncheckedIndexedAccess` TS errors in uncommitted `database.pg.spec.ts` & `schema-migration.spec.ts`)*

## Phase 2 & 3 — Design System & Customer Frontend
- [x] Implement exact Stitch design tokens, fonts (`Epilogue`, `Plus Jakarta Sans`, `Material Symbols Outlined`), and animations
- [x] Build shared Header (promo bar + nav + wallet pill + CTA), Footer, and Dashboard Sidebar
- [x] Implement all 20+ customer pages faithfully matching the 24 HTML references *(25 routes in `apps/web` + 15 routes in `apps/admin`; real API integration & `localStorage` replacement ongoing in Phase 2D)*

## Phase 4 to 9 — Backend Modules & Dashboards
- [ ] Auth, OTP, Sessions, RBAC, User & Birth Profiles *(partially implemented; needs Redis revocation, `@Public()` logout, 404 ownership fixes, OTP throttling, real SMS/Email delivery)*
- [ ] Services, Astrologer Availability, Atomic Booking & Double-Booking Prevention *(partially implemented; baseline PG migration & GiST exclusion staged locally in uncommitted Phase 2A.1; needs live PG run + `birthProfileId` IDOR & day-off fixes)*
- [ ] Wallet Ledger, Payment Verification, Webhooks, Idempotency & Refunds *(partially implemented; needs native Razorpay webhook/verify API calls, Pooja idempotency, gateway refunds)*
- [ ] Real-Time Chat/Audio/Video Consultations & Session Billing *(partially implemented; needs WS room unification, `/pause`/`/resume`, free-trial cap, `session:tick`/`session:end`, live RTC SDK)*
- [ ] Real Astronomical Kundli, Matching, Panchang, Horoscope, Calculators, Tarot, Pooja, PDF Reports *(real ephemeris engine active; needs city-aware Panchang, per-slug calculator behavior, Tarot/Pooja/Dossier endpoints, S3 PDFs)*
- [ ] Astrologer & Admin Dashboards + Audit Logs *(UI pages built; 42 missing operational/admin/support/payout REST endpoints pending)*

## Phase 10 & 11 — Verification & Production Readiness
- [ ] Unit tests (`utils`, `validations`, astrology engine, wallet & booking logic) *(26/26 offline tests pass; mocked DB/Redis; missing validator/worker/controller test breadth)*
- [ ] Backend integration tests (Supertest + NestJS testing module + live PostgreSQL suite) *(live PG `database.pg.spec.ts` written locally, failing TS check and awaiting PostgreSQL 16 environment)*
- [ ] Frontend build, typecheck, lint, and E2E Playwright specs *(`web`, `admin`, `worker` builds & 3/3 E2E smoke tests pass; root Turbo `typecheck`/`lint`/`build` blocked on `@astrodev/api` spec TS errors)*
- [ ] Production Dockerfiles, CI/CD workflow, and deployment guide *(Dockerfiles & `.github/workflows/ci.yml` exist; `infrastructure/deployment/` proxy configs and live provider sign-off pending)*
