# AstroDev — REST & WebSocket API Reference

> **Last Verified**: `2026-12-15`
> **Base Path**: `/api/v1` (configured via NestJS `app.setGlobalPrefix('api')` + URI versioning `defaultVersion: '1'` in `apps/api/src/main.ts`)
> **Swagger UI**: `http://localhost:4000/api/docs` (Swagger routes are framework-generated docs and are excluded from the 56 REST endpoint count)
> **WebSocket Namespace**: `/consultations` (Socket.IO on port `4000`)
> **Related Documents**: [API_INVENTORY.md](./API_INVENTORY.md) · [API_CONTRACTS.md](./API_CONTRACTS.md) · [API_GAP_ANALYSIS.md](./API_GAP_ANALYSIS.md)

---

## 1. API Inventory Overview

From source inspection of `apps/api/src/modules/` and `apps/api/src/websocket/consultations.gateway.ts`:

| Surface | Implemented | Missing / Proposed | Notes |
|---|---:|---:|---|
| **REST Endpoints (`/api/v1`)** | **56** | **42** | Across 11 active NestJS modules; Support & Platform Config modules are not yet implemented |
| **WebSocket Gateway (`/consultations`)** | **4** client handlers | **2** events | Missing `session:tick` and `session:end` server/room events |

---

## 2. Global Conventions, Envelopes & Pagination

### 2.1 Authentication, Authorization & Rate Limiting
- **Global Guards** (`apps/api/src/app.module.ts`): `AppThrottlerGuard`, `CsrfOriginGuard`, `JwtAuthGuard`, and `RolesGuard` are bound as `APP_GUARD` in that exact execution order.
- **Rate Limiting**: Global `ThrottlerModule` allows `120` requests per `60_000 ms` TTL backed by **`RedisThrottlerStorage`** (`apps/api/src/common/throttling/redis-throttler.storage.ts`) using an atomic Redis Lua `EVAL` script. Sensitive auth routes apply stricter per-route `@Throttle` limits tracked simultaneously by trusted client IP (`TRUST_PROXY`-governed `req.ip`, never raw `X-Forwarded-For`), normalized identifier hash (email/phone), refresh-token digest, and user/session ID when present. When Redis is unavailable, requests fall back to bounded in-memory throttling by default, or return `503 RATE_LIMIT_BACKEND_UNAVAILABLE` if `RATE_LIMIT_FAIL_CLOSED=true`.
- **JWT & Session Lifecycle** (`AuthSessionValidatorService` + `JwtAuthGuard`): Reads `Authorization: Bearer <accessToken>` or `astrodev_access_token` HTTP-only cookie, verifies JWT signature and expiry (`JWT_ACCESS_TTL ?? '15m'`), requires a `sessionId` claim, checks fast cross-instance Redis revocation (`auth:revoked:session:<id>`), and authoritatively verifies persisted `UserSession` (`revokedAt`, `expiresAt`) and live `User` (`isActive`, `deletedAt`, live `role.code`) against PostgreSQL so role downgrades, suspensions, soft deletes, and logouts take effect immediately without failing open during Redis outages.
- **Browser, Cookie & CSRF Security**: `TRUST_PROXY` governs `req.ip`; CORS allows only explicit `CORS_ORIGINS` (wildcard `*` rejected in production `validateEnv`); auth cookies (`astrodev_access_token`, `astrodev_refresh_token`) use uniform `httpOnly: true`, `sameSite: 'lax'`, `path: '/'`, optional `COOKIE_DOMAIN`, and `secure: NODE_ENV === 'production'`. `CsrfOriginGuard` rejects disallowed `Origin`/`Referer` headers and `Sec-Fetch-Site: cross-site` requests, and requires explicit `application/json` or `X-Requested-With` / `X-CSRF-Token` headers on cookie-authenticated state-changing requests without `Bearer` auth.
- **Roles**: Protected routes decorated with `@Roles(...)` match against the live PostgreSQL role resolved onto `request.user.role` (`CUSTOMER`, `ASTROLOGER`, `ADMIN`). Mismatch returns `403` (`FORBIDDEN_ROLE`).

### 2.2 Global Response Envelope (`ResponseEnvelopeInterceptor`)
Unless returning raw binary streams (`@Res()` PDF download) or already containing `{ success, timestamp }`, all JSON responses are wrapped automatically:

```json
{
  "success": true,
  "data": {},
  "meta": {
    "page": 1,
    "limit": 20,
    "total": 42,
    "totalPages": 3
  },
  "timestamp": "2026-12-11T00:00:00.000Z"
}
```

- When a controller/service returns `{ items, meta }`, the interceptor unwraps `data: items` and elevates `meta` to top level.
- Paginated endpoints use `normalizePagination(page, limit)` (`packages/utils/src/format.ts`): `page` clamped to integer `>= 1` (default `1`), `limit` clamped to `1..100` (default `20`, or `12` on `GET /reviews`).

### 2.3 Global Error Envelope (`GlobalExceptionFilter`)

```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Human-readable message",
    "details": []
  },
  "timestamp": "2026-12-11T00:00:00.000Z"
}
```

- Zod validation failures throw `400 BadRequestException` with `code: "VALIDATION_ERROR"` and `details: ZodIssue[]`.
- Unhandled `500` errors mask raw exception details when `NODE_ENV === 'production'`.
- Common guard errors across protected endpoints: `401 AUTH_REQUIRED`, `401 INVALID_TOKEN`, `401 SESSION_EXPIRED`, `401 SESSION_REVOKED`, `401 ACCOUNT_DISABLED`, `403 FORBIDDEN_ROLE`, `403 CSRF_ORIGIN_FORBIDDEN`, `403 CSRF_HEADER_REQUIRED`, `429 TOO_MANY_REQUESTS`, `503 RATE_LIMIT_BACKEND_UNAVAILABLE`.

---

## 3. Implemented REST Endpoints (`/api/v1`)

### 3.1 Health (`apps/api/src/modules/health/health.module.ts`)

#### `GET /api/v1/health`
- **Description**: Probes PostgreSQL (`SELECT 1`) and Redis (`PING`) and returns service readiness metadata.
- **Auth / Role**: `@Public()` / None.
- **Request Params / Body**: None.
- **Response (`data`)**:
  ```json
  {
    "status": "ok | degraded",
    "service": "astrodev-api",
    "uptimeSeconds": 120,
    "dependencies": {
      "database": { "status": "up | down" },
      "redis": { "status": "up | down | disabled" }
    }
  }
  ```
- **Pagination / Validation / Error Codes**: None.
- **Limitations**: Always returns HTTP `200`, even when `status === "degraded"`. Load balancers expecting `503` on unhealthy state must inspect `data.status` or await a dedicated readiness check.

---

### 3.2 Authentication (`apps/api/src/modules/auth/auth.controller.ts`, `auth.service.ts`)

Auth cookie setter sets `astrodev_access_token` (`15m`, `httpOnly`, `sameSite: 'lax'`, `secure` in `production`) and `astrodev_refresh_token` (`30d`). `AuthUserSummary` shape returned across auth endpoints is:

```json
{
  "id": "uuid",
  "fullName": "string",
  "email": "string | null",
  "phone": "string | null",
  "role": "CUSTOMER | ASTROLOGER | ADMIN",
  "walletBalancePaise": 0,
  "isFirstChatFreeUsed": false,
  "preferredLanguage": "en | hi"
}
```

