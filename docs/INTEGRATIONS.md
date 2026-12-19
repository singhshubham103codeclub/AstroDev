# External Integrations & Provider Boundaries

> **Last Verified**: `2026-12-15`
> Every external dependency is abstracted behind interfaces in [`providers.interface.ts`](../apps/api/src/integrations/interfaces/providers.interface.ts) and wired in [`integrations.module.ts`](../apps/api/src/integrations/integrations.module.ts).
> **Classification Rule**: Console loggers, static imagery, local filesystem mocks, unverified manual token builders, and logging-only worker stubs are NEVER classified as **Production verified**.

---

## 1. Integration Status Overview

Allowed status values: `Production verified` | `Implemented but not live verified` | `Partially implemented` | `Development adapter only` | `Not implemented`.

| Integration Domain | Primary Provider Target | Implementation Files | Current Status | Live Verified? |
|---|---|---|---|---|
| **Payment Gateway** | Razorpay (Order API, Verify Lookup, Webhooks, Refunds + Checkout SDK) | `integrations/adapters/default-providers.adapter.ts` (`HmacPaymentGatewayAdapter`), `modules/wallet/wallet.service.ts`, `modules/admin/admin.module.ts`, `apps/web/src/lib/razorpay.ts` | **Implemented but not live verified** *(mocked HTTP & dev sandbox verified)* | No *(live keys absent)* |
| **SMS & OTP** | MSG91 | `default-providers.adapter.ts` (`ConsoleSmsOtpAdapter`), `modules/auth/auth.service.ts` | **Partially implemented** | No |
| **Email** | Resend (SMTP unimplemented) | `default-providers.adapter.ts` (`ConsoleEmailAdapter`), `modules/auth/auth.service.ts` | **Partially implemented** | No |
| **Audio / Video RTC** | LiveKit / Agora | `default-providers.adapter.ts` (`RtcMediaAdapter`), `modules/consultations/consultations.service.ts`, `apps/web/src/app/consultation/[id]/call/page.tsx` | **Partially implemented** | No |
| **Object Storage** | S3 / Cloudflare R2 / MinIO | `default-providers.adapter.ts` (`LocalDiskStorageAdapter`) | **Development adapter only** *(S3/R2: **Not implemented**)* | No |
| **Astrology Calculation Engine** | Local `astronomy-engine` + Lahiri Ayanamsa | `packages/utils/src/vedic-engine.ts`, `modules/astrology/astrology.service.ts` | **Implemented but not live verified** *(Engine)* / **Partially implemented** *(API endpoints)* | Unit tests only (`vedic-engine.test.ts`) |
| **Redis Caching, Session Revocation & Rate State** | Redis 7 (`ioredis`) | `database/redis.service.ts`, `modules/auth/session-security.service.ts`, `common/throttling/redis-throttler.storage.ts` | **Implemented for Auth/Throttling** *(CI verified via Redis 7; catalog invalidation & Socket.IO adapter remain pending)* | Verified via live Redis 7 in CI (`auth-security.pg.spec.ts`); local Redis daemon absent |
| **BullMQ Background Workers** | Redis-backed BullMQ | `jobs/jobs.module.ts` (`JobsService`), `apps/worker/src/main.ts` | **Development adapter only** | No |

---

## 2. Detailed Per-Integration Audit

### 2.1 Payment Gateway (`PAYMENT_GATEWAY_PROVIDER`)
- **Provider Name**: Configured via `PAYMENT_PROVIDER` (default `'razorpay'`); implemented by `HmacPaymentGatewayAdapter`.
- **Implementation Files**:
  - `apps/api/src/integrations/adapters/default-providers.adapter.ts`
  - `apps/api/src/modules/wallet/wallet.service.ts`
  - `apps/api/src/modules/admin/admin.module.ts` (`processRefund` — DB only)
  - `apps/web/src/app/wallet/page.tsx`
