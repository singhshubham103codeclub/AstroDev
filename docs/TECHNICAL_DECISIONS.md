# Technical Decisions Log

## TD-001: Package Manager & Monorepo Tooling
- **Context**: Target stack specifies Bun + Turborepo. Inspection showed `node v24.21.0` and `npm 11.19.0` are installed on the machine, while `bun` binary is not currently installed.
- **Decision**: Configure standard `workspaces` in root `package.json` compatible with both `bun` and `npm`, with `turbo` for task orchestration. Use `npm` locally when `bun` is absent, and include `bun.lock` / Bun instructions in `README.md` and `Dockerfile`s.

## TD-002: Database & Cache Availability in Local Environment
- **Context**: `docker`, `postgresql` (`psql`), and `redis-server` are not installed on the current host environment.
- **Decision**: Author the full production PostgreSQL Prisma schema, SQL migration files, `docker-compose.yml` (PostgreSQL 16 + Redis 7), and graceful health checks. Verify schema validity and Prisma Client generation (`prisma generate`) locally, and cover business logic & HTTP routes with deterministic Vitest/Supertest tests. Clearly document that live DB/Redis connection checks require running `docker compose up -d` or providing `DATABASE_URL` and `REDIS_URL`.

## TD-003: Design System Fidelity Across Two Stitch Shells
- **Context**: Inspection of the 24 HTML files revealed two closely related dark Vedic palettes: `web_standard` (`#110b02` background, `#f7ee7a` primary, `#f08a2c` secondary-container) and `web_dashboard` / workspace (`#1b1203` background, `#ffba49` primary, `#d97818` secondary-container).
- **Decision**: Support semantic CSS variables in `@astrodev/ui` so public `web_standard` routes and `web_dashboard`/`workspace` routes preserve the exact hex tokens from their respective Stitch reference screens without visual drift.

## TD-004: Vedic Astrology Calculations
- **Context**: Prompt prohibits fake astronomical calculations and requires separating calculated data from interpretive text.
- **Decision**: Use `astronomy-engine` (VSOP87/ELP2000 high-precision ephemeris) combined with standard Lahiri (Chitrapaksha) Ayanamsa for true sidereal planetary longitudes, houses, Nakshatra/Pada, Panchang (Tithi, Yoga, Karana, Sunrise/Sunset, Rahu Kaal), Vimshottari Dasha, and 36-point Ashtakoot Guna Milan.