#### `POST /api/v1/auth/otp/request`
- **Description**: Generates a 6-digit OTP (`300s` TTL), hashes via HMAC-SHA256 (`OTP_HASH_SECRET`), enforces an active-OTP cooldown (`OTP_RESEND_COOLDOWN_SECONDS`, default `30s`), invalidates prior unconsumed OTPs for the identifier, and dispatches via SMS (`SmsOtpProvider`) or Email (`EmailProvider`).
- **Auth / Role / Throttle**: `@Public()` / None / `@Throttle(5 req / 60s, blockDuration 300s)` keyed by client IP + normalized identifier hash.
- **Validation**: `requestOtpSchema`: `{ identifier: string (min 5), channel?: "SMS" | "EMAIL" (default "SMS") }`.
- **Response (`data`)**: `{ sent: true, identifier, expiresInSeconds: 300, devOtpPreview? }` (`devOtpPreview` returned only when `NODE_ENV !== 'production'`).
- **Error Codes**: `400 VALIDATION_ERROR`, `429 OTP_COOLDOWN`, `429 TOO_MANY_REQUESTS`, `503 SMS_PROVIDER_UNCONFIGURED | SMS_PROVIDER_DELIVERY_FAILED | SMS_PROVIDER_UNSUPPORTED | EMAIL_PROVIDER_UNCONFIGURED | EMAIL_PROVIDER_DELIVERY_FAILED | EMAIL_PROVIDER_UNSUPPORTED`.
- **Limitations**: **External provider dependent**. `ConsoleSmsOtpAdapter` `msg91` integration lacks Indian DLT `template_id` and has not been verified live; `ConsoleEmailAdapter` implements Resend only (ignores `SMTP_*`).

#### `POST /api/v1/auth/otp/verify`
- **Description**: Verifies 6-digit OTP atomically in constant time (`attempts < maxAttempts = 5`), creates user + `Wallet` if new phone/email, creates root `UserSession` with lineage `familyId`, sets HTTP-only cookies, and returns JWT pair.
- **Auth / Role / Throttle**: `@Public()` / None / `@Throttle(10 req / 60s, blockDuration 300s)`.
- **Validation**: `verifyOtpSchema`: `{ identifier: string (min 5), code: /^\d{6}$/, fullName?: string (2..100) }`.
- **Response (`data`)**: `{ accessToken, refreshToken, user: AuthUserSummary }` + HTTP-only cookies.
- **Error Codes**: `400 VALIDATION_ERROR`, `401 OTP_EXPIRED`, `401 OTP_LOCKED`, `401 OTP_INVALID`, `401 ACCOUNT_DISABLED`, `429 TOO_MANY_REQUESTS`.
- **Limitations**: Auto-created users are always assigned `CUSTOMER`.

#### `POST /api/v1/auth/register`
- **Description**: Registers a password-based customer account with normalized email/phone, bcrypt hash, initial `Wallet`, and active root session.
- **Auth / Role / Throttle**: `@Public()` / None / `@Throttle(5 req / 300s, blockDuration 600s)`.
- **Validation**: `registerSchema`: `{ fullName (2..100), email, phone? (/^\+?[1-9]\d{9,14}$/), password (8..128) }`.
- **Response (`data`)**: `{ accessToken, refreshToken, user: AuthUserSummary }` + HTTP-only cookies.
- **Error Codes**: `400 VALIDATION_ERROR`, `409 USER_EXISTS`, `429 TOO_MANY_REQUESTS`.
- **Limitations**: No post-signup email verification confirmation step yet.

#### `POST /api/v1/auth/login`
- **Description**: Authenticates email or phone + password against non-deleted accounts (`bcrypt.compare` always runs including dummy hash mitigation before checking `isActive`), tracks consecutive password failures in Redis (`MAX_PASSWORD_FAILURES = 5`, 15m lockout), and issues a root `UserSession`.
- **Auth / Role / Throttle**: `@Public()` / None / `@Throttle(10 req / 60s, blockDuration 300s)`.
- **Validation**: `loginSchema`: `{ identifier (min 3), password (min 8) }`.
- **Response (`data`)**: `{ accessToken, refreshToken, user: AuthUserSummary }` + HTTP-only cookies.
- **Error Codes**: `400 VALIDATION_ERROR`, `401 INVALID_CREDENTIALS`, `401 ACCOUNT_DISABLED`, `429 TOO_MANY_LOGIN_ATTEMPTS`, `429 TOO_MANY_REQUESTS`.
- **Limitations**: Login brute-force protection verified against simulated/CI Redis; live external alert notifications on lockout not enabled yet.

#### `POST /api/v1/auth/refresh`
- **Description**: Atomically rotates a refresh token (`HMAC-SHA256` with `JWT_REFRESH_SECRET`), creates child `UserSession` preserving `familyId` + `parentSessionId`, sets `replacedBySessionId` & `rotatedAt`, marks old session revoked in PostgreSQL and Redis (`auth:revoked:session:<id>`), handles simultaneous in-flight races without creating duplicate sessions, tolerates at most 1 matching-IP/UA retry within `AUTH_REFRESH_REUSE_GRACE_MS` while child is untouched, and revokes the entire session family (`REUSE_DETECTED`) on any genuine reuse or stolen replay.
- **Auth / Role / Throttle**: `@Public()` (protected by `CsrfOriginGuard` on cookie/origin requests) / None / `@Throttle(30 req / 60s, blockDuration 60s)`.
- **Request Body / Cookies**: Optional body `{ refreshToken?: string }` or HTTP-only cookie `astrodev_refresh_token`.
- **Response (`data`)**: `{ accessToken, refreshToken, user: AuthUserSummary }` + updated cookies.
- **Error Codes**: `400 REFRESH_REQUIRED | VALIDATION_ERROR`, `401 SESSION_EXPIRED`, `401 REFRESH_ALREADY_ROTATED`, `401 SESSION_REVOKED`, `401 ACCOUNT_DISABLED`, `403 CSRF_ORIGIN_FORBIDDEN | CSRF_HEADER_REQUIRED`, `429 TOO_MANY_REQUESTS`.
- **Client Integration**: `apps/web` (`apiRequest`) and `apps/admin` (`adminRequest`) share `createAuthFetchClient` (`@astrodev/utils`) for single-flight `401 -> /auth/refresh` retries (max 1 retry; auth endpoints excluded; non-idempotent POST/PATCH without `idempotencyKey` never replayed blindly; refresh tokens never stored in `localStorage`/`sessionStorage`).

#### `POST /api/v1/auth/logout`
- **Description**: Clears `astrodev_access_token` and `astrodev_refresh_token` cookies using matching path/SameSite/Secure/Domain attributes, extracts `sessionId` from either refresh token (body or cookie) OR access JWT (signature-verified with `ignoreExpiration: true` so expired access tokens still log out cleanly), revokes matching `UserSession` (`revokedReason = 'LOGOUT'`) in PostgreSQL and Redis, and returns `{ loggedOut: true }` idempotently without leaking token validity.
- **Auth / Role / Throttle**: `@Public()` (protected against cross-site logout CSRF via `CsrfOriginGuard`) / `@Throttle(30 req / 60s)`.
- **Request Body / Cookies / Headers**: Optional `{ refreshToken?: string }`, cookie `astrodev_refresh_token` / `astrodev_access_token`, and/or `Authorization: Bearer <token>`.
- **Response (`data`)**: `{ loggedOut: true }`.
- **Error Codes**: `400 VALIDATION_ERROR`, `403 CSRF_ORIGIN_FORBIDDEN | CSRF_HEADER_REQUIRED`, `429 TOO_MANY_REQUESTS`.
- **Limitations**: None for HTTP/DB/Redis session revocation; active WebSocket rooms validate live sessions on connection & room actions (`ensureLiveSocketUser`), though cross-pod Socket.IO adapter broadcast still awaits `@socket.io/redis-adapter`.

