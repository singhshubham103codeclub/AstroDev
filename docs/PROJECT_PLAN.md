# AstroDev Implementation Plan & Checklist

## Phase 0 — Workspace & Source Inspection
- [x] Inspect empty workspace (`/home/shubh/AstroDev`) and host tooling
- [x] Extract Stitch design reference archive into `docs/design-reference/` without modifying source zip
- [x] Inventory all 24 HTML files, shell types, color tokens, typography, and embedded PNG assets
- [x] Extract 4 unique PNG assets to `docs/design-reference/extracted-assets/`
- [x] Document Architecture, Database, API, Design System, Integrations, and Technical Decisions

## Phase 1 — Project Foundation
- [ ] Configure Turborepo monorepo (`package.json`, `turbo.json`, `docker-compose.yml`)
- [ ] Create shared packages (`packages/config`, `packages/types`, `packages/validations`, `packages/utils`, `packages/ui`)
- [ ] Scaffold `apps/api` (NestJS + Express + Swagger + Prisma + Redis/BullMQ + health check)
- [ ] Scaffold `apps/web` (Next.js App Router + Tailwind + React Query + React Hook Form + Zod)
- [ ] Scaffold `apps/admin` (Next.js App Router operations portal)
- [ ] Scaffold `apps/worker` (BullMQ worker consumers)
- [ ] Verify install, Prisma client generation, TypeScript check, and linting

## Phase 2 & 3 — Design System & Customer Frontend
- [ ] Implement exact Stitch design tokens, fonts (`Epilogue`, `Plus Jakarta Sans`, `Material Symbols Outlined`), and animations
- [ ] Build shared Header (promo bar + nav + wallet pill + CTA), Footer, and Dashboard Sidebar
- [ ] Implement all 20+ customer pages faithfully matching the 24 HTML references

## Phase 4 to 9 — Backend Modules & Dashboards
- [ ] Auth, OTP, Sessions, RBAC, User & Birth Profiles
- [ ] Services, Astrologer Availability, Atomic Booking & Double-Booking Prevention
- [ ] Wallet Ledger, Payment Verification, Webhooks, Idempotency & Refunds
- [ ] Real-Time Chat/Audio/Video Consultations & Session Billing
- [ ] Real Astronomical Kundli, Matching, Panchang, Horoscope, Calculators, Tarot, Pooja, PDF Reports
- [ ] Astrologer & Admin Dashboards + Audit Logs

## Phase 10 & 11 — Verification & Production Readiness
- [ ] Unit tests (`utils`, `validations`, astrology engine, wallet & booking logic)
- [ ] Backend integration tests (Supertest + NestJS testing module)
- [ ] Frontend build, typecheck, lint, and E2E Playwright specs
- [ ] Production Dockerfiles, CI/CD workflow, and deployment guide
