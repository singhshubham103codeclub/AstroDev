# AstroDev — Single Astrologer Vedic Astrology Platform

Production-grade full-stack Vedic astrology platform centered on **Acharya Dev Sharma**, faithfully implementing the 24 Stitch Vedic Sanctuary design references.

## Architecture
- `apps/web` — Next.js 15 App Router Customer Website & Astrologer Panel (`http://localhost:3000`)
- `apps/admin` — Next.js 15 App Router Admin Operations Portal (`http://localhost:3001`)
- `apps/api` — NestJS + Express REST API (`/api/v1`, Swagger `/api/docs`) + Socket.IO (`/consultations`) + Prisma (`http://localhost:4000`)
- `apps/worker` — BullMQ background job processor (notifications, payment reconciliation)
- `packages/*` — Shared `@astrodev/ui`, `@astrodev/types`, `@astrodev/validations`, `@astrodev/utils`, `@astrodev/config`

## Quick Start (Local Development)

1. Copy environment variables:
   ```bash
   cp .env.example .env
   ```
2. Start PostgreSQL 16 and Redis 7:
   ```bash
   docker compose up -d
   ```
3. Install dependencies & generate Prisma Client:
   ```bash
   bun install # or npm install
   npm run db:generate
   ```
4. Apply database migrations & seed Acharya Dev Sharma + Services:
   ```bash
   npm run db:migrate
   npm run db:seed
   ```
5. Run all development servers:
   ```bash
   npm run dev
   ```

## Documentation
- [Project Plan](docs/PROJECT_PLAN.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Database Schema](docs/DATABASE.md)
- [API Specification](docs/API.md)
- [Design System](docs/DESIGN_SYSTEM.md)
- [External Integrations](docs/INTEGRATIONS.md)
- [Technical Decisions](docs/TECHNICAL_DECISIONS.md)
- [Implementation Progress](docs/IMPLEMENTATION_PROGRESS.md)