#### `GET /api/v1/auth/me`
- **Description**: Returns current user's fresh `AuthUserSummary` (wallet balance, trial flag, live DB role, language).
- **Auth / Role**: Authenticated (`JwtAuthGuard` + `AuthSessionValidatorService`) / Any authenticated role with active non-revoked session.
- **Response (`data`)**: `AuthUserSummary`.
- **Error Codes**: `401 AUTH_REQUIRED`, `401 INVALID_TOKEN`, `401 SESSION_EXPIRED`, `401 SESSION_REVOKED`, `401 ACCOUNT_DISABLED`.
- **Limitations**: Guest initial hydration in `apps/web` `Providers.tsx` and `apps/admin` `AdminProviders.tsx` probes `/auth/me` once on mount so cross-tab HTTP-only cookie sessions still restore automatically.

---

### 3.3 Users & Birth Profiles (`apps/api/src/modules/users/users.module.ts`)

All routes under `@Controller('users/me')` require authentication and scope data to `user.sub`.

#### `PATCH /api/v1/users/me`
- **Description**: Updates current user's display name and/or preferred language (`en` | `hi`).
- **Auth / Role**: Authenticated / Any role.
- **Validation**: `updateProfileSchema`: `{ fullName?: string (2..100), preferredLanguage?: "en" | "hi" }`.
- **Response (`data`)**: `{ id, fullName, email, phone, preferredLanguage }`.
- **Error Codes**: `400 VALIDATION_ERROR`, `401 AUTH_REQUIRED`.
- **Limitations**: Calls `prisma.user.update` without checking `deletedAt: null` (throws unhandled Prisma `P2025` -> `500` if missing); cannot update email/phone.

#### `GET /api/v1/users/me/birth-profiles`
- **Description**: Lists active (`deletedAt: null`) birth profiles created by the authenticated user.
- **Auth / Role**: Authenticated / Any role.
- **Response (`data`)**: Array of `BirthProfile` ordered by `createdAt desc`.
- **Pagination**: None.
- **Limitations**: Unbounded array without `take`/pagination; no cap on total birth profiles per account.

#### `POST /api/v1/users/me/birth-profiles`
- **Description**: Creates a saved birth profile for the authenticated user.
- **Auth / Role**: Authenticated / Any role.
- **Validation**: `birthDetailsSchema`: `{ label?, fullName, gender?, birthDate (YYYY-MM-DD), birthTime (HH:MM[:SS]), birthPlace, latitude?, longitude?, timezoneOffsetMinutes? }`.
- **Response (`data`)**: Created `BirthProfile`.
- **Error Codes**: `400 VALIDATION_ERROR`.
- **Limitations**: No per-user quota limit.

#### `DELETE /api/v1/users/me/birth-profiles/:id`
- **Description**: Soft-deletes a saved birth profile owned by the user (`deletedAt = now()`).
- **Auth / Role**: Authenticated / Any role.
- **Request Params**: `id` (CUID).
- **Response (`data`)**: `{ deleted: true, id }`.
- **Limitations**: Uses `updateMany` and returns `{ deleted: true, id }` silently even if `count === 0` (non-existent or owned by another user) instead of returning `404`.

#### `GET /api/v1/users/me/notifications`
- **Description**: Lists recent in-app notifications for the authenticated user.
- **Auth / Role**: Authenticated / Any role.
- **Response (`data`)**: Array of up to `30` `Notification` rows ordered by `createdAt desc`.
- **Pagination**: None (hardcoded `take: 30`).
- **Limitations**: No pagination or unread counter; model stores `readAt: Date | null`, while `apps/web/src/app/astrologer-panel/page.tsx` expects boolean `isRead`.

#### `PATCH /api/v1/users/me/notifications/:id/read`
- **Description**: Marks one notification owned by the user as read (`readAt = now()`).
- **Auth / Role**: Authenticated / Any role.
- **Request Params**: `id`.
- **Response (`data`)**: `{ read: true, id }`.
- **Limitations**: Returns `{ read: true }` silently on `count === 0`; missing bulk endpoint (`PATCH /users/me/notifications/read-all`).

#### `GET /api/v1/users/me/kundli-reports`
- **Description**: Lists up to `20` saved `KundliReport` records owned by the user.
- **Auth / Role**: Authenticated / Any role.
- **Response (`data`)**: Array of `KundliReport` (max `20`, newest first).
- **Pagination**: None (hardcoded `take: 20`).
- **Limitations**: Embeds full `calculationJson` and `birthSnapshot` JSON blobs per item instead of summary metadata; no pagination.

---

### 3.4 Services & Astrologers (`apps/api/src/modules/services/services.module.ts`)

#### `GET /api/v1/services`
- **Description**: Lists active, non-deleted platform services sorted by ascending price (`pricePaise`). Results are Redis-cached under `services:list:<category|all>` (`120s` TTL).
- **Auth / Role**: `@Public()` / None.
- **Request Query**: `category?` — `CONSULTATION | DOSSIER | POOJA | TAROT` (validated case-insensitively against `ServiceCategory`; `FREE_TOOL` is a UI-only tab).
- **Response (`data`)**: Array of `Service`.
- **Error Codes**: `400 INVALID_CATEGORY`.
- **Limitations**: Admin `POST /admin/services` and `PATCH /admin/services/:id/toggle` do not invalidate `services:list:*`, causing stale catalog reads for up to 120s; `apps/admin/src/app/services/page.tsx` queries this public endpoint, hiding deactivated services.

#### `GET /api/v1/astrologers/primary`
- **Description**: Fetches the primary verified astrologer (`slug: 'acharya-dev-sharma'`) with active weekly `availability` rules.
- **Auth / Role**: `@Public()` / None.
- **Response (`data`)**: `Astrologer & { availability: AstrologerAvailability[] }`.
- **Error Codes**: `404 ASTROLOGER_NOT_FOUND`.
- **Limitations**: Not cached in Redis. While Phase 2A.1 locally added `verifiedStatus` to `schema.prisma`, non-primary astrologer discovery endpoints (`GET /astrologers`, `GET /astrologers/:id`) do not exist.

#### `GET /api/v1/astrologers/:id/slots`
- **Description**: Generates 30-minute IST consultation slots for `:id` (`id` or `slug`) on `date` (`YYYY-MM-DD`, defaults to today UTC) and marks slots unavailable if past or reserved in `BookingSlot`.
- **Auth / Role**: `@Public()` / None.
- **Request Params / Query**: `id` (astrologer CUID or slug); `date?` (`YYYY-MM-DD`).
- **Response (`data`)**: `{ astrologerId, date, slots: Array<{ slotStartIso, labelIst, available }> }`.
- **Error Codes**: `404 ASTROLOGER_NOT_FOUND`.
- **Limitations**: **Known bugs**: (1) If the weekday rule has `isActive: false`, `rules` is empty and falls back to `09:00–21:00` open slots; (2) Only reads exact `slotStartUtc` strings (`reservedSet.has(iso)`), missing overlapping multi-slot durations; (3) `slotMinutes <= 0` causes an infinite loop; (4) Only reads `rules[0]`, ignoring multi-shift availability; (5) Invalid `date` strings silently default to today instead of `400`.

---

### 3.5 Bookings (`apps/api/src/modules/bookings/bookings.module.ts`, `bookings.service.ts`)