- **Environment Variables**: `PAYMENT_PROVIDER`, `PAYMENT_KEY_ID`, `PAYMENT_KEY_SECRET`, `PAYMENT_WEBHOOK_SECRET`, `ALLOW_DEV_SANDBOX_GATEWAY` (`validateEnv` blocks `'true'` when `NODE_ENV === 'production'`).
- **Status**: **Partially implemented**.
- **Development Fallback Behavior**: When credentials are empty and `NODE_ENV !== 'production' && ALLOW_DEV_SANDBOX_GATEWAY === 'true'`, `createOrder()` synthesizes `order_sandbox_<hex>` (`mode: 'development'`) and `verifyPaymentSignature()` validates HMAC-SHA256 using `'astrodev-sandbox-secret'`.
- **Error Handling**: Throws `503 ServiceUnavailableException` with `PAYMENT_PROVIDER_UNCONFIGURED`, `PAYMENT_GATEWAY_UNREACHABLE`, `PAYMENT_GATEWAY_ERROR`, or `PAYMENT_PROVIDER_UNSUPPORTED`; `WalletService` throws `401 PAYMENT_SIGNATURE_INVALID` / `401 WEBHOOK_SIGNATURE_INVALID`.
- **Verification Status**: Unit/HTTP/PostgreSQL suites (`api.spec.ts`, `booking-wallet.spec.ts`, `wallet-payments.spec.ts`, `wallet-payments.pg.spec.ts`) verify HMAC verification, mocked Razorpay `GET /v1/payments/:id` capture lookup, native webhook parsing (`payment.captured`, `payment.failed`, `refund.*`), `SOURCE_GATEWAY` refund flow, and concurrent PG idempotency; **never verified against live Razorpay sandbox/production keys**.
- **Remaining Work (Live Merchant Requirements)**:
  1. Execute an end-to-end test payment, webhook, and source refund against real Razorpay test/production credentials (`PAYMENT_KEY_ID`, `PAYMENT_KEY_SECRET`, `PAYMENT_WEBHOOK_SECRET`).
  2. Implement Stripe native verification/webhook parsing if Stripe is enabled beyond Razorpay.
  3. Add recurring payment mandate authorization (`UPI Autopay` / Razorpay Subscriptions) before turning on automated off-session `AutoRechargeConfig` execution (`executionAvailable` stays `false`).
  4. Wire BullMQ `apps/worker` `reconciliationQueue` consumer to query `PaymentGatewayProvider.verifyPaymentStatus` for lingering `PENDING`/`INITIATED` records.

---

### 2.2 SMS & OTP Provider (`SMS_OTP_PROVIDER`)
- **Provider Name**: Configured via `SMS_PROVIDER` (`'console'` in `env.ts` schema, `'msg91'` in `.env.example`, adapter default `'unconfigured'`); implemented by `ConsoleSmsOtpAdapter`.
- **Implementation Files**: `apps/api/src/integrations/adapters/default-providers.adapter.ts`, `apps/api/src/modules/auth/auth.service.ts`.
- **Environment Variables**: `SMS_PROVIDER`, `SMS_API_KEY`, `SMS_SENDER_ID` *(note: `SMS_SENDER_ID` is read via `process.env`, though omitted from `env.ts` `envSchema`; no DLT template env var exists yet)*.
- **Status**: **Partially implemented**.
- **Development Fallback Behavior**: In `NODE_ENV !== 'production'`, returns `{ accepted: true, mode: 'development' }` without sending SMS; logs `[DEV OTP DISPATCH]` when `NODE_ENV === 'development'`; `AuthService.requestOtp` returns `devOtpPreview` in response whenever `NODE_ENV !== 'production'`.
- **Error Handling**: Production with unconfigured credentials throws `503 SMS_PROVIDER_UNCONFIGURED`; non-`msg91` providers throw `503 SMS_PROVIDER_UNSUPPORTED`; HTTP failure throws `503 SMS_PROVIDER_DELIVERY_FAILED`.
- **Verification Status**: Unit test verifies `SMS_PROVIDER_UNCONFIGURED` in production and OTP attempt lockout (`api.spec.ts`, `booking-wallet.spec.ts`); **not verified with live MSG91 account**.
- **Remaining Work**: Add mandatory Indian DLT `template_id` field to MSG91 `/api/v5/otp` request body (`SMS_DLT_TEMPLATE_ID`), add per-identifier/IP OTP rate throttling, and verify live delivery.

---

### 2.3 Email Provider (`EMAIL_PROVIDER`)
- **Provider Name**: Configured via `EMAIL_PROVIDER` (`'console'` in `env.ts`, `'smtp'` in `.env.example`, adapter default `'unconfigured'`); implemented by `ConsoleEmailAdapter`.
- **Implementation Files**: `apps/api/src/integrations/adapters/default-providers.adapter.ts`, `apps/api/src/modules/auth/auth.service.ts`.
- **Environment Variables**: Reads `EMAIL_PROVIDER`, `EMAIL_API_KEY`, `EMAIL_FROM`. **Config Mismatch**: `.env.example` defines `EMAIL_PROVIDER=smtp` + `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` and omits `EMAIL_API_KEY`, whereas `ConsoleEmailAdapter` only implements `https://api.resend.com/emails` (`resend`) and **ignores all `SMTP_*` variables** (setting `EMAIL_PROVIDER=smtp` in prod throws `EMAIL_PROVIDER_UNSUPPORTED`!).
- **Status**: **Partially implemented**.
- **Development Fallback Behavior**: Returns `{ accepted: true, mode: 'development' }` in non-prod and logs `[DEV EMAIL]` when `NODE_ENV === 'development'`.
- **Error Handling**: Throws `503 EMAIL_PROVIDER_UNCONFIGURED`, `503 EMAIL_PROVIDER_DELIVERY_FAILED`, or `503 EMAIL_PROVIDER_UNSUPPORTED`.
- **Verification Status**: Unverified against live Resend or SMTP.
- **Remaining Work**: Either implement `nodemailer` SMTP transport reading `SMTP_*` or align `.env.example` to `EMAIL_PROVIDER=resend` + `EMAIL_API_KEY`, add transactional HTML templates (booking, refund, ticket reply), and wire email dispatch in `apps/worker`.

