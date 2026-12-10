# Technical Decisions Log

> Historical architectural decisions from Phase 0 are preserved intact below, with dated addenda documenting verified changes in repository tooling and database infrastructure.

## TD-001: Package Manager & Monorepo Tooling
- **Context**: Target stack specifies Bun + Turborepo. Inspection showed `node v24.21.0` and `npm 11.19.0` are installed on the machine, while `bun` binary is not currently installed.
- **Decision**: Configure standard `workspaces` in root `package.json` compatible with both `bun` and `npm`, with `turbo` for task orchestration. Use `npm` locally when `bun` is absent, and include `bun.lock` / Bun instructions in `README.md` and `Dockerfile`s.
- **2026-12-11 Update**: `bun` (`1.1.38`) and `bun.lockb` are now installed and configured in both root `package.json` (`"packageManager": "bun@1.1.38"`) and `.github/workflows/ci.yml`, while Dockerfiles (`infrastructure/docker/Dockerfile.*`) continue to use Node `22-alpine` + `npm install --workspaces --include-workspace-root`.

## TD-002: Database & Cache Availability in Local Environment
- **Context**: `docker`, `postgresql` (`psql`), and `redis-server` are not installed on the current host environment.
- **Decision**: Author the full production PostgreSQL Prisma schema, SQL migration files, `docker-compose.yml` (PostgreSQL 16 + Redis 7), and graceful health checks. Verify schema validity and Prisma Client generation (`prisma generate`) locally, and cover business logic & HTTP routes with deterministic Vitest/Supertest tests. Clearly document that live DB/Redis connection checks require running `docker compose up -d` or providing `DATABASE_URL` and `REDIS_URL`.
- **2026-12-11 Update**: Host audit confirms `docker`, `psql`, and `redis-cli` remain absent on the local sandbox machine. Offline unit/integration tests execute with `SKIP_DB_CONNECT=true` / `SKIP_REDIS_CONNECT=true`, while `.github/workflows/ci.yml` provisions ephemeral PostgreSQL 16 and Redis 7 service containers for live migration, seed, and constraint testing (`bun run --cwd apps/api test:db`).

## TD-003: Design System Fidelity Across Two Stitch Shells
- **Context**: Inspection of the 24 HTML files revealed two closely related dark Vedic palettes: `web_standard` (`#110b02` background, `#f7ee7a` primary, `#f08a2c` secondary-container) and `web_dashboard` / workspace (`#1b1203` background, `#ffba49` primary, `#d97818` secondary-container).
- **Decision**: Support semantic CSS variables in `@astrodev/ui` so public `web_standard` routes and `web_dashboard`/`workspace` routes preserve the exact hex tokens from their respective Stitch reference screens without visual drift.

## TD-004: Vedic Astrology Calculations
- **Context**: Prompt prohibits fake astronomical calculations and requires separating calculated data from interpretive text.
- **Decision**: Use `astronomy-engine` (VSOP87/ELP2000 high-precision ephemeris) combined with standard Lahiri (Chitrapaksha) Ayanamsa for true sidereal planetary longitudes, houses, Nakshatra/Pada, Panchang (Tithi, Yoga, Karana, Sunrise/Sunset, Rahu Kaal), Vimshottari Dasha, and 36-point Ashtakoot Guna Milan.

## TD-005: PostgreSQL-Native Slot Exclusion & Wallet Integrity Constraints (`2026-12-11`, Uncommitted Phase 2A.1)
- **Context**: Relying solely on `READ COMMITTED` application queries and a `@@unique([astrologerId, slotStartUtc])` index leaves `booking_slots` vulnerable to concurrent overlapping reservations (`10:00–10:30` vs `10:15–10:45`), and Prisma schema syntax cannot express non-negative balance `CHECK` predicates directly.
- **Decision**: Extend the baseline Prisma migration (`apps/api/prisma/migrations/20261207180000_init/migration.sql`) with PostgreSQL `btree_gist`, an immutable `"astrodev_utc_tstzrange"` helper, `booking_slots_valid_range_check`, `booking_slots_no_overlap_excl` (`EXCLUDE USING gist (...) WHERE (is_reserved = true)`), and three `CHECK` constraints on `wallets` (`balance_paise >= 0`, `locked_paise >= 0`, `locked_paise <= balance_paise`). Pending fix of 3 `noUncheckedIndexedAccess` TS errors in uncommitted test specs and live PG 16 verification.