#### `POST /api/v1/bookings`
- **Description**: Creates a scheduled or instant consultation booking, generates `BST-...` `bookingCode`, reserves `BookingSlot`, creates `ConsultationSession`, places a 5-minute wallet hold (`BOOKING_HOLD` unless free trial is granted), writes `BookingStatusHistory`, creates `Notification`, and enqueues BullMQ confirmation notification.
- **Auth / Role**: Authenticated / Any role.
- **Validation**: `createBookingSchema`: `{ serviceId, astrologerId?, format (CHAT|AUDIO|VIDEO), topic, slotStartIso?, isInstant?, birthProfileId?, birthDetails?, notes?, idempotencyKey? }`.
- **Response (`data`)**: `Booking` with `service`, `astrologer`, `session`.
- **Error Codes**: `400 VALIDATION_ERROR`, `400 SLOT_REQUIRED`, `400 SLOT_IN_PAST`, `400 INSUFFICIENT_WALLET_BALANCE`, `404 SERVICE_NOT_FOUND`, `404 ASTROLOGER_NOT_FOUND`, `409 SLOT_ALREADY_BOOKED`, `409 IDEMPOTENCY_KEY_CONFLICT`.
- **Limitations**: (1) **IDOR**: Does not verify `birthProfileId` belongs to `user.sub`; (2) Does not validate `slotStartIso` against `AstrologerAvailability` shifts or paused days; (3) Does not check `astrologer.isOnline` for `isInstant: true`; (4) Does not persist `Booking.holdPaise` yet in service logic (Phase 2A.1 schema column added locally only); (5) `bookingCode` uses `Date.now()` tail risk.

#### `GET /api/v1/bookings`
- **Description**: Lists paginated bookings belonging to the authenticated user (`deletedAt: null`), newest first.
- **Auth / Role**: Authenticated / Any role.
- **Request Query**: `page?`, `limit?` (via `normalizePagination`, default `20`, max `100`).
- **Response (`data` + `meta`)**: Array of `Booking & { service, astrologer, session }` + pagination `meta`.
- **Limitations**: Lacks `status` and `search` query filters; `dashboard/page.tsx` filters only the loaded page client-side.

#### `GET /api/v1/bookings/:id`
- **Description**: Fetches detailed view of one user-owned booking including `birthProfile` and `statusHistory`.
- **Auth / Role**: Authenticated / Owner (`userId: user.sub`).
- **Request Params**: `id`.
- **Response (`data`)**: `Booking & { service, astrologer, session, birthProfile, statusHistory }`.
- **Error Codes**: `404 BOOKING_NOT_FOUND`.
- **Limitations**: **Implemented but not connected to frontend** (`apps/web` never calls this endpoint).

#### `PATCH /api/v1/bookings/:id/reschedule`
- **Description**: Releases previous `BookingSlot`, atomically claims new slot, transitions `Booking.status` to `RESCHEDULED`, and appends `BookingStatusHistory`.
- **Auth / Role**: Authenticated / Owner (`userId: user.sub`).
- **Request Params**: `id`.
- **Validation**: `rescheduleBookingSchema`: `{ newSlotStartIso (ISO datetime), reason? }`.
- **Response (`data`)**: Updated `Booking`.
- **Error Codes**: `400 VALIDATION_ERROR`, `400 SLOT_IN_PAST`, `400 BOOKING_IMMUTABLE`, `404 BOOKING_NOT_FOUND`, `409 SLOT_ALREADY_BOOKED`.
- **Limitations**: Only `CONFIRMED` and `RESCHEDULED` bookings are allowed; does not check `AstrologerAvailability` shifts/paused days or send notifications.

#### `PATCH /api/v1/bookings/:id/cancel`
- **Description**: Atomically cancels a booking (`PENDING_PAYMENT`, `CONFIRMED`, or `RESCHEDULED`), releases `BookingSlot`, refunds locked 5-minute hold (`BOOKING_RELEASE` / wallet `lockedPaise` decrement), marks `ConsultationSession` `CANCELLED`, and appends `BookingStatusHistory`.
- **Auth / Role**: Authenticated / Owner (`userId: user.sub`).
- **Request Params**: `id`.
- **Validation**: `cancelBookingSchema`: `{ reason (min 3, max 300) }`.
- **Response (`data`)**: Updated `Booking`.
- **Error Codes**: `400 VALIDATION_ERROR`, `400 BOOKING_CANNOT_CANCEL`, `404 BOOKING_NOT_FOUND`.
- **Limitations**: Recomputes hold as `session.ratePaisePerMin * 5` instead of persisted `Booking.holdPaise`; no cancellation cutoff window before start time; no notification queued.

---

### 3.6 Wallet & Payments (`apps/api/src/modules/wallet/wallet.module.ts`, `wallet.service.ts`)

#### `GET /api/v1/wallet`
- **Description**: Upserts wallet if absent and returns balance summary (`balancePaise`, `lockedPaise`, computed `availablePaise`) plus `15` most recent `WalletTransaction` entries.
- **Auth / Role**: Authenticated / Any role.
- **Response (`data`)**: `Wallet & { availablePaise, recentTransactions }`.
- **Error Codes**: `401 AUTH_REQUIRED`.
- **Limitations**: None for core summary; returns flat snapshot without lifetime aggregate totals.

#### `GET /api/v1/wallet/transactions`
- **Description**: Lists paginated immutable `WalletTransaction` ledger entries for the authenticated user.
- **Auth / Role**: Authenticated / Any role.
- **Request Query**: `page?`, `limit?` (default `20`, max `100`).
- **Response (`data` + `meta`)**: Array of `WalletTransaction` + pagination `meta`.
- **Limitations**: Missing server-side `type` / direction (`CREDIT | DEBIT | REFUND`) and date-range filters (`wallet/page.tsx` filters client-side on the active page).

#### `POST /api/v1/payments/recharge/initiate`
- **Description**: Creates an idempotent `Payment` (`INITIATED`) row and initiates a payment gateway order (`PaymentGatewayProvider.createOrder`).
- **Auth / Role**: Authenticated / Any role.
- **Validation**: `initiateRechargeSchema`: `{ amountInr (int 50..100000), promoCode? (max 32), paymentMethod ("UPI"|"CARD"|"NETBANKING"|"WALLET"), idempotencyKey (8..120) }`.
- **Response (`data`)**: `Payment` (including `gatewayOrderId` and provider `metadata`).
- **Error Codes**: `400 VALIDATION_ERROR`, `409 IDEMPOTENCY_KEY_CONFLICT`, `503 PAYMENT_PROVIDER_UNCONFIGURED | PAYMENT_GATEWAY_UNREACHABLE | PAYMENT_GATEWAY_ERROR | PAYMENT_PROVIDER_UNSUPPORTED`.
- **Limitations**: **External provider dependent**. Only `razorpay` order API or dev sandbox (`ALLOW_DEV_SANDBOX_GATEWAY=true`) exists; promo calculation hardcodes only `VEDIC150` (`>=₹499` -> `+₹150`) and `WELCOME100` (`>=₹200` -> `100%` up to `₹200`), ignoring seeded `PromoCode` table and UI quick-pack bonuses; `apps/web` expects sandbox `devSignatureHint` / `sampleGatewayPaymentId` metadata fields not returned when non-sandbox or Razorpay Checkout is missing.

#### `POST /api/v1/payments/recharge/verify`
- **Description**: Verifies client callback HMAC signature (`gatewayOrderId|gatewayPaymentId`), atomically transitions `Payment` (`INITIATED`/`AUTHORIZED` -> `CAPTURED`), credits wallet principal + bonus via idempotent `WalletTransaction` rows, and enqueues BullMQ reconciliation job.
- **Auth / Role**: Authenticated / Any role.
- **Validation**: `verifyPaymentSchema`: `{ paymentId, gatewayOrderId, gatewayPaymentId, gatewaySignature }`.
- **Response (`data`)**: `{ payment, wallet, idempotentReplay }`.
- **Error Codes**: `400 VALIDATION_ERROR`, `400 PAYMENT_NOT_CAPTURABLE`, `401 PAYMENT_SIGNATURE_INVALID`, `404 PAYMENT_NOT_FOUND`.
- **Limitations**: **External provider dependent**. Verifies local HMAC signature only — does not perform server-to-server Razorpay Payment capture/status API check (`GET /v1/payments/:id`), and BullMQ reconciliation consumer currently only logs to console.