---

### 2.4 Real-Time Audio / Video RTC (`RTC_MEDIA_PROVIDER`)
- **Provider Name**: Configured via `RTC_PROVIDER` (`'webrtc'` in `env.ts`, `'livekit'` in `.env.example`, adapter default `'unconfigured'`); implemented by `RtcMediaAdapter`.
- **Implementation Files**: `default-providers.adapter.ts`, `modules/consultations/consultations.service.ts` (`issueMediaToken`), `apps/web/src/app/consultation/[id]/call/page.tsx`.
- **Environment Variables**: `RTC_PROVIDER`, `RTC_WS_URL`, `RTC_API_KEY`, `RTC_API_SECRET`.
- **Status**: **Partially implemented**.
- **Development Fallback Behavior**: When any RTC variable is unset in non-production, returns `{ provider, mode: 'unconfigured', roomId, wsUrl: null, token: null, isConfigured: false }`.
- **Error Handling**: In `NODE_ENV === 'production'`, unconfigured variables throw `503 RTC_PROVIDER_UNCONFIGURED`.
- **Verification Status**: `api.spec.ts` asserts production `503` rejection when unconfigured; token acceptance against LiveKit/Agora SFU has **never been verified live**.
- **Remaining Work**: Replace custom manual HS256 JWT builder with official `livekit-server-sdk` (or Agora SDK) token & room provisioning, and integrate `@livekit/components-react` / WebRTC media track exchange in `apps/web/src/app/consultation/[id]/call/page.tsx` (currently displays local `getUserMedia` self-view alongside static `/images/acharya-video-bg.png`).

---

### 2.5 Object Storage (`OBJECT_STORAGE_PROVIDER`)
- **Provider Name**: Configured via `STORAGE_PROVIDER` (default `'local'`); implemented by `LocalDiskStorageAdapter`.
- **Implementation Files**: `default-providers.adapter.ts` (`AstrologyService` does **not** inject or use `OBJECT_STORAGE_PROVIDER` today).
- **Environment Variables**: `STORAGE_PROVIDER`, `S3_BUCKET`, `S3_ACCESS_KEY`, `S3_SECRET_KEY` *(Note: `S3_ENDPOINT` in `.env.example` is never read)*.
- **Status**: **Development adapter only** *(S3 / R2 / MinIO object upload/download is **Not implemented**)*.
- **Development Fallback Behavior**: `putObject`/`getObject` read/write directly under `<cwd>/storage/` on local disk regardless of `STORAGE_PROVIDER`. `getMode()` only flags `'unconfigured'` in `production` when `'local'` or missing `S3_*` credentials.
- **Error Handling**: Returns `null` on missing disk file read; no NestJS HTTP error thrown by adapter itself.
- **Verification Status**: Verified in `api.spec.ts` that `NODE_ENV=production` + `STORAGE_PROVIDER=local` reports `getMode() === 'unconfigured'`; no S3 client calls exist.
- **Remaining Work**: Implement S3/R2 adapter using `@aws-sdk/client-s3` (`S3_ENDPOINT`, signed GET URLs or authenticated stream proxy), and wire `AstrologyService` + `DossierOrder` PDF pipeline to persist & retrieve via `pdfStorageKey`.

---