#### `POST /api/v1/payments/webhooks/:provider`
- **Description**: Verifies raw-body webhook HMAC signature (`x-webhook-signature` or `x-razorpay-signature`), stores idempotent `PaymentWebhookEvent` keyed by `eventId`, and captures eligible payments atomically.
- **Auth / Role**: `@Public()` (HMAC verified) / None.
- **Request Params / Headers / Body**: Param `provider`; header `x-webhook-signature` or `x-razorpay-signature`; raw JSON body parsed via Nest `rawBody: true`.
- **Response (`data`)**: `{ processed: true, idempotentReplay }`.
- **Error Codes**: `400 RAW_BODY_REQUIRED`, `400 WEBHOOK_EVENT_ID_REQUIRED`, `400 PAYMENT_NOT_CAPTURABLE`, `401 WEBHOOK_SIGNATURE_INVALID`.
- **Limitations**: Expects custom top-level payload `{ eventId, eventType, gatewayOrderId, gatewayPaymentId }` rather than real Razorpay (`x-razorpay-event-id`, `payload.payment.entity`) or Stripe shapes; ignores `payment.failed` and refund webhook events.

> **Important Note on Refunds**: Refunds are **not** exposed under `/api/v1/payments/refunds`. Refunds are implemented strictly as `POST /api/v1/admin/refunds` (Admin RBAC).

---

### 3.7 Consultations (`apps/api/src/modules/consultations/consultations.module.ts`, `consultations.service.ts`)

#### `POST /api/v1/consultations/:bookingId/start`
- **Description**: Starts or idempotently returns an active `ConsultationSession` for `bookingId`, transitioning booking to `IN_PROGRESS` and logging `BookingStatusHistory`.
- **Auth / Role**: Authenticated / Booking customer, assigned astrologer, or `ADMIN`.
- **Request Params**: `bookingId`.
- **Response (`data`)**: `ConsultationSession` with `messages`, `booking`, `astrologer` (or `session` directly if already `ACTIVE`).
- **Error Codes**: `400 INVALID_BOOKING_STATUS`, `400 SESSION_CLOSED`, `403 FORBIDDEN`, `404 BOOKING_NOT_FOUND`, `404 SESSION_NOT_FOUND`.
- **Limitations**: No scheduled join-window check (sessions can be started days early); no wallet balance re-check at start; does not emit a WebSocket state change event.

#### `GET /api/v1/consultations/:id`
- **Description**: Fetches session details (lookup accepts either `session.id` OR `booking.id`) with booking, service, birth profile, customer summary, astrologer, and ordered chat messages.
- **Auth / Role**: Authenticated / Booking customer, assigned astrologer, or `ADMIN`.
- **Request Params**: `id` (`sessionId` or `bookingId`).
- **Response (`data`)**: `ConsultationSession & { booking, astrologer, messages }`.
- **Error Codes**: `403 FORBIDDEN`, `404 SESSION_NOT_FOUND`.
- **Limitations**: Does not include computed max-affordable duration or server elapsed-time summary.

#### `POST /api/v1/consultations/:id/messages`
- **Description**: REST fallback to persist a consultation message in `ConsultationMessage`.
- **Auth / Role**: Authenticated / Participant or `ADMIN`.
- **Request Params**: `id` (**must be `session.id`**).
- **Validation**: `postMessageSchema`: `{ content (1..2000), messageType ("TEXT"|"SYSTEM"|"REMEDY", default "TEXT") }`.
- **Response (`data`)**: Created `ConsultationMessage`.
- **Error Codes**: `400 VALIDATION_ERROR`, `400 SESSION_CLOSED`, `403 FORBIDDEN`, `404 SESSION_NOT_FOUND`.
- **Limitations**: Only looks up `where: { id: sessionId }` (returns `404` if `bookingId` passed, unlike `GET` and `POST /end`); does **not** broadcast over `ConsultationsGateway`; permits messages while `SCHEDULED`/`WAITING`; allows `CUSTOMER` role to submit `REMEDY` or `SYSTEM` `messageType`.

#### `POST /api/v1/consultations/:id/end`
- **Description**: Atomically settles and closes a consultation session (`COMPLETED`), calculates elapsed `billedSeconds`, debits wallet via `settleConsultationInTx` (releasing hold and charging `ceil(elapsed/60) * ratePaisePerMin`, or `₹0` for free trial), updates booking to `COMPLETED`, and logs status history.
- **Auth / Role**: Authenticated / Participant or `ADMIN`.
- **Request Params**: `id` (`sessionId` or `bookingId`).
- **Request Body**: `{ summaryNote?: string }` (**unvalidated** — no Zod pipe).
- **Response (`data`)**: Updated `ConsultationSession`.
- **Error Codes**: `400 SESSION_CANCELLED`, `403 FORBIDDEN`, `404 SESSION_NOT_FOUND`.
- **Limitations**: (1) `settleConsultationInTx` caps charge at wallet `availablePaise` (silently waives customer overruns); (2) Does not subtract paused/disconnected durations; (3) Free trial gives unlimited `₹0` session instead of capping at 5 minutes (`300s`); (4) No Zod validation on `summaryNote`; (5) Never increments `Astrologer.totalConsultations`; (6) No WebSocket `session:end` broadcast.

#### `POST /api/v1/consultations/:id/media-token`
- **Description**: Issues room/token credentials via `RtcMediaProvider` for audio/video call UI.
- **Auth / Role**: Authenticated / Participant or `ADMIN`.
- **Request Params**: `id` (`sessionId` or `bookingId`).
- **Response (`data`)**: `{ provider, mode, roomId, wsUrl, token, isConfigured }`.
- **Error Codes**: `403 FORBIDDEN`, `404 SESSION_NOT_FOUND`, `503 RTC_PROVIDER_UNCONFIGURED` (in `production` without `RTC_WS_URL`/`RTC_API_KEY`/`RTC_API_SECRET`).
- **Limitations**: **External provider dependent**. Generates a manual HS256 JWT without LiveKit/Agora server SDK; in non-production without RTC env vars returns `{ isConfigured: false, token: null }`; `apps/web/src/app/consultation/[id]/call/page.tsx` renders static imagery with no WebRTC/LiveKit media SDK.

---

### 3.8 Astrology & Spiritual Services (`apps/api/src/modules/astrology/astrology.module.ts`, `astrology.service.ts`)

#### `POST /api/v1/astrology/kundli`
- **Description**: Calculates Lahiri Nirayana Janam Kundli via `calculateJanamKundli` (`@astrodev/utils`) and saves a `KundliReport` row (`userId: null`).
- **Auth / Role**: `@Public()` / None.
- **Validation**: `birthDetailsSchema`.
- **Response (`data`)**: `{ reportId, subject, calculation: KundliCalculationResult }`.
- **Error Codes**: `400 VALIDATION_ERROR`.
- **Limitations**: Every anonymous request writes a permanent `KundliReport` row (`userId: null`) to PostgreSQL, creating unbounded DB growth / DoS surface.

#### `POST /api/v1/astrology/kundli/saved`
- **Description**: Calculates Janam Kundli and persists `KundliReport` owned by the authenticated user (`userId: user.sub`).
- **Auth / Role**: Authenticated / Any role.
- **Validation**: `birthDetailsSchema`.
- **Response (`data`)**: `{ reportId, subject, calculation: KundliCalculationResult }`.
- **Error Codes**: `400 VALIDATION_ERROR`.
- **Limitations**: Does not link `birthProfileId` foreign key even when initiated from a saved profile; separate `GET /astrology/kundli/:id` endpoint does not exist.