### 2.6 Vedic Astrology Calculation Engine
- **Provider Name**: Local deterministic ephemeris engine (`packages/utils/src/vedic-engine.ts` using `astronomy-engine` VSOP87/ELP2000 + Lahiri Ayanamsa). Note `.env.example` declares `ASTROLOGY_PROVIDER` / `ASTRO_API_KEY`, which are **unused** in source code.
- **Implementation Files**: `packages/utils/src/vedic-engine.ts`, `apps/api/src/modules/astrology/astrology.service.ts`, `apps/web/src/services/astrology.service.ts`.
- **Status**: **Implemented but not live verified** (core library math passes unit assertions) / **Partially implemented** (API integration layer).
- **Development / Fallback Behavior**: Frontend calculators compute identically in-browser via `@astrodev/utils` when API requests fail.
- **Error Handling**: Invalid inputs rejected by `ZodValidationPipe` (`400 VALIDATION_ERROR`); missing PDF report throws `404 KUNDLI_NOT_FOUND`.
- **Verification Status**: `packages/utils/src/vedic-engine.test.ts` (`6/6` passed) + `api.spec.ts` `POST /astrology/kundli` passed; **no external Panchang/astrology comparison audit performed yet**.
- **Remaining Work**: Forward selected city coordinates & timezone into `getPanchang` (currently computes Varanasi lat/lon for all cities), read/populate `PanchangEntry`, differentiate `getHoroscope` across periods/signs & align `transitContext` type, specialize `calculators/:slug` per slug, fix Tarot 6-card `CELTIC_CROSS` draw, and refine Ashtakoot tables.

---

### 2.7 Redis Caching, Revocation & Shared Rate State
- **Provider Name**: `RedisService` (`ioredis`) on `REDIS_URL` (default `redis://localhost:6379`).
- **Implementation Files**:
  - `apps/api/src/database/redis.service.ts` (`getString`, `setString`, `del`, `tryAcquireLock`, `releaseLock`, `evalScript`, `getJson`, `setJson`, `checkHealth`)
  - `apps/api/src/modules/auth/session-security.service.ts` (`auth:revoked:session:<id>`, 15-minute `auth:revoked:user:<id>` marker and `auth:customer:suspended` pub/sub for socket revalidation under PostgreSQL authority)
  - `apps/api/src/modules/auth/auth.service.ts` (`auth:pwfail:<digest>` cross-instance login failure lockout tracking)
  - `apps/api/src/common/throttling/redis-throttler.storage.ts` (atomic Lua fixed-window + blockDuration throttling for `@nestjs/throttler`)
- **Environment Variables**: `REDIS_URL`, `SKIP_REDIS_CONNECT`, `RATE_LIMIT_FAIL_CLOSED`.
- **Fallback Behavior**:
  - **Session Validation (`AuthSessionValidatorService`)**: **Fail-closed on authorization** — if Redis misses or is unavailable (`SKIP_REDIS_CONNECT=true` or outage), PostgreSQL `UserSession` + live `User` (`isActive`, `deletedAt`, `role.code`) verification runs authoritatively.
  - **Rate Limiting (`RedisThrottlerStorage`)**: Falls back cleanly to per-instance in-memory `ThrottlerStorageService` by default (with rate-limited warnings), or rejects requests with `503 RATE_LIMIT_BACKEND_UNAVAILABLE` when `RATE_LIMIT_FAIL_CLOSED=true`.
- **Verification Status**: Simulated cross-instance revocation & throttling covered offline (`auth-security.spec.ts`); real multi-instance PostgreSQL 16 + Redis 7 suite (`auth-security.pg.spec.ts`) wired to run via `test:db` in GitHub Actions CI (`redis:7-alpine` + `postgres:16-alpine`).
- **Remaining Work**: Add domain cache key invalidation (`services:list:*`, `platform:config`, `astrologer:primary`) in Phase 2C mutations and add `@socket.io/redis-adapter` for cross-instance WebSocket room fan-out when scaling WebSockets horizontally.

---

### 2.8 BullMQ Background Workers
- **Provider Name**: `bullmq` (`JobsService` producer + `apps/worker` consumer) backed by `REDIS_URL`.
- **Implementation Files**: `apps/api/src/jobs/jobs.module.ts` (`astrodev-notifications`, `astrodev-reconciliation`), `apps/worker/src/main.ts`.
- **Environment Variables**: `REDIS_URL`, `SKIP_REDIS_CONNECT`.
- **Status**: **Development adapter only** *(logging-only worker stub)*.
- **Development Fallback Behavior**: `JobsService` skips queue initialization when `SKIP_REDIS_CONNECT === 'true'`; when running, `apps/worker/src/main.ts` logs `console.log` messages and immediately returns `{ delivered: true }` / `{ reconciled: true }`.
- **Error Handling**: Enqueue catches errors with logger warnings (`attempts: 3` for notifications, `5` for reconciliation); worker logs `failed` event.
- **Verification Status**: `apps/worker` TypeScript build (`tsc`) passes; no BullMQ worker integration or job processing tests exist.
- **Remaining Work**: Inject PrismaService + Email/SMS/Payment/S3 adapters into `apps/worker` so jobs genuinely deliver notifications, verify payment capture states with Razorpay, generate paid Dossier PDFs, and sweep stalled consultation sessions.