#### `GET /api/v1/astrology/kundli/:id/pdf`
- **Description**: Generates and streams a binary `application/pdf` Kundli dossier via PDFKit (bypasses `ResponseEnvelopeInterceptor`).
- **Auth / Role**: `@Public()` / None.
- **Request Params**: `id` (`KundliReport.id`).
- **Response**: Binary PDF (`Content-Type: application/pdf`, `Content-Disposition: attachment; filename="astrodev-kundli-<id>.pdf"`).
- **Error Codes**: `404 KUNDLI_NOT_FOUND`.
- **Limitations**: Regenerates PDF synchronously on every request (ignores `ObjectStorageProvider` and `pdfStorageKey`); `@Public()` exposes user-owned `KundliReport` PDFs without ownership verification if report `id` is known (IDOR).

#### `POST /api/v1/astrology/kundli-matching`
- **Description**: Computes 36-Guna Ashtakoot Gun Milan between two birth charts statelessly.
- **Auth / Role**: `@Public()` / None.
- **Validation**: `kundliMatchingSchema`: `{ boy: birthDetailsSchema, girl: birthDetailsSchema }`.
- **Response (`data`)**: `KundliMatchingResult`.
- **Error Codes**: `400 VALIDATION_ERROR`.
- **Limitations**: Stateless only (no saved match history); uses simplified Graha Maitri / Yoni matrices.

#### `GET /api/v1/astrology/panchang`
- **Description**: Computes Vedic Daily Panchang (Tithi, Nakshatra, Yoga, Karana, Rahu Kaal, Abhijit Muhurat) and caches in Redis (`panchang:<date>:<loc>`, `3600s` TTL).
- **Auth / Role**: `@Public()` / None.
- **Request Query**: `date?` (`YYYY-MM-DD`, defaults to today UTC), `location?` (string label, defaults to `'Varanasi, India'`).
- **Response (`data`)**: `PanchangResult`.
- **Limitations**: **Bug**: `calculateDailyPanchang` only forwards city name string and computes coordinates using hardcoded Varanasi latitude/longitude (`25.3176, 82.9739`) even if Mumbai/Delhi/London/New York is requested; ignores seeded `PanchangEntry` table; misses Night Choghadiya and festival flags.

#### `GET /api/v1/astrology/horoscope`
- **Description**: Returns cached DB `Horoscope` if seeded for today's date + sign + period, else generates a fallback daily Nakshatra-anchored forecast.
- **Auth / Role**: `@Public()` / None.
- **Request Query**: `sign?` (default `'Libra'`), `period?` (default `'DAILY'`).
- **Response (`data`)**: `{ sign, periodType, validDate, prediction, loveScore, careerScore, healthScore, luckyColor, luckyNumber, transitContext }`.
- **Limitations**: Fallback ignores `period` (`WEEKLY`/`MONTHLY`/`YEARLY`), returns identical static scores (`84/88/86`) for all 12 signs, and returns `transitContext` as an object (`{ name, lord, pada }`) while `apps/web` expects a display string (fallback can differ from `Horoscope.transitContext` DB rows).

#### `POST /api/v1/astrology/love-compatibility`
- **Description**: Computes deterministic Chaldean/Pythagorean name & birth-date compatibility score.
- **Auth / Role**: `@Public()` / None.
- **Validation**: `loveCalculatorSchema`: `{ personOneName, personOneBirthDate (YYYY-MM-DD), personTwoName, personTwoBirthDate (YYYY-MM-DD) }`.
- **Response (`data`)**: `{ overallScore, emotionalHarmony, communicationScore, longTermStability, lifePathOne, lifePathTwo, methodologyNote }`.
- **Error Codes**: `400 VALIDATION_ERROR`.
- **Limitations**: None blocking (stateless utility calculation).

#### `POST /api/v1/astrology/calculators/:slug`
- **Description**: Evaluates birth chart properties (Rashi, Lagna, Nakshatra, Manglik, Kaal Sarp, Sade Sati, Mulank, Bhagyank, Rudraksha) for calculator pages.
- **Auth / Role**: `@Public()` / None.
- **Request Params**: `slug` (arbitrary string).
- **Validation**: `birthDetailsSchema`.
- **Response (`data`)**: `{ calculator: slug, subjectName, rashi, lagna, nakshatra, manglik, kaalSarp, sadeSati, mulank, bhagyank, recommendedRudraksha, methodologyNote }`.
- **Error Codes**: `400 VALIDATION_ERROR`.
- **Limitations**: Completely ignores `:slug` when computing output (returns the exact same generic structure for all 9 UI calculators; lacks dedicated Gemstone/Ratna logic).

#### `POST /api/v1/astrology/tarot`
- **Description**: Creates and persists a completed `TarotOrder` card draw for an authenticated user.
- **Auth / Role**: Authenticated / Any role.
- **Validation**: `tarotOrderSchema`: `{ spreadType ("THREE_CARD"|"CELTIC_CROSS"|"LOVE_INSIGHT"|"CAREER_CLARITY"), question (5..500) }`.
- **Response (`data`)**: `TarotOrder` (`amountPaise: 0`, `status: 'COMPLETED'`).
- **Error Codes**: `400 VALIDATION_ERROR`.
- **Limitations**: Deterministic non-random string-length sort over 8 hardcoded cards; `CELTIC_CROSS` returns 5 cards while UI expects 6; hardcodes `amountPaise: 0`; missing `GET /astrology/tarot` history endpoint.

#### `POST /api/v1/astrology/pooja`
- **Description**: Creates a `PoojaOrder` (`CONFIRMED`) and atomically debits user's wallet (`POOJA_DEBIT`) for a seeded `POOJA` catalog service.
- **Auth / Role**: Authenticated / Any role.
- **Validation**: `poojaOrderSchema`: `{ serviceId (id or slug), sankalpName (2..120), gotra? (max 80), preferredDate (YYYY-MM-DD), specialIntention? (max 600) }`.
- **Response (`data`)**: `PoojaOrder & { service }`.
- **Error Codes**: `400 VALIDATION_ERROR`, `400 INSUFFICIENT_WALLET_BALANCE`, `404 POOJA_NOT_FOUND`.
- **Limitations**: **No request `idempotencyKey` validation/persistence** in controller/service/schema (double-submit creates duplicate orders and double-debits — Phase 2A.1 schema added nullable `PoojaOrder.idempotencyKey` locally but service code does not use it yet); missing `GET /astrology/pooja` history route. Also note local uncommitted `seed.ts` now seeds all 6 pooja slugs, though `navagraha-shanti-pooja` is seeded at `310000` paise vs `710000` in web fallback data.

---

### 3.9 Reviews (`apps/api/src/modules/reviews/reviews.module.ts`)

#### `GET /api/v1/reviews`
- **Description**: Lists paginated published customer reviews (`isPublished: true`) ordered by `createdAt desc`, including reviewer `fullName`.
- **Auth / Role**: `@Public()` / None.
- **Request Query**: `page?`, `limit?` (default `12`, max `100` via `normalizePagination`).
- **Response (`data` + `meta`)**: Array of `Review & { user: { fullName } }` + pagination `meta`.
- **Limitations**: Lacks `rating`, `topic`, `format`, and `sort` query filters as well as aggregate rating histogram counts (`reviews/page.tsx` hardcodes `4.9★` and bars).

#### `POST /api/v1/reviews`
- **Description**: Publishes a new customer review.
- **Auth / Role**: Authenticated / Any role.
- **Validation**: `createReviewSchema`: `{ bookingId?, rating (int 1..5), topic (2..60), comment (10..1000) }`.
- **Response (`data`)**: Created `Review`.
- **Error Codes**: `400 VALIDATION_ERROR`.
- **Limitations**: **Critical integrity & IDOR gaps**: (1) Does not verify `bookingId` belongs to `user.sub` or is `COMPLETED`; (2) Hardcodes `isVerified: true, isPublished: true`; (3) Service does not handle duplicate booking review cleanly despite Phase 2A.1 `@@unique([userId, bookingId])`; (4) Never recalculates `Astrologer.ratingAvg` or triggers moderation alerts on 1–2 star reviews.

---

### 3.10 Astrologer Panel (`apps/api/src/modules/astrologer-panel/astrologer-panel.module.ts`)

All endpoints require `@Roles(UserRole.ASTROLOGER, UserRole.ADMIN)` and resolve profile via `where: { OR: [{ userId }, { slug: 'acharya-dev-sharma' }] }`.

#### `GET /api/v1/astrologer-panel/overview`
- **Description**: Returns astrologer profile, completed-session earnings & billed minutes aggregates, up to `30` recent bookings (with customer, service, birth profile, session), and weekly availability schedule.
- **Auth / Role**: Authenticated / `ASTROLOGER`, `ADMIN`.
- **Response (`data`)**: `{ astrologer, earningsPaise, completedSessions, totalBilledMinutes, bookings, availability }`.
- **Error Codes**: `404 ASTROLOGER_NOT_FOUND`.
- **Limitations**: Capped at 30 bookings without pagination/status filters; omits payout balance/requests and 7-day trend metrics; fallback to `acharya-dev-sharma` means an `ADMIN` user sharing no profile sees primary astrologer's queue directly.

#### `PATCH /api/v1/astrologer-panel/status`
- **Description**: Toggles astrologer `isOnline` availability boolean.
- **Auth / Role**: Authenticated / `ASTROLOGER`, `ADMIN`.
- **Request Body**: `{ isOnline: boolean }` (**unvalidated** — coerced via `Boolean(isOnline)`).
- **Response (`data`)**: Updated `Astrologer`.
- **Error Codes**: `404 ASTROLOGER_NOT_FOUND`.
- **Limitations**: No Zod validation pipe; no audit log or Redis cache invalidation.

#### `PATCH /api/v1/astrologer-panel/availability`
- **Description**: Upserts weekly availability window keyed by `(astrologerId, dayOfWeek, startTimeIst)`.
- **Auth / Role**: Authenticated / `ASTROLOGER`, `ADMIN`.
- **Request Body**: `{ dayOfWeek: number, startTimeIst: string, endTimeIst: string, slotMinutes?: number, isActive?: boolean }` (**unvalidated**).
- **Response (`data`)**: Upserted `AstrologerAvailability`.
- **Error Codes**: `404 ASTROLOGER_NOT_FOUND`.
- **Limitations**: **DoS Risk**: No Zod validation pipe; `slotMinutes <= 0` triggers an infinite loop in `GET /astrologers/:id/slots`; does not validate `dayOfWeek` (`0..6`), `HH:MM` syntax, or `startTimeIst < endTimeIst`.

#### `POST /api/v1/astrologer-panel/sessions/:sessionId/remedies`
- **Description**: Saves `remediesJson` and optional `summaryNote` onto a `ConsultationSession`.
- **Auth / Role**: Authenticated / `ASTROLOGER`, `ADMIN`.
- **Request Params / Body**: `sessionId`; `{ remedies: string[], summaryNote?: string }` (**unvalidated**).
- **Response (`data`)**: Updated `ConsultationSession`.
- **Limitations**: **IDOR & Validation bugs**: Does not verify `:sessionId` belongs to the caller's astrologer profile; no Zod pipe; throws unhandled Prisma `P2025` (`500`) if invalid `sessionId`; sends no customer notification or WebSocket update.

---

### 3.11 Admin Portal (`apps/api/src/modules/admin/admin.module.ts`)

All routes under `@Controller('admin')` require `@Roles(UserRole.ADMIN)`.

#### `GET /api/v1/admin/analytics`
- **Description**: Returns summary KPI counts/totals (`totalUsers`, `totalBookings`, captured payment revenue, refund sums) and latest `25` `AdminAuditLog` records.
- **Auth / Role**: Authenticated / `ADMIN`.
- **Response (`data`)**: `{ metrics: { totalUsers, totalBookings, grossRevenuePaise, capturedPaymentCount, totalRefundedPaise, refundCount }, recentLogs }`.
- **Limitations**: Lacks time-series revenue arrays, format-mix breakdown, open support ticket counts, and active session counts (`apps/admin` currently charts mock series locally).

#### `GET /api/v1/admin/customers`
- **Description**: Lists paginated non-deleted users (`passwordHash` omitted) with `role` and `wallet`.
- **Auth / Role**: Authenticated / `ADMIN`.
- **Request Query**: `page?`, `limit?` (default `20`, max `100`).
- **Response (`data` + `meta`)**: Paginated safe `User[]` + `meta`.
- **Limitations**: Missing server-side `search`, `role`, and `status` (`isActive`) filters (`admin/customers` filters only current page client-side).

#### `GET /api/v1/admin/bookings`
- **Description**: Returns up to `50` most recent non-deleted bookings with customer, service, astrologer, and session relations.
- **Auth / Role**: Authenticated / `ADMIN`.
- **Response (`data`)**: Array of max `50` `Booking` objects.
- **Pagination**: None (hardcoded `take: 50`).
- **Limitations**: Lacks `page`, `limit`, `status`, `format`, and `search` filters.

#### `GET /api/v1/admin/payments`
- **Description**: Returns up to `50` most recent `Payment` records with user info and attached `refunds`.
- **Auth / Role**: Authenticated / `ADMIN`.
- **Response (`data`)**: Array of max `50` `Payment` objects.
- **Pagination**: None (hardcoded `take: 50`).
- **Limitations**: Lacks `page`, `limit`, `status`, and `search` filters.

#### `POST /api/v1/admin/refunds`
- **Description**: Atomically issues full or partial payment refund by row-locking `payments`, checking remaining refundable amount, creating `Refund`, crediting user `Wallet` (`REFUND_CREDIT`), updating `Payment.status` (`PARTIALLY_REFUNDED` | `REFUNDED`), and recording `AdminAuditLog`.
- **Auth / Role**: Authenticated / `ADMIN`.
- **Validation**: `processRefundSchema`: `{ paymentId, amountPaise (positive int), reason (3..300), idempotencyKey? (8..120) }`.
- **Response (`data`)**: Created or idempotently replayed `Refund`.
- **Error Codes**: `400 VALIDATION_ERROR`, `400 PAYMENT_NOT_REFUNDABLE`, `400 REFUND_EXCEEDS_PAYMENT`, `404 PAYMENT_NOT_FOUND`.
- **Limitations**: Credits internal wallet only (no external Razorpay/Stripe gateway refund call); `idempotencyKey` is optional on request (and Phase 2A.1 `Refund.idempotencyKey` DB column is not wired by service); audit log omits `beforeJson` and `ipAddress`. *(Replaces stale docs reference to `/api/v1/payments/refunds`.)*

#### `POST /api/v1/admin/services`
- **Description**: Creates or updates a catalog `Service` by unique `slug` (reactivating `isActive: true, deletedAt: null`) and writes `AdminAuditLog`.
- **Auth / Role**: Authenticated / `ADMIN`.
- **Validation**: `upsertServiceSchema`: `{ slug, name, category (ServiceCategory), description, durationMinutes (5..480), pricePaise (>=0), ratePerMinPaise? (>=0) }`.
- **Response (`data`)**: Upserted `Service`.
- **Error Codes**: `400 VALIDATION_ERROR`.
- **Limitations**: Does **not** invalidate Redis `services:list:*` cache; `AdminAuditLog` omits `beforeJson` and `ipAddress`.

#### `PATCH /api/v1/admin/services/:id/toggle`
- **Description**: Toggles `Service.isActive` boolean and writes `AdminAuditLog` (`beforeJson` & `afterJson`).
- **Auth / Role**: Authenticated / `ADMIN`.
- **Request Params**: `id`.
- **Response (`data`)**: Updated `Service`.
- **Error Codes**: `404 SERVICE_NOT_FOUND`.
- **Limitations**: Does **not** invalidate Redis `services:list:*` cache; `apps/admin` cannot see inactive items afterward because `GET /api/v1/admin/services` is missing; `AdminAuditLog` omits `ipAddress`.

---

### 3.12 Modules Not Yet Implemented (Support & Platform Configuration)
- **Support Module (`/api/v1/support/*`, `/api/v1/admin/tickets*`)**: **No controller/service exists yet.** While Phase 2A.1 locally added `SupportTicket` to `schema.prisma`, customer `/help` and admin `/tickets` rely on frontend `localStorage` mocks.
- **Platform Configuration Module (`/api/v1/platform/config`, `/api/v1/admin/settings`)**: **No controller/service exists yet.** While Phase 2A.1 locally added `PlatformSetting` (`id = 'global'`) and `PromoCode` to `schema.prisma`, admin `/settings` stores toggles in `localStorage`.

---

## 4. WebSocket Gateway (`/consultations`)

Implemented in `apps/api/src/websocket/consultations.gateway.ts` using Socket.IO.

### 4.1 Connection & Authentication
- **Namespace**: `/consultations`
- **CORS**: `CORS_ORIGINS ?? 'http://localhost:3000,http://localhost:3001'` (`credentials: true`)
- **Handshake Auth**: `handleConnection` extracts JWT from `client.handshake.auth.token` or `client.handshake.headers.authorization` (`Bearer ...`), verifies with `getJwtAccessSecret()`, assigns `client.data.user = { sub, role }`, or disconnects immediately on missing/invalid token.
- **Room Identifier**: Socket.IO room key equals `payload.sessionId`. **Known bug**: Because `astrologer-panel/page.tsx` links using `booking.id` while `ConsultationsService.getSession` accepts both `session.id` and `booking.id`, one participant can join room `<bookingId>` while the other joins `<sessionId>`, splitting the conversation room.

### 4.2 Implemented Client -> Server Events (`4` Handlers)

| Event | Payload | Backend Check & Action | Server Emissions | Limitations |
|---|---|---|---|---|
| `session:join` | `{ sessionId: string }` | Calls `consultationsService.getSession(sessionId, user.sub, user.role)` (IDOR checked), joins room `sessionId`, updates `lastHeartbeatAt` | Emits `session:presence` (`{ userId, role, status: 'CONNECTED', timestamp }`) to room; `session:error` (`SESSION_ACCESS_DENIED`) to caller on failure | Room split bug if `bookingId` vs `sessionId`; swallows heartbeat errors silently |
| `session:message` | `{ sessionId: string, content: string, messageType?: string }` | Trims `content`; calls `saveMessage` (`sessionId` must be `ConsultationSession.id`), persists `ConsultationMessage` | Broadcasts `session:message` (saved `ConsultationMessage`) to room; `session:error` (`MESSAGE_REJECTED`) to caller on failure | Fails `404` if `bookingId` passed; lacks Zod length/type validation (`CUSTOMER` can pass `REMEDY`/`SYSTEM`); no explicit room membership check before save |
| `session:typing` | `{ sessionId: string, isTyping: boolean }` | Verifies `client.rooms.has(sessionId)` | Broadcasts `session:typing` (`{ userId, isTyping }`) via `client.to(sessionId)` | Complete |
| `session:reconnect` | `{ sessionId: string }` | Calls `getSession(...)`, re-joins room `sessionId` | Emits `session:state` (full session snapshot) to caller; `session:error` (`SESSION_RECONNECT_DENIED`) on failure | Implemented, but frontend does not emit `session:reconnect` (reuses `session:join` on `connect`) |

### 4.3 Observed Server -> Client Events (`5` Emitters)
- `session:presence` -> room `{ userId, role, status: 'CONNECTED', timestamp }`
- `session:message` -> room (persisted `ConsultationMessage` row)
- `session:typing` -> peers `{ userId, isTyping }`
- `session:state` -> socket (`getSession` snapshot on `session:reconnect`)
- `session:error` -> socket `{ code: 'SESSION_ACCESS_DENIED' | 'MESSAGE_REJECTED' | 'SESSION_RECONNECT_DENIED', message }`

### 4.4 Missing WebSocket Events (`2` Proposed)
1. `session:tick` (`Server -> Room`): Periodic billing heartbeat emitting elapsed seconds, wallet charge accrued, remaining balance warning, and low-balance auto-end trigger. Currently **not implemented**; frontend ticks timers locally with zero backend wallet guard.
2. `session:end` (`Server -> Room`): Real-time termination & final settlement summary broadcast when either participant ends (`POST /consultations/:id/end`) or admin force-ends a session. Currently **not implemented**; the remote peer does not receive an immediate WebSocket closure event.

---

## 5. Proposed / Pending REST Endpoints (42 Not Yet Implemented)

The following **42 REST endpoints** are planned and specified in [API_CONTRACTS.md](./API_CONTRACTS.md) and tracked in [API_INVENTORY.md](./API_INVENTORY.md), but **none of them exist in NestJS controllers today**:

| Domain | Count | Proposed Routes |
|---|---:|---|
| **Platform Config** | 1 | `GET /api/v1/platform/config` |
| **Users / Notifications** | 1 | `PATCH /api/v1/users/me/notifications/read-all` |
| **Wallet Auto-Recharge** | 2 | `GET /api/v1/wallet/auto-recharge`, `PUT /api/v1/wallet/auto-recharge` |
| **Support Tickets** | 4 | `POST /api/v1/support/tickets`, `GET /api/v1/support/tickets`, `GET /api/v1/admin/tickets`, `PATCH /api/v1/admin/tickets/:id` |
| **Astrology & Orders** | 5 | `GET /api/v1/astrology/kundli/:id`, `GET /api/v1/astrology/tarot`, `GET /api/v1/astrology/pooja`, `POST /api/v1/astrology/dossiers`, `GET /api/v1/astrology/dossiers` |
| **Consultation Pause/Resume** | 2 | `POST /api/v1/consultations/:id/pause`, `POST /api/v1/consultations/:id/resume` |
| **Astrologer Panel Ops & Payouts** | 5 | `GET /api/v1/astrologer-panel/bookings`, `PATCH /api/v1/astrologer-panel/profile`, `PATCH /api/v1/astrologer-panel/bookings/:id/status`, `GET /api/v1/astrologer-panel/payouts`, `POST /api/v1/astrologer-panel/payouts` |
| **Admin Governance, Finance & Ops** | 22 | `PATCH /api/v1/admin/customers/:id/status`, `PATCH /api/v1/admin/astrologers/:id`, `GET /api/v1/admin/services`, `PATCH /api/v1/admin/bookings/:id/status`, `GET /api/v1/admin/consultations`, `POST /api/v1/admin/consultations/:id/force-end`, `PATCH /api/v1/admin/consultations/:id/moderation`, `POST /api/v1/admin/wallets/:userId/adjust`, `GET /api/v1/admin/wallets/adjustments`, `GET /api/v1/admin/refunds`, `GET /api/v1/admin/reviews`, `PATCH /api/v1/admin/reviews/:id/moderation`, `GET /api/v1/admin/notifications/broadcasts`, `POST /api/v1/admin/notifications/broadcast`, `GET /api/v1/admin/audit-logs`, `GET /api/v1/admin/settings`, `PATCH /api/v1/admin/settings`, `GET /api/v1/admin/reports/export`, `GET /api/v1/admin/payouts`, `PATCH /api/v1/admin/payouts/:id`, `GET /api/v1/admin/pooja-orders`, `PATCH /api/v1/admin/pooja-orders/:id` |
| **Total Proposed Missing REST** | **42** | See [API_CONTRACTS.md](./API_CONTRACTS.md) for request/response schemas & RBAC contracts |
