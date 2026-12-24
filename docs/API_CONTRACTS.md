# AstroDev — Proposed & Remediation API Contracts

> **Last Verified**: `2026-12-24` | **Base URL**: `/api/v1` | **WebSocket Namespace**: `/consultations`
> All endpoints must conform to `ResponseEnvelopeInterceptor` (`{ success: true, data, meta?, timestamp }`) and `GlobalExceptionFilter` (`{ success: false, error: { code, message, details? }, timestamp }`), validated via `ZodValidationPipe` with shared schemas in `packages/validations` and shared interfaces/enums in `packages/types`.
> Phase 2C.3 merged in [PR #10](https://github.com/singhshubham103codeclub/AstroDev/pull/10) at [`bba5d31`](https://github.com/singhshubham103codeclub/AstroDev/commit/bba5d31a95a69a997adb7f49a95086a825f16009). [Main CI 50036501337](https://github.com/singhshubham103codeclub/AstroDev/actions/runs/50036501337) passed. Phase 2C.4B merged in [PR #12](https://github.com/singhshubham103codeclub/AstroDev/pull/12) at [`480e56d`](https://github.com/singhshubham103codeclub/AstroDev/commit/480e56d). [Main CI 50481097561](https://github.com/singhshubham103codeclub/AstroDev/actions/runs/50481097561) passed. Phase 2C.4C merged in [PR #13](https://github.com/singhshubham103codeclub/AstroDev/pull/13) at [`0923d279`](https://github.com/singhshubham103codeclub/AstroDev/commit/0923d279). [Main CI 51622129198](https://github.com/singhshubham103codeclub/AstroDev/actions/runs/51622129198) passed. Phase 2C.5 adds service catalog governance, bringing the inventory to **80** REST routes. Of 42 planned additions, **24** are implemented and **18** remain. All six core WebSocket events are preserved.

---

## 1. Standard Conventions & Envelopes

### Success Envelope (Implemented)
```json
{
  "success": true,
  "data": {},
  "meta": { "page": 1, "limit": 20, "total": 100, "totalPages": 5 },
  "timestamp": "2026-12-07T07:00:00.000Z"
}
```
- `meta` is attached automatically when a controller returns `{ items, meta }`.
- Standard pagination query params: `page` (int >= 1, default `1`), `limit` (int 1..100, default `20`; `12` on `GET /reviews`).

### Error Envelope (Implemented)
```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Human-readable message",
    "details": []
  },
  "timestamp": "2026-12-07T07:00:00.000Z"
}
```

### Rate-Limiting Implementation
- **Implemented (`Phase 2A.3`)**: Global `120 req / 60s` backed by **`RedisThrottlerStorage`** (atomic Lua `EVAL`) + `AppThrottlerGuard` (trusted IP + normalized identifier/refresh digest tracking) with tightened `@Throttle` overrides on `otp/request`, `otp/verify`, `login`, `register`, `refresh`, and `logout` (falls back to bounded per-instance memory unless `RATE_LIMIT_FAIL_CLOSED=true`).
- **Remaining Route Throttles**: Per-route `@Throttle` additions for non-auth endpoints (including `/astrology/kundli`) remain scoped to Phases 2B–2C as those endpoints are wired.

---

## 1.5 Implemented Core Contracts Summary (`56` Existing REST + `4` WS Handlers)

For full request/response contracts of the `56` already-implemented REST routes (`14` Fully Implemented, `36` Partially Implemented, `2` Implemented Not Connected, `4` External Provider Dependent) and `4` implemented WebSocket handlers, see **[API.md](./API.md)** and **[API_INVENTORY.md](./API_INVENTORY.md)**. Contract deviations and required remediations for partially implemented routes are documented in **Section 3** below without rewriting original requirements.

---

## 2. Planned REST API Contracts (24 implemented, 18 remaining)

### 2.1 Platform Configuration (`PlatformController`)

#### 1. `GET /api/v1/platform/config`

Implemented in Phase 2C.4A. Public, 120 requests per minute, HTTP `no-store`. The success envelope contains only `PlatformConfigResponse` fields.

| Field | Meaning |
|---|---|
| `maintenanceMode`, `maintenanceBanner` | Suspension switch and optional plain-text notice. A notice can be displayed before suspension. |
| `freeTrialEnabled` | Availability for new claims. The authenticated user's eligibility is checked when booking. |
| `minRechargeInr` | Whole rupees, enforced again by the server. |
| `rechargePacks` | Existing ₹199, ₹499, ₹999, ₹1,999 and ₹4,999 choices with amount, tag, featured flag and zero unconditional bonus. Smaller packs are disabled below the current minimum. |
| `activePromos` | Active unexpired promo codes, descriptions, minimum in paise, bonus type, value and cap. Actual eligibility and bonuses are checked on initiation. |

PostgreSQL supplies policy fields on every request. Redis caches the public projection under `platform:config` for at most 60 seconds, bounded by promo expiry. Only version-matching, validated promotions are reused. Cache outages, failed deletes and late fills cannot override current settings. Requests beginning after PATCH commits see the committed policy. Open tabs refresh on focus, reconnect, policy rejection and every 30 seconds while active.

##### Maintenance policy

Only these new commitments return `503 MAINTENANCE_MODE` during maintenance. Authentication, validation and existing resource ownership checks still apply. Previously persisted idempotent replays remain available under their existing matching rules.

| Method and path under `/api/v1` | Enforcement |
|---|---|
| `POST /bookings` | Check before work and again under a shared settings lock before trial claim, hold or booking. |
| `POST /payments/recharge/initiate` | Check before gateway dispatch and under lock before persisting the payment. Recheck minimum at both points. |
| `POST /astrology/pooja` | Check under lock before creating a paid order or debiting the wallet. |

All other operations retain existing rules. Health, public information, authentication and logout, account edits, support, reviews, rescheduling, cancellation, preference-only auto-recharge, panel operations, payouts and administrator recovery stay available. Verification, signed webhooks, reconciliation, refunds and consultation start for existing bookings, messaging, media, billing and settlement continue. The switch never terminates a live session.

Scheduled booking creation and rescheduling serialize slot reservations per astrologer using a transaction-scoped PostgreSQL advisory lock. Rescheduling takes the lock before releasing the prior slot. If reservations overlap, the later transaction returns `409 SLOT_ALREADY_BOOKED` and rolls back the release. The database exclusion constraint remains in place.

Unavailable policy reads return `503 PLATFORM_CONFIG_UNAVAILABLE` and prevent new commitments. A gateway order already dispatched when maintenance begins may expire unused. The API withholds checkout details if persistence is blocked. No network call holds the settings lock.

For instant CHAT only, the transaction atomically claims an unused first chat if trials are enabled. Optional `expectsFreeTrial: true` requires the grant or returns `409 FREE_TRIAL_UNAVAILABLE` before any paid hold. The customer can review and resubmit at the displayed price. Existing grants retain their 300 seconds and paid continuation rules. Disabling trials neither consumes unused eligibility nor restores a consumed claim.

---

### 2.2 Users & Notifications (`UsersController`)

#### 2. `PATCH /api/v1/users/me/notifications/read-all`
- **Implementation Status**: `NOT_IMPLEMENTED`.
- **Business Purpose**: Mark all unread notifications for the authenticated user as read in one operation.
- **Auth & RBAC**: Authenticated (`JwtAuthGuard` — any role).
- **Resource Ownership & Idempotency**: Scoped strictly via `where: { userId: user.sub }` (`@CurrentUser()`); naturally idempotent (`updateMany` where `readAt: null`).
- **Shared TypeScript Types & Zod Validation**: No request body; response matches `NotificationMarkAllReadResponse` (`{ updatedCount: number; readAt: string }`) in `@astrodev/types`.
- **Request**: Empty body.
- **Response (`data`)**: `{ "updatedCount": 5, "readAt": "2026-12-07T07:00:00.000Z" }`.
- **Validation**: None.
- **Database Operations**: `prisma.notification.updateMany({ where: { userId: user.sub, readAt: null }, data: { readAt: now } })`.
- **Transactions / Pagination / Filtering**: Single atomic update; N/A.
- **Rate Limit**: `30 req / 60s`.
- **Error Codes**: `401 AUTH_REQUIRED`.
- **Acceptance Criteria**: Unread count drops to 0; idempotent if called repeatedly.
- **Required Tests**: Integration test verifying isolation (does not mark another user's notifications).

---

### 2.3 Wallet Auto-Recharge (`WalletController`)

#### 3. `GET /api/v1/wallet/auto-recharge`
- **Implementation Status**: `IMPLEMENTED_PREFERENCE_ONLY` (`Phase 2B.2` — persisted in PostgreSQL `AutoRechargeConfig`; off-session recurring mandate execution remains disabled until recurring gateway mandates are configured).
- **Business Purpose**: Retrieve authenticated customer's persisted low-balance auto-recharge preferences.
- **Auth & RBAC**: Authenticated (`CUSTOMER`, `ASTROLOGER`, `ADMIN`).
- **Resource Ownership & Idempotency**: Strictly owner-scoped (`where: { userId: user.sub }`); safe/idempotent `GET`.
- **Shared TypeScript Types & Zod Validation**: `AutoRechargeConfigResponse` (`AutoRechargeExecutionStatus`) exported in `@astrodev/types`; no request validation needed.
- **Request**: None.
- **Response (`data`)**: `{ enabled, thresholdInr, topupInr, thresholdPaise, topupPaise, paymentMethod, executionAvailable: false, executionStatus: 'PREFERENCE_ONLY_UNCONFIGURED', updatedAt }`.
- **Database Operations**: `prisma.autoRechargeConfig.findUnique({ where: { userId: user.sub } })` + `PlatformSetting` (`minRechargeInr` default bound fallback).
- **Transactions / Pagination / Filtering**: Read-only; N/A.
- **Rate Limit**: Global `120 req / 60s`.
- **Error Codes**: `401 AUTH_REQUIRED`.
- **Acceptance Criteria**: Returns defaults if row absent, persisted values after `PUT`, and explicitly reports `executionAvailable: false` when no mandate exists.
- **Verification**: Offline Supertest + PostgreSQL integration specs in `wallet-payments.spec.ts`.

#### 4. `PUT /api/v1/wallet/auto-recharge`
- **Implementation Status**: `IMPLEMENTED_PREFERENCE_ONLY` (`Phase 2B.2` — persisted in PostgreSQL `AutoRechargeConfig`).
- **Business Purpose**: Persist customer's low-balance auto-recharge preference (live `wallet/page.tsx` persists to API rather than `localStorage`).
- **Auth & RBAC**: Authenticated (`JwtAuthGuard`).
- **Resource Ownership & Idempotency**: Strictly owner-scoped (`where: { userId: user.sub }`); idempotent `PUT` state replacement via `upsert`.
- **Shared TypeScript Types & Zod Validation**: `AutoRechargeConfigUpdateRequest` / `AutoRechargeConfigResponse` in `@astrodev/types` and `autoRechargeConfigSchema` (`AutoRechargeConfigInput`) in `@astrodev/validations`.
- **Request Body (`autoRechargeConfigSchema`)**: `{ enabled, thresholdInr, topupInr, paymentMethod }`.
- **Validation Rules**: `enabled` boolean; `thresholdInr` int `50..10000`; `topupInr` int `>= PlatformSetting.minRechargeInr` and `<= 100000`; `paymentMethod` enum `'UPI' | 'CARD'`.
- **Response (`data`)**: `{ enabled, thresholdInr, topupInr, thresholdPaise, topupPaise, paymentMethod, executionAvailable: false, executionStatus: 'PREFERENCE_ONLY_UNCONFIGURED', updatedAt }`.
- **Database Operations**: `prisma.autoRechargeConfig.upsert({ where: { userId }, update: {...}, create: {...} })`.
- **Transactions / Pagination / Filtering**: Single row upsert; N/A.
- **Rate Limit**: Global `120 req / 60s`.
- **Error Codes**: `400 VALIDATION_ERROR`, `400 RECHARGE_BELOW_MINIMUM`, `401 AUTH_REQUIRED`.
- **Acceptance Criteria**: Validates minimum top-up against `PlatformSetting.minRechargeInr`; persists across sessions without silently triggering recurring charges.
- **Verification**: Unit validation + Supertest isolation/persistence tests in `wallet-payments.spec.ts`.

---

### 2.4 Customer Support Tickets (`SupportController`)

#### 5. `POST /api/v1/support/tickets`
- **Implementation Status**: **`IMPLEMENTED` (Phase 2C.1)** — Wired in [`SupportController`](../apps/api/src/modules/support/support.controller.ts) & [`SupportService`](../apps/api/src/modules/support/support.service.ts), consumed by [`help/page.tsx`](../apps/web/src/app/help/page.tsx), and covered in `support-tickets.spec.ts` & `support-tickets.pg.spec.ts`.
- **Auth & RBAC**: Authenticated customer JWT (`JwtAuthGuard` default — NOT `@Public()`, deriving `userId` exclusively from `user.sub`).
- **Resource Ownership & Validation**: Validated via `createSupportTicketSchema` (`.strict()`); HTML/script stripped via `sanitizeSupportText`; when `bookingRef` is supplied, checks owned `Booking` / `PoojaOrder` (`403 BOOKING_FORBIDDEN` on foreign record, `404 BOOKING_NOT_FOUND` when nonexistent); rate-limited (`10 req / 10min`).
- **Response (`data`)**: `SupportTicketItem` (`resolvedBy: null` omitted from customer responses).

#### 6. `GET /api/v1/support/tickets`
- **Implementation Status**: **`IMPLEMENTED` (Phase 2C.1)** — Wired in `SupportController`, consumed by `help/page.tsx`.
- **Auth & RBAC**: Authenticated (`JwtAuthGuard`), validated via `supportTicketQuerySchema` (`page`, `limit`, `status`), strictly scoped to `where: { userId: user.sub }` descending by `createdAt`, omitting internal `resolvedBy`.

#### 7. `GET /api/v1/admin/tickets`
- **Implementation Status**: **`IMPLEMENTED` (Phase 2C.1)** — Wired in [`AdminController`](../apps/api/src/modules/admin/admin.module.ts) delegating to `SupportService.listAdminTickets`, consumed by [`apps/admin/src/app/tickets/page.tsx`](../apps/admin/src/app/tickets/page.tsx).
- **Auth & RBAC**: `@Roles(UserRole.ADMIN)` validated via `adminTicketFilterSchema` (`page`, `limit`, `status`, `category`, `search`). Returns paginated `AdminSupportTicketItem[]` + safe `user: { id, fullName, email }`.

#### 8. `PATCH /api/v1/admin/tickets/:id`
- **Implementation Status**: **`IMPLEMENTED` (Phase 2C.1)** — Wired in `AdminController` delegating to `SupportService.updateAdminTicket`, consumed by `apps/admin/src/app/tickets/page.tsx`.
- **Auth & RBAC**: `@Roles(UserRole.ADMIN)` validated via `updateSupportTicketSchema`.
- **Concurrency, Workflow, Audit & Notification**: Enforces forward workflow (`OPEN -> IN_PROGRESS / RESOLVED`, `IN_PROGRESS -> RESOLVED`; rejects backward reopening `400 INVALID_TICKET_TRANSITION` & post-resolution edits `409`), requires `adminReply >= 3` chars on `RESOLVED`, protects simultaneous admin edits via conditional `(status, updatedAt)` `updateMany` CAS (`409 TICKET_UPDATE_CONFLICT`), handles identical retries idempotently without duplicate logs/notifications, and atomically creates `AdminAuditLog` (`beforeJson`, `afterJson`, `ipAddress`) + customer `Notification` (`IN_APP`). *(Email/SMS alerts deferred until SMTP/MSG91 transports are configured.)*

---

### 2.5 Astrology, Orders & Dossiers (`AstrologyController`)

#### 9. `GET /api/v1/astrology/kundli/:id`
- **Implementation Status**: `NOT_IMPLEMENTED`.
- **Business Purpose**: Retrieve JSON details for a generated or saved Kundli report.
- **Auth & RBAC**: Authenticated for user-owned reports (`report.userId !== null` requires `report.userId === user.sub || user.role === ADMIN`); `@Public()` optional only for short-lived anonymous reports (`report.userId === null`).
- **Resource Ownership & Idempotency**: Verifies `report.userId === user.sub || ADMIN` whenever `userId !== null`; safe/idempotent `GET`.
- **Shared TypeScript Types & Zod Validation**: Reuses existing `KundliCalculationResult` in `@astrodev/types` and `kundliCalculationResultSchema` in `@astrodev/validations`.
- **Request Params**: `id` (CUID).
- **Response (`data`)**: `{ reportId, subjectName, birthSnapshot, calculation, createdAt }`.
- **Validation Rules**: Valid non-empty `id`.
- **Database Operations**: `prisma.kundliReport.findUnique({ where: { id } })`.
- **Transactions / Pagination / Filtering**: Read-only.
- **Rate Limit**: `60 req / 60s`.
- **Error Codes**: `403 FORBIDDEN`, `404 KUNDLI_NOT_FOUND`.
- **Acceptance Criteria**: Blocks IDOR access to another user's saved report.
- **Required Tests**: Owner vs non-owner access test.

#### 10. `GET /api/v1/astrology/tarot`
- **Implementation Status**: `NOT_IMPLEMENTED`.
- **Business Purpose**: Fetch authenticated user's persisted Tarot spread history (replaces `astrodev_mock_tarot_history`).
- **Auth & RBAC**: Authenticated (`JwtAuthGuard`).
- **Resource Ownership & Idempotency**: Owner-scoped (`where: { userId: user.sub }`); safe/idempotent `GET`.
- **Shared TypeScript Types & Zod Validation**: Uses `ApiPaginationMeta` / `TarotOrderListResponse` in `@astrodev/types` and `paginationSchema` in `@astrodev/validations`.
- **Query Params**: `page?` (default 1), `limit?` (default 10).
- **Response (`data` + `meta`)**: Paginated `TarotOrder[]`.
- **Validation Rules**: `paginationSchema`.
- **Database Operations**: `prisma.tarotOrder.findMany({ where: { userId: user.sub }, orderBy: { createdAt: 'desc' } })`.
- **Transactions / Pagination / Filtering**: Read-only; paginated.
- **Rate Limit**: `60 req / 60s`.
- **Error Codes**: `401 AUTH_REQUIRED`.
- **Acceptance Criteria**: Returns user's own spreads only.
- **Required Tests**: Integration ownership & pagination test.

#### 11. `GET /api/v1/astrology/pooja`
- **Implementation Status**: `NOT_IMPLEMENTED` (`PoojaOrder` columns in `schema.prisma` and `PoojaOrderItem` in `@astrodev/types` are ready; controller endpoint pending).
- **Business Purpose**: Fetch authenticated user's Pooja Sankalp orders with livestream URL & Prasad tracking (replaces `astrodev_mock_pooja_orders`).
- **Auth & RBAC**: Authenticated (`JwtAuthGuard`).
- **Resource Ownership & Idempotency**: Owner-scoped (`where: { userId: user.sub }`); safe/idempotent `GET`.
- **Shared TypeScript Types & Zod Validation**: `PoojaOrderItem` / `PoojaOrderListResponse` in `@astrodev/types` and `paginationSchema` in `@astrodev/validations`.
- **Query Params**: `page?`, `limit?`, `status?`.
- **Response (`data` + `meta`)**: Paginated `PoojaOrder[]` including `service: { id, name, slug }`.
- **Validation Rules**: `paginationSchema`.
- **Database Operations**: `prisma.poojaOrder.findMany({ where: { userId: user.sub, ... }, include: { service: true }, orderBy: { createdAt: 'desc' } })`.
- **Transactions / Pagination / Filtering**: Read-only; paginated & optional status filter.
- **Rate Limit**: `60 req / 60s`.
- **Error Codes**: `401 AUTH_REQUIRED`.
- **Acceptance Criteria**: Returns live database orders including status updates from Admin.
- **Required Tests**: Integration ownership test.

#### 12. `POST /api/v1/astrology/dossiers`
- **Implementation Status**: `NOT_IMPLEMENTED` (`DossierOrder` model, `DossierOrderStatus` enum, seeded `3` `DOSSIER` services, `WalletTransactionType.DOSSIER_DEBIT`, `CreateDossierOrderRequest` / `DossierOrderItem`, and `createDossierOrderSchema` are ready; controller and service are not implemented yet).
- **Business Purpose**: Place a paid personalized Vedic Dossier order (`janam-kundli-dossier`, `yearly-2026-forecast`, `gemstone-advisory`) from `/services` with atomic wallet debit.
- **Auth & RBAC**: Authenticated (`JwtAuthGuard`).
- **Resource Ownership & Idempotency**: Enforces ownership on optional `birthProfileId` (`birthProfile.userId === user.sub`) and wallet debit; enforces strict idempotency via required `idempotencyKey` (`DossierOrder.idempotencyKey @unique`).
- **Shared TypeScript Types & Zod Validation**: `WalletTransactionType.DOSSIER_DEBIT`, `DossierOrderStatus`, `CreateDossierOrderRequest`, and `DossierOrderItem` in `@astrodev/types`; `createDossierOrderSchema` in `@astrodev/validations`.
- **Request Body (`createDossierOrderSchema`)**:
  ```json
  {
    "serviceId": "janam-kundli-dossier",
    "birthProfileId": "optional_cuid",
    "birthDetails": { "...": "optional if birthProfileId supplied" },
    "idempotencyKey": "dos_req_12345678"
  }
  ```
- **Validation Rules**: Must provide valid `serviceId` (category `DOSSIER`), `idempotencyKey` (8..120 chars), and either owned `birthProfileId` or `birthDetails` (`birthDetailsSchema`).
- **Response (`data`)**: `DossierOrder` + `service`.
- **Database Operations**: `$transaction`: idempotency check -> verify service (`category = 'DOSSIER'`, `isActive = true`) -> verify `birthProfileId` ownership if provided -> `WalletService.debitWalletInTx(..., WalletTransactionType.DOSSIER_DEBIT)` -> create `DossierOrder` -> create `Notification` -> enqueue PDF generation/notification job.
- **Transactions / Pagination / Filtering**: `$transaction` + idempotency key unique constraint.
- **Rate Limit**: `10 req / 60s`.
- **Error Codes**: `400 VALIDATION_ERROR`, `400 INSUFFICIENT_WALLET_BALANCE`, `403 FORBIDDEN`, `404 SERVICE_NOT_FOUND`, `409 IDEMPOTENCY_KEY_CONFLICT`.
- **Acceptance Criteria**: Idempotent under concurrent retries; never debits without creating order.
- **Required Tests**: Concurrency + insufficient balance + idempotency unit/integration tests.

#### 13. `GET /api/v1/astrology/dossiers`
- **Implementation Status**: `NOT_IMPLEMENTED`.
- **Business Purpose**: List authenticated user's ordered Vedic Dossiers and download status.
- **Auth & RBAC**: Authenticated (`JwtAuthGuard`).
- **Resource Ownership & Idempotency**: Owner-scoped (`where: { userId: user.sub }`); safe/idempotent `GET`.
- **Shared TypeScript Types & Zod Validation**: `DossierOrderStatus` and `DossierOrderListResponse` in `@astrodev/types`; `paginationSchema` in `@astrodev/validations`.
- **Query Params**: `page?`, `limit?`.
- **Response (`data` + `meta`)**: Paginated `DossierOrder[]` including `service`.
- **Validation Rules**: `paginationSchema`.
- **Database Operations**: `prisma.dossierOrder.findMany({ where: { userId: user.sub } })`.
- **Transactions / Pagination / Filtering**: Read-only; paginated.
- **Rate Limit**: `60 req / 60s`.
- **Error Codes**: `401 AUTH_REQUIRED`.
- **Acceptance Criteria**: Scoped strictly to `user.sub`.
- **Required Tests**: Integration ownership test.

---

### 2.6 Consultations Lifecycle (`ConsultationsController` & `ConsultationsGateway`)

#### 14. `POST /api/v1/consultations/:id/pause`
- **Implementation Status**: **`IMPLEMENTED` (Phase 2B.3)** — Wired in [`consultations.module.ts`](../apps/api/src/modules/consultations/consultations.module.ts) & [`consultations.service.ts`](../apps/api/src/modules/consultations/consultations.service.ts), consumed by [`consultation/[id]/page.tsx`](../apps/web/src/app/consultation/[id]/page.tsx) and [`call/page.tsx`](../apps/web/src/app/consultation/[id]/call/page.tsx), and covered in `consultations-lifecycle.spec.ts` & `consultations-lifecycle.pg.spec.ts`.
- **Business Purpose**: Pause active consultation billing timer on network interruption or participant pause request (`CUSTOMER`, `ASTROLOGER`, `ADMIN`).
- **Auth & RBAC**: Authenticated (`CUSTOMER`, `ASTROLOGER`, `ADMIN` participant check).
- **Resource Ownership & Idempotency**: Verified via `assertSessionAccess` (booking customer, assigned astrologer, or `ADMIN`); conditional update `status = 'ACTIVE'` guarantees atomic single pause transition (duplicate pause throws `400`).
- **Shared TypeScript Types & Zod Validation**: `ConsultationStatus.PAUSED` and `ConsultationPauseResumeResponse` in `@astrodev/types`; `pauseConsultationSchema` in `@astrodev/validations`.
- **Request Params & Body**: Param `id` (`sessionId` or `bookingId`); Body `{ reason?: string }`.
- **Response (`data`)**: Updated `ConsultationSession` (`status: "PAUSED"`, `pausedAt`) + `billing` snapshot.
- **Validation Rules**: `ZodValidationPipe(pauseConsultationSchema)` (optional `reason` max 200).
- **Database Operations**: Conditional `updateMany` where `status = 'ACTIVE'` -> set `status = 'PAUSED'`, `pausedAt = now`. Broadcasts WS `session:state` & `session:tick` to canonical room `session.id`.

#### 15. `POST /api/v1/consultations/:id/resume`
- **Implementation Status**: **`IMPLEMENTED` (Phase 2B.3)** — Wired in `consultations.module.ts` & `consultations.service.ts`, consumed by `consultation/[id]/page.tsx` and `call/page.tsx`.
- **Business Purpose**: Resume a `PAUSED` consultation session and accumulate `totalPausedSeconds`.
- **Auth & RBAC**: Authenticated (participant or `ADMIN`).
- **Resource Ownership & Idempotency**: Verified via `assertSessionAccess`; atomic conditional transition from `status = 'PAUSED'` prevents duplicate pause accumulation on retries (duplicate resume throws `400`).
- **Shared TypeScript Types & Zod Validation**: `ConsultationStatus.ACTIVE` & `ConsultationPauseResumeResponse` in `@astrodev/types`; `resumeConsultationSchema` in `@astrodev/validations`.
- **Request Params**: Param `id` (`sessionId` or `bookingId`).
- **Response (`data`)**: Updated `ConsultationSession` (`status: "ACTIVE"`, `totalPausedSeconds`) + `billing` snapshot.
- **Database Operations**: `$transaction`: find `PAUSED` session -> compute `deltaPaused = Math.max(0, Math.floor((now - pausedAt) / 1000))` -> conditional `updateMany` where `status = 'PAUSED'` setting `status = 'ACTIVE'`, `pausedAt = null`, `totalPausedSeconds = { increment: deltaPaused }`, `lastHeartbeatAt = now`. Broadcasts WS `session:state` & `session:tick`.

#### Consultation WebSocket Events (`/consultations` Gateway)
- **Implementation Status**: **`IMPLEMENTED` (Phase 2B.3)** (`6 / 6` core events + `session:authorize_paid`, `session:remedies`, `session:presence`, `session:error`).
- **Authorization & Room Binding**: Handshake + live event JWT verification via `AuthSessionValidatorService`; canonical room is ALWAYS `ConsultationSession.id` (even if client passes `bookingId`).
- **`session:tick` (Server -> Room)**: Emitted periodically by `ConsultationBillingTickerService` (every `5s` under distributed Redis `tryAcquireLock('consult:tick:lock:<sessionId>')` so multiple API instances never compete) plus immediate transition ticks:
  - Payload: `ConsultationSessionTickEvent` (`sessionId`, `serverTime`, `status`, `elapsedSeconds`, `pausedSeconds`, `activeSeconds`, `billableSeconds`, `billedSeconds`, `billedMinutes`, `trialSecondsRemaining`, `runningChargePaise`, `totalChargedPaise`, `availableBalancePaise`, `remainingBalancePaise`, `lowBalanceWarning`, `paidContinuationAuthorized`, `paidContinuationRequired`).
  - Enforces the `300`-second free trial allowance (`FREE_TRIAL_LIMIT_REACHED` auto-end if `paidContinuationAuthorizedAt` is not set) and ends sessions safely on low funds (`INSUFFICIENT_BALANCE_AUTO_END`).
- **`session:end` (Server -> Room)**: Emitted **exactly once** to canonical room `session.id` upon atomic `endSession` CAS completion (plus replayed on `session:join`/`session:reconnect` when connecting to an already-completed session):
  - Payload: `ConsultationSessionEndEvent` (`sessionId`, `bookingId`, `status: 'COMPLETED'`, `endedAt`, `billedSeconds`, `totalChargedPaise`, `reason`, `summaryAvailable`, `summaryNote`, `endedByRole`).
- **`session:authorize_paid` (Client -> Server)**: Customer explicit authorization (`paidContinuationAuthorizedAt`) to continue into paid per-minute billing past the `300`-second free trial (requires `availableBalancePaise >= ratePaisePerMin`).

---

### 2.7 Astrologer Panel (`AstrologerPanelController`)

All panel routes require an authenticated ASTROLOGER or ADMIN. The account determines the profile. Only an unlinked ADMIN can inspect the primary overview and queue without a profile. The overview returns `canManage`, the profile, availability and completed and upcoming counts. All writes, including presence, shifts and remedies, and personal earnings require a linked profile. Role denial returns 403. Missing profiles and out-of-scope bookings return 404.

#### 16. `GET /api/v1/astrologer-panel/bookings`

Implemented with `astrologerQueueQuerySchema` and a limit of 120 requests per minute. Supply `page`, `limit`, `format` (CHAT, AUDIO or VIDEO), `search` (case-insensitive literal substring of booking code or customer name) and `statusGroup`. ALL includes every undeleted booking, UPCOMING_LIVE includes CONFIRMED, RESCHEDULED and IN_PROGRESS, COMPLETED includes completed bookings, and CANCELLED includes cancellations and no-shows. The last two groups sort newest first. Other groups sort earliest first. Booking ID breaks ties. The response includes `data` rows with customer ID and name, service, attached birth details and limited session fields. The separate `meta` counts use the same database snapshot.

#### 17. `PATCH /api/v1/astrologer-panel/profile`
- **Implementation Status**: `IMPLEMENTED`.
- **Business Purpose**: Persist Acharya profile fields and per-minute consultation rates (replaces `astrodev_mock_astrologer_profile`).
- **Auth & RBAC**: `ASTROLOGER`, `ADMIN`.
- **Resource Ownership & Idempotency**: Resolved `astrologer.id` (`where: { userId: user.sub }`); idempotent `PATCH` field update.
- **Shared TypeScript Types & Zod Validation**: `updateAstrologerProfileSchema` in `@astrodev/validations` and `AstrologerProfileUpdateRequest` / `AstrologerProfileSummary` in `@astrodev/types`.
- **Request Body (`updateAstrologerProfileSchema`)**:
  ```json
  {
    "displayName": "Acharya Dev Sharma",
    "title": "Jyotish Acharya • Kashi Vidvat Parishad Lineage",
    "lineage": "Traditional Varanasi Vedic Jyotish & Navamsha Specialist",
    "bio": "I teach Vedic astrology.",
    "experienceYears": 18,
    "languages": ["English", "Hindi", "Sanskrit"],
    "specializations": ["Vedic Jyotish", "Kundli Matching"],
    "chatRatePaisePerMin": 2100,
    "audioRatePaisePerMin": 3100,
    "videoRatePaisePerMin": 4100
  }
  ```
- **Validation Rules**: `experienceYears` int `1..80`; rates int `100..100000` (₹1–₹1000/min); `languages` & `specializations` non-empty arrays max 15 items; `bio` 10..2000 chars.
- **Response (`data`)**: Updated `Astrologer`.
- The profile update is a single atomic write. Only the listed fields are accepted. Ownership and verification are immutable. New bookings lock and read current rates. Existing session rates and charges remain unchanged. Successful primary edits invalidate Redis catalog entries and the web client refreshes profile and booking queries.
- The limit is 20 requests per minute. Invalid fields return 400.

#### 18. `PATCH /api/v1/astrologer-panel/bookings/:id/status`

Implemented with `astrologerUpdateBookingStatusSchema` and a limit of 60 requests per minute. Send `status` and an optional `reason` of 3–300 characters for a no-show. Returns the updated queue row. Equal states are safe retries. Invalid transitions return 400.

| Current booking | Requested status | Operation |
|---|---|---|
| CONFIRMED or RESCHEDULED | IN_PROGRESS | Start the assigned, unstarted session |
| IN_PROGRESS | COMPLETED | Settle the active or paused session once using the contracted rate |
| CONFIRMED or RESCHEDULED | NO_SHOW | After scheduled end, cancel the unstarted session, release the hold and slot, record history and notify the customer in one transaction |

Booking locks serialize competing starts, cancellations, reschedules and finishes. Room events follow commit.

#### 19. `GET /api/v1/astrologer-panel/payouts`

Implemented with `astrologerPayoutQuerySchema` and a limit of 60 requests per minute. Optional `page`, `limit` and `status` (PROCESSING, SETTLED or REJECTED) filter newest-first history. The envelope has `data.items`, lifetime `data.summary` and separate `meta`. The history filter never changes the balance.

`totalEarnedPaise` is matched consultation revenue after applied deductions. Subtract `platformCommissionPaise` to obtain `netEarningsPaise`. Subtract `processingPaise` and `settledPaise` (together `totalRequestedOrSettledPaise`) for `availableForPayoutPaise`. `rejectedPaise` is informational. A reconciliation hold sets `reconciliationPending` and reports zero available. `formatRevenue` and the last seven IST dates in `dailyRevenue` use eligible revenue before commission.

#### 20. `POST /api/v1/astrologer-panel/payouts`

Implemented with `createPayoutRequestSchema` and a limit of 10 requests per minute. Supply an integer `amountPaise` from 50,000 through 50,000,000, a bank name with a masked suffix such as `HDFC ****1234`, and a stable `idempotencyKey` of 8–120 characters. Full credentials are rejected. The amount is net. Under the astrologer lock, the transaction creates a PROCESSING reservation with zero additional commission and alerts active administrators. Exact retries return the existing record. Key conflicts and reconciliation holds return 409. Insufficient earnings return 400.

---

### 2.8 Admin Operations Portal (`AdminController`)

#### 21. `PATCH /api/v1/admin/customers/:id/status`
Implemented in Phase 2C.4B. ADMIN only, 30 requests per 60 seconds. The authenticated actor comes from the live session. `resourceIdSchema` validates the target. The strict `updateCustomerStatusSchema` accepts `AdminCustomerStatusUpdateRequest` with a required boolean `isActive` and optional trimmed `reason` of 3–300 characters.

A successful PATCH returns HTTP 200 with `AdminCustomerSummary` in `data`. The directory and mutation share an explicit field selection. Password hashes, role permissions, session identifiers, tokens and audit reasons are excluded. Repeating the same status returns the current summary without another transition or audit entry.

| HTTP | Error | Condition |
|---|---|---|
| 400 | `VALIDATION_ERROR` | Invalid ID, unexpected fields or invalid body |
| 400 | `CANNOT_SUSPEND_SELF` | Administrator tries to suspend their own account |
| 401 | `AUTH_REQUIRED` | No authentication |
| 403 | `FORBIDDEN_ROLE` | Caller lacks ADMIN or target is not a CUSTOMER |
| 404 | `USER_NOT_FOUND` | Missing or deleted target |
| 429 | `TOO_MANY_REQUESTS` | Request limit exceeded |

PostgreSQL locks the user for update, changes `User.isActive`, revokes outstanding sessions and writes `CUSTOMER_SUSPENDED` or `CUSTOMER_ACTIVATED` in one Prisma transaction. The audit stores `actorId`, `entityType=USER`, `entityId`, `beforeJson.isActive`, `afterJson.isActive`, `afterJson.reason` (nullable), trusted request IP and timestamp. Login, OTP session issuance and refresh rotation use a shared lock on the same user before creating sessions.

After suspension commits, Redis stores `auth:revoked:user:<id>` for 900 seconds and `auth:revoked:session:<id>` for each revoked session. The API checks local sockets and publishes the user ID on `auth:customer:suspended`. Every instance validates inbound events and protected room recipients against persisted state, including during Redis outages. Valid credentials for disabled accounts return `401 ACCOUNT_DISABLED` on protected HTTP requests, login, OTP verification and refresh. Socket.IO sends `session:error` with `ACCOUNT_DISABLED` and disconnects.

Reactivation closes any unrevoked sessions left by legacy deactivations and clears the user marker. Old sessions remain revoked and a fresh login is required. A stale Redis user marker is checked against PostgreSQL. Audit failure rolls back the entire transition before Redis or socket effects.

#### 22. `PATCH /api/v1/admin/astrologers/:id`
- **Implementation Status**: **`IMPLEMENTED` (Phase 2C.4C)** — Wired in `AdminAstrologersController` and `AstrologerGovernanceService`, consumed by `apps/admin/src/app/astrologers/page.tsx`.
- **Business Purpose**: Admin governance of astrologer online presence, verification status, profile details, and per-minute tariffs.
- **Auth & RBAC**: `ADMIN` (`JwtAuthGuard` + `RolesGuard`).
- **Resource Ownership & Idempotency**: Admin-only mutation on `Astrologer`; idempotent partial update (repeated identical payloads perform no write, no duplicate audit row, and no cache invalidation).
- **Shared TypeScript Types & Zod Validation**: Reuses existing `AstrologerVerificationStatus` and `AdminAstrologerUpdateRequest` in `@astrodev/types`, plus `resourceIdSchema` and `adminUpdateAstrologerSchema` in `@astrodev/validations`.
- **Request Params & Body (`adminUpdateAstrologerSchema`)**: Param `id` (supports CUID, `'primary'`, or slug); Body partial of `{ displayName, title, lineage, bio, experienceYears, languages, specializations, chatRatePaisePerMin, audioRatePaisePerMin, videoRatePaisePerMin, isOnline, verifiedStatus }`.
- **Validation Rules**: Same bounds as `updateAstrologerProfileSchema` (`experienceYears` int `1..80`, rates int `100..100000` paise/min, trimmed strings and arrays `1..15`, strict unknown-field rejection, non-empty payload); `verifiedStatus` `'VERIFIED' | 'REVIEW'`.
- **Response (`data`)**: Safe `AstrologerProfileSummary` (ISO timestamps, no user credentials or private account fields).
- **Database Operations**: Atomic `$transaction`: lock row `FOR UPDATE` (matching `BookingsService`'s `FOR SHARE` lock) -> read current safe snapshot -> diff governed fields -> if changed, update `Astrologer` and write `AdminAuditLog` (`action: 'ASTROLOGER_UPDATED'`, `entityType: 'ASTROLOGER'`, `entityId: updated.id`, `beforeJson` with changed before values, `afterJson` with changed after values plus `changedFields`, `ipAddress`, `createdAt`). Post-commit Redis invalidation of `'astrologer:primary'`, `'services:list:all'`, and `'services:list:CONSULTATION'` when the primary astrologer changes.
- **Rate Limit**: `30 req / 60s`.
- **Error Codes**: `400 VALIDATION_ERROR`, `401 AUTH_REQUIRED`, `403 FORBIDDEN_ROLE`, `404 ASTROLOGER_NOT_FOUND`, `429 TOO_MANY_REQUESTS`.
- **Booking & Pricing Consistency**: `REVIEW` blocks new bookings and reschedules while preserving existing confirmed bookings; `isOnline: false` blocks instant bookings while allowing scheduled slots; updated rates apply only to new bookings while historical sessions, payments, payouts, and earnings remain unchanged. Self-verification is blocked on `PATCH /api/v1/astrologer-panel/profile`.

#### 23. `GET /api/v1/admin/services`
- **Implementation Status**: **`IMPLEMENTED` (Phase 2C.5)** — Wired in `AdminServicesController` and `ServiceCatalogService`, consumed by `apps/admin/src/app/services/page.tsx`.
- **Business Purpose**: List ALL non-deleted catalog services (including `isActive: false`) so disabled services remain visible and reactivatable in Admin `/services`.
- **Auth & RBAC**: `ADMIN` (`JwtAuthGuard` + `RolesGuard`).
- **Shared TypeScript Types & Zod Validation**: `ServiceCategory` and `AdminServicesFilterQuery` in `@astrodev/types`; `adminServicesQuerySchema` in `@astrodev/validations` (parses `isActive=false` accurately).
- **Query Params**: `category?`, `isActive?`, `search?`, `page?`, `limit?`.
- **Response (`data` + `meta`)**: Paginated safe `AdminServiceSummary[]` (`deletedAt: null`), sorted deterministically by `createdAt DESC, id DESC`.
- **Rate Limit**: `120 req / 60s`.
- **Error Codes**: `400 VALIDATION_ERROR`, `401 AUTH_REQUIRED`, `403 FORBIDDEN_ROLE`.
- **Companion Mutation Hardening (`POST /api/v1/admin/services`, `PATCH /api/v1/admin/services/:id/toggle`)**: Both execute inside atomic `$transaction` with `FOR UPDATE` row locking, preserve `isActive` during edits, reject soft-deleted/concurrent duplicate slugs (`409 SERVICE_SLUG_CONFLICT`), write `AdminAuditLog` (`SERVICE_UPSERTED` / `SERVICE_TOGGLED`) with changed before/after values, `changedFields`, and `ipAddress` (skipping no-op writes), and invalidate Redis `services:list:all` plus previous/updated category keys post-commit. `upsertServiceSchema.ratePerMinPaise` accepts `null` to clear per-minute pricing back to fixed price. `BookingsService.createBooking` and `AstrologyService.createPoojaOrder` re-verify service eligibility/price under `FOR SHARE` inside `$transaction` so stale cache entries never authorize disabled purchases.

#### 24. `PATCH /api/v1/admin/bookings/:id/status`
- **Implementation Status**: `IMPLEMENTED` (Phase 2C.6 — `AdminBookingsController` / `BookingGovernanceService`).
- **Business Purpose**: Transition booking status from Admin `/bookings` with atomic slot/hold/session/earnings/audit governance (replaces live-mode `astrodev_admin_booking_status_overrides`).
- **Auth & RBAC**: `ADMIN`.
- **Resource Ownership & Idempotency**: Admin RBAC; row lock (`SELECT id FROM bookings WHERE id = $1 FOR UPDATE`) + CAS guards. Repeated requests targeting the booking's current status are idempotent no-ops with zero duplicate audit logs, history entries, notifications, or financial operations.
- **Shared TypeScript Types & Zod Validation**: `BookingStatus`, `AdminBookingsFilterQuery` (incl. `from`/`to` IST calendar dates), `AdminBookingStatusUpdateRequest` in `@astrodev/types`; `adminBookingsQuerySchema`, `adminBookingStatusSchema`, `bookingIdentifierSchema` in `@astrodev/validations`.
- **Request Params & Body (`adminBookingStatusSchema`)**: Param `id`; Body `{ status: BookingStatus, reason: string }`.
- **Validation Rules**: `status` valid `BookingStatus` enum (`CONFIRMED`, `IN_PROGRESS`, `COMPLETED`, `CANCELLED`, `NO_SHOW` — never `'LIVE'`); `reason` trimmed min 3 max 300; unknown fields rejected (`.strict()`).
- **Approved Transition Matrix**:
  - `PENDING_PAYMENT -> CONFIRMED`: Allowed ONLY for a valid free trial (`isFreeTrial === true`) OR an active wallet hold (`booking_hold_<bookingId>`) matching `userId`, `referenceType: 'BOOKING'`, `referenceId: bookingId`, `type: BOOKING_HOLD`, exact `(Hold ₹XX.XX)` marker if present, `wallet.lockedPaise >= booking.holdPaise` (locked `FOR UPDATE`), and neither released (`booking_release_<bookingId>`) nor settled (`consult_bill_<sessionId>`), with a non-closed session.
  - `PENDING_PAYMENT -> CANCELLED`: Releases slot, eligible hold, closes unstarted session (`ADMIN_CANCELLED`).
  - `CONFIRMED / RESCHEDULED -> IN_PROGRESS`: Reuses `ConsultationsService.startSessionInTx`.
  - `CONFIRMED / RESCHEDULED -> COMPLETED`: Requires existing session with non-null `startedAt` and non-closed status (unstarted rejected with `400 INVALID_STATUS_TRANSITION`, directing admins to `CANCELLED` or `NO_SHOW`); reuses `ConsultationsService.endSessionInTx`.
  - `CONFIRMED / RESCHEDULED -> CANCELLED`: Allowed only if session has not started and is not `ACTIVE`/`PAUSED`/`COMPLETED`; releases slot, eligible hold (`holdPaise: 0`), closes unstarted session.
  - `CONFIRMED / RESCHEDULED -> NO_SHOW`: Reuses `ConsultationsService.markNoShowInTx` (`requireOwnership: false`, `skipNotification: true`), enforcing expired (`scheduledEndAt <= now`) unstarted bookings.
  - `IN_PROGRESS -> COMPLETED`: Reuses `ConsultationsService.endSessionInTx` (`COMPLETED_BY_ADMIN`), settling wallet once and incrementing `totalConsultations` once.
  - `IN_PROGRESS -> CANCELLED`: **Rejected** (`400 INVALID_STATUS_TRANSITION`) to preserve incurred consultation charges.
  - Terminal (`COMPLETED`, `CANCELLED`, `NO_SHOW`) -> different status: **Rejected** (`400 INVALID_STATUS_TRANSITION`).
- **Response (`data`)**: Safe updated `Booking` projection (`adminBookingSelect`).
- **Database Operations**: Single PostgreSQL `$transaction` coordinating `Booking`, `BookingSlot`, `BookingStatusHistory`, `ConsultationSession`, `Wallet`, `WalletTransaction`, `Astrologer.totalConsultations`, `Notification` (in-app), and `AdminAuditLog` (`BOOKING_STATUS_UPDATED` with `beforeJson`, `afterJson` incl. `reason` & `changedFields`, `ipAddress`). Socket.IO `session:state` / `session:end` emitted strictly post-commit.
- **Rate Limit**: `PATCH` `30 req / 60s`; `GET /api/v1/admin/bookings` `120 req / 60s`.
- **Error Codes**: `400 VALIDATION_ERROR`, `400 INVALID_STATUS_TRANSITION`, `401 Unauthorized`, `403 FORBIDDEN_ROLE`, `404 BOOKING_NOT_FOUND`.
- **Acceptance Criteria**: Live UI maps `Live` label to `IN_PROGRESS` (never sends `LIVE`), requires `ConfirmDialog` with mandatory reason & financial consequences, and preserves Stitch design.
- **Tests**: `booking-governance.spec.ts` (unit + HTTP), `booking-governance.pg.spec.ts` (live PostgreSQL 16), `apps/web/e2e/booking-governance.spec.ts` (Playwright).

#### 25. `GET /api/v1/admin/consultations`
- **Implementation Status**: `NOT_IMPLEMENTED` (`ConsultationSession.isFlagged` & `moderatorNote` exist locally in `schema.prisma`; list endpoint missing).
- **Business Purpose**: List consultation sessions with telemetry, participant details, and moderation flags for `/consultations`.
- **Auth & RBAC**: `ADMIN`.
- **Resource Ownership & Idempotency**: Admin-global read; safe/idempotent `GET`.
- **Shared TypeScript Types & Zod Validation**: `ConsultationStatus` and `AdminConsultationListResponse` in `@astrodev/types`; `adminConsultationsQuerySchema` in `@astrodev/validations`.
- **Query Params**: `page?`, `limit?`, `status?` (`ConsultationStatus`), `flaggedOnly?` (`boolean`), `search?`.
- **Response (`data` + `meta`)**: Paginated `ConsultationSession[]` + `booking`, `astrologer`, `user`.
- **Validation Rules**: `adminConsultationsQuerySchema`.
- **Database Operations**: `prisma.consultationSession.findMany` + `count` + status summary counts (`activeCount`, `waitingCount`, `completedCount`).
- **Transactions / Pagination / Filtering**: Read-only; paginated & filtered.
- **Rate Limit**: `120 req / 60s`.
- **Error Codes**: `401`, `403 FORBIDDEN_ROLE`.
- **Acceptance Criteria**: Real counts power `/consultations` StatCards without client-side capping at 50 bookings.
- **Required Tests**: Status filter & stats accuracy test.

#### 26. `POST /api/v1/admin/consultations/:id/force-end`
- **Implementation Status**: `NOT_IMPLEMENTED`.
- **Business Purpose**: Admin trust-and-safety force termination of a stuck or flagged session (replaces `SESSION_OVERRIDE_KEY`).
- **Auth & RBAC**: `ADMIN`.
- **Resource Ownership & Idempotency**: Admin RBAC; delegates to idempotent conditional settlement in `ConsultationsService.endSession`.
- **Shared TypeScript Types & Zod Validation**: `UserRole.ADMIN` and `AdminForceEndConsultationRequest` in `@astrodev/types`; `forceEndConsultationSchema` in `@astrodev/validations`.
- **Request Params & Body**: Param `id`; Body `{ reason: string }`.
- **Validation Rules**: `reason` min 3 max 500.
- **Response (`data`)**: Settled `ConsultationSession`.
- **Database Operations**: Calls `ConsultationsService.endSession(id, admin.sub, UserRole.ADMIN, reason)` -> writes `AdminAuditLog` (`SESSION_FORCE_ENDED`) -> emits WS `session:end` to room.
- **Transactions / Pagination / Filtering**: `$transaction`.
- **Rate Limit**: `30 req / 60s`.
- **Error Codes**: `400 SESSION_CLOSED`, `403 FORBIDDEN_ROLE`, `404 SESSION_NOT_FOUND`.
- **Acceptance Criteria**: Atomically releases hold/settles minutes, updates booking to `COMPLETED`, disconnects room.
- **Required Tests**: Idempotency & WS emit verification test.

#### 27. `PATCH /api/v1/admin/consultations/:id/moderation`
- **Implementation Status**: `NOT_IMPLEMENTED` (`isFlagged` & `moderatorNote` columns already exist on `ConsultationSession` in `schema.prisma`; route missing).
- **Business Purpose**: Attach moderator observation notes and safety flags to a consultation session.
- **Auth & RBAC**: `ADMIN`.
- **Resource Ownership & Idempotency**: Admin RBAC; idempotent `PATCH` field update + `AdminAuditLog`.
- **Shared TypeScript Types & Zod Validation**: `moderateConsultationSchema` in `@astrodev/validations`; `AdminModerateConsultationRequest` in `@astrodev/types`.
- **Request Params & Body (`moderateConsultationSchema`)**: Param `id`; Body `{ moderatorNote: string, isFlagged: boolean }`.
- **Validation Rules**: `moderatorNote` max 1000; `isFlagged` boolean.
- **Response (`data`)**: Updated `ConsultationSession`.
- **Database Operations**: `$transaction`: update `ConsultationSession.moderatorNote` & `isFlagged` -> write `AdminAuditLog` (`SESSION_MODERATOR_NOTE`).
- **Transactions / Pagination / Filtering**: `$transaction`.
- **Rate Limit**: `60 req / 60s`.
- **Error Codes**: `400 VALIDATION_ERROR`, `403 FORBIDDEN_ROLE`, `404 SESSION_NOT_FOUND`.
- **Acceptance Criteria**: Persisted notes survive reloads and appear in `/consultations` cards.
- **Required Tests**: Integration persistence & audit log test.

#### 28. `POST /api/v1/admin/wallets/:userId/adjust`
- **Implementation Status**: `NOT_IMPLEMENTED`.
- **Business Purpose**: Apply guarded manual `ADMIN_ADJUSTMENT` wallet credit or debit (replaces `astrodev_admin_wallet_adjustments`).
- **Auth & RBAC**: `ADMIN`.
- **Resource Ownership & Idempotency**: Admin mutation scoped to target `:userId` wallet; strict `idempotencyKey` uniqueness in `WalletTransaction`.
- **Shared TypeScript Types & Zod Validation**: `WalletTransactionType.ADMIN_ADJUSTMENT` and `AdminWalletAdjustRequest` / `AdminWalletAdjustmentResponse` in `@astrodev/types`; `adminWalletAdjustSchema` in `@astrodev/validations`.
- **Request Params & Body (`adminWalletAdjustSchema`)**:
  ```json
  {
    "direction": "CREDIT",
    "amountPaise": 25000,
    "reason": "Ticket #TKT-4019 audio disruption goodwill credit",
    "idempotencyKey": "adm_adj_12345678"
  }
  ```
- **Validation Rules**: `direction` `'CREDIT' | 'DEBIT'`; `amountPaise` int `1..10000000`; `reason` string 5..500; `idempotencyKey` string 8..120 (required).
- **Response (`data`)**: `{ wallet, transaction, auditLogId }`.
- **Database Operations**: `$transaction`: check `idempotencyKey` (`walletTransaction`) -> verify target user exists -> if `CREDIT`, atomic `UPDATE wallets SET balance_paise = balance_paise + amount`; if `DEBIT`, atomic `UPDATE wallets SET balance_paise = balance_paise - amount WHERE (balance_paise - locked_paise) >= amount` (`400 INSUFFICIENT_WALLET_BALANCE` if `0` rows affected) -> create `WalletTransaction` (`ADMIN_ADJUSTMENT`, signed `amountPaise`) -> create `AdminAuditLog` (`ADMIN_WALLET_CREDIT`/`ADMIN_WALLET_DEBIT`, `beforeJson`, `afterJson`, `ipAddress`) -> notify user.
- **Transactions / Pagination / Filtering**: `$transaction` + SQL row guard.
- **Rate Limit**: `20 req / 60s`.
- **Error Codes**: `400 VALIDATION_ERROR`, `400 INSUFFICIENT_WALLET_BALANCE`, `403 FORBIDDEN_ROLE`, `404 USER_NOT_FOUND`, `409 IDEMPOTENCY_KEY_CONFLICT`.
- **Acceptance Criteria**: Cannot drive `availablePaise` negative; double-submit returns idempotent replay without double credit/debit.
- **Required Tests**: Concurrency + negative-balance rejection + idempotency replay test.

#### 29. `GET /api/v1/admin/wallets/adjustments`
- **Implementation Status**: `NOT_IMPLEMENTED`.
- **Business Purpose**: Fetch audited history of `ADMIN_ADJUSTMENT` wallet transactions for `/wallets`.
- **Auth & RBAC**: `ADMIN`.
- **Resource Ownership & Idempotency**: Admin read across `WalletTransaction`; safe/idempotent `GET`.
- **Shared TypeScript Types & Zod Validation**: Reuses `WalletTransactionType.ADMIN_ADJUSTMENT` & `ApiPaginationMeta` (`@astrodev/types`).
- **Query Params**: `page?`, `limit?`, `userId?`.
- **Response (`data` + `meta`)**: Paginated `WalletTransaction[]` (`type: 'ADMIN_ADJUSTMENT'`) + `user: { id, fullName, email }`.
- **Validation Rules**: `paginationSchema`.
- **Database Operations**: `prisma.walletTransaction.findMany({ where: { type: 'ADMIN_ADJUSTMENT', ... }, include: { user: ... } })`.
- **Transactions / Pagination / Filtering**: Read-only; paginated & optional `userId` filter.
- **Rate Limit**: `120 req / 60s`.
- **Error Codes**: `401`, `403 FORBIDDEN_ROLE`.
- **Acceptance Criteria**: Displays every persisted adjustment immediately after `POST /adjust`.
- **Required Tests**: Integration filter & pagination test.

#### 30. `GET /api/v1/admin/refunds`
- **Implementation Status**: `IMPLEMENTED` (`Phase 2B.2` — implemented in `AdminController.listRefunds`).
- **Business Purpose**: Paginated refund history across all payments (`WALLET` and `SOURCE_GATEWAY`).
- **Auth & RBAC**: `ADMIN` (`@Roles(UserRole.ADMIN)`).
- **Resource Ownership & Idempotency**: Admin-global read across `Refund`; safe/idempotent `GET`.
- **Shared TypeScript Types & Zod Validation**: `RefundTarget`, `AdminRefundsFilterQuery`, and `AdminRefundItem` in `@astrodev/types`; `adminRefundsQuerySchema` in `@astrodev/validations`.
- **Query Params**: `page?`, `limit?`, `status?`, `paymentId?`, `refundTarget?`.
- **Response (`data` + `meta`)**: Paginated `Refund[]` with `payment: { id, gatewayOrderId, amountPaise }` and `user: { id, fullName, email }`.
- **Validation Rules**: `adminRefundsQuerySchema`.
- **Database Operations**: `prisma.refund.findMany` + `count`.
- **Transactions / Pagination / Filtering**: Read-only; paginated & filtered.
- **Rate Limit**: Global `120 req / 60s`.
- **Error Codes**: `401`, `403 FORBIDDEN_ROLE`.
- **Verification**: Offline Supertest + PostgreSQL integration specs in `wallet-payments.spec.ts` and `wallet-payments.pg.spec.ts`.

#### 31. `GET /api/v1/admin/reviews`

Implemented for `ADMIN`. The shared `adminReviewsQuerySchema` accepts `page`, `limit` (default 20), exact `rating` (1–5) and `moderationStatus` (`VISIBLE`, `FLAGGED`, `HIDDEN`). The newest reviews appear first, with ID as a tie-breaker.

The `data` array includes review and moderation fields, reviewer name and, when linked, booking code, format and status. Contact details, messages, notes and billing data are excluded. Pagination totals reflect the filters. `meta.summary` covers the entire queue and contains `totalCount`, nullable `averageRating`, `visibleCount` (published and visible) and `flaggedOrHiddenCount`. Reads use a consistent PostgreSQL snapshot. The client exposes this as `AdminReviewListResponse`.

#### 32. `PATCH /api/v1/admin/reviews/:id/moderation`

Implemented for `ADMIN` with 60 requests per minute. The strict `moderateReviewSchema` accepts `moderationStatus`, optional trimmed `reason` (3–300 characters) and optional `expectedModeratedAt` (UTC ISO timestamp or null). The admin UI always sends the displayed timestamp, including null for an untouched submission.

- Approving sets `VISIBLE` and publishes. Flagging or hiding unpublishes. A first explicit flag records a decision even when a submission already awaits moderation in `FLAGGED`.
- A row lock serializes changes. Repeating an applied state returns the current review without another audit or timestamp change. Conflicting stale decisions return `409 REVIEW_UPDATE_CONFLICT`. Refresh before resubmission.
- One transaction saves the reviewer decision, moderator and timestamp, locks the linked astrologer, recalculates the verified public average, and appends `REVIEW_MODERATED` to `AdminAuditLog` with before/after states and reason. Failure rolls back the transaction. The response uses the admin projection.
- Both admin endpoints enforce validation (400), authentication (401), role checks (403) and throttling (429). A missing moderation target returns `404 REVIEW_NOT_FOUND`.

#### Public reviews and customer eligibility

- `GET /api/v1/bookings?reviewEligible=true` returns an authenticated customer’s paginated, unreviewed consultations as `id`, `bookingCode`, `format` and `endedAt`. Any existing review for that user and booking excludes the booking, including hidden and pending feedback.
- `POST /api/v1/reviews` requires `CUSTOMER` and allows five attempts per ten minutes. The strict `createReviewSchema` requires canonical `bookingId`, integer `rating` (1–5), trimmed public `topic` (2–60) and `comment` (10–1000). Do not send flags, author, format or astrologer. The server derives them from the authenticated user and booking.
- The owned, undeleted booking and its matching astrologer session must both be `COMPLETED`, with `endedAt > startedAt`. Free trials qualify. New feedback starts verified, `FLAGGED` and unpublished. A 201 response returns `id`, `moderationStatus` and `isPublished`. Errors include 400 for validation or ineligibility, 401 for guests, 403 for wrong role or owner, 404 for missing bookings, `409 REVIEW_ALREADY_EXISTS` for duplicate submissions and 429 for throttling.
- The unique insert and one in-app notification per active administrator for 1–2 stars commit together. The queue dispatches after commit. Alerts reference only review ID and rating. They never trigger a refund.
- Public `GET /api/v1/reviews` uses `publicReviewsQuerySchema` with `page`, `limit` (default 12), exact `rating`, literal case-insensitive `topic` substring, `format` and `sort` (`recent` or `highest`). Only published `VISIBLE` feedback qualifies. Optional `astrologerId` restricts both items and summary to verified consultations with that astrologer.
- `data` contains only `id`, `rating`, `topic`, `comment`, `format`, effective `isVerified` and `createdAt`. The UI uses anonymous labels. Existing visible feedback without valid consultation evidence remains in platform totals as unverified, regardless of historical verification defaults.
- `meta` holds filtered pagination. `meta.summary` covers the full public scope before filtering or paging, with `totalCount`, `verifiedCount`, `averageRating` and five `ratingHistogram` buckets (`stars`, `count`, `percentage` rounded to two decimals). Empty summaries have a null average and zero counts and percentages. The non-nullable profile cache uses 0 for unrated.

#### 33. `GET /api/v1/admin/notifications/broadcasts`
- **Implementation Status**: `NOT_IMPLEMENTED` (`NotificationBroadcast` model added locally in Phase 2A.1 `schema.prisma`; endpoint missing).
- **Business Purpose**: List historical notification broadcast campaigns in `/notifications`.
- **Auth & RBAC**: `ADMIN`.
- **Resource Ownership & Idempotency**: Admin-global read; safe/idempotent `GET`.
- **Shared TypeScript Types & Zod Validation**: `BroadcastAudience`, `BroadcastChannel`, `BroadcastStatus`, and `NotificationBroadcastListResponse` in `@astrodev/types`; `paginationSchema` in `@astrodev/validations`.
- **Query Params**: `page?`, `limit?`.
- **Response (`data` + `meta`)**: Paginated `NotificationBroadcast[]`.
- **Validation Rules**: `paginationSchema`.
- **Database Operations**: `prisma.notificationBroadcast.findMany` + `count`.
- **Transactions / Pagination / Filtering**: Read-only; paginated.
- **Rate Limit**: `120 req / 60s`.
- **Error Codes**: `401`, `403 FORBIDDEN_ROLE`.
- **Acceptance Criteria**: Lists campaigns ordered by `createdAt desc`.
- **Required Tests**: Pagination test.

#### 34. `POST /api/v1/admin/notifications/broadcast`
- **Implementation Status**: `NOT_IMPLEMENTED` (`NotificationBroadcast`, `Notification.broadcastId` FK, and broadcast enums added locally in Phase 2A.1 `schema.prisma`; endpoint missing).
- **Business Purpose**: Dispatch a real announcement to `ALL`, `SEEKERS`, or `ASTROLOGER` across `IN_APP`, `EMAIL`, or `PUSH` (replaces `astrodev_admin_broadcasts`).
- **Auth & RBAC**: `ADMIN`.
- **Resource Ownership & Idempotency**: Admin-only broadcast dispatch creating recipient `Notification` rows; recommend `broadcastCode` / request idempotency protection.
- **Shared TypeScript Types & Zod Validation**: `createBroadcastSchema` in `@astrodev/validations`; `CreateBroadcastRequest`, `NotificationBroadcastItem`, and broadcast enums in `@astrodev/types`.
- **Request Body (`createBroadcastSchema`)**: `{ title, audience: 'ALL' | 'SEEKERS' | 'ASTROLOGER', channel: 'IN_APP' | 'EMAIL' | 'PUSH', body }`.
- **Validation Rules**: `title` 3..120; `body` 5..1000; valid enums.
- **Response (`data`)**: `NotificationBroadcast` (`recipientCount`, `status`).
- **Database Operations**: Resolve active target users (`role.code` filter) -> `$transaction` creates `NotificationBroadcast` + batch `Notification` rows (for `IN_APP` or all) + `AdminAuditLog` (`NOTIFICATION_BROADCAST_SENT`) -> enqueue BullMQ `notificationQueue` bulk jobs for `EMAIL`/`PUSH` delivery.
- **Transactions / Pagination / Filtering**: `$transaction` (chunked `createMany` for large user bases).
- **Rate Limit**: `10 req / 5min`.
- **Error Codes**: `400 VALIDATION_ERROR`, `403 FORBIDDEN_ROLE`.
- **Acceptance Criteria**: Targeted users see the broadcast in `GET /users/me/notifications`.
- **Required Tests**: Audience filtering (`SEEKERS` vs `ASTROLOGER` vs `ALL`) + BullMQ enqueue test.

#### 35. `GET /api/v1/admin/audit-logs`
- **Implementation Status**: `NOT_IMPLEMENTED`.
- **Business Purpose**: Paginated and searchable immutable `AdminAuditLog` explorer for `/audit-logs`.
- **Auth & RBAC**: `ADMIN`.
- **Resource Ownership & Idempotency**: Admin-global read across immutable `AdminAuditLog`; safe/idempotent `GET`.
- **Shared TypeScript Types & Zod Validation**: `adminAuditLogQuerySchema` in `@astrodev/validations`; `ApiPaginationMeta`, `AdminAuditLogFilter`, and `AdminAuditLogListResponse` in `@astrodev/types`.
- **Query Params**: `page?`, `limit?`, `search?`, `entityType?`, `action?`, `actorId?`.
- **Response (`data` + `meta`)**: Paginated `AdminAuditLog[]` with `actor: { id, fullName, email }`.
- **Validation Rules**: `adminAuditLogQuerySchema`.
- **Database Operations**: `prisma.adminAuditLog.findMany` + `count`.
- **Transactions / Pagination / Filtering**: Read-only; paginated & filtered.
- **Rate Limit**: `120 req / 60s`.
- **Error Codes**: `401`, `403 FORBIDDEN_ROLE`.
- **Acceptance Criteria**: Surfaces both `beforeJson` and `afterJson` diffs across all admin mutations.
- **Required Tests**: Search & entityType filtering test.

#### 36. `GET /api/v1/admin/settings`

Implemented. ADMIN only, 60 requests per minute, HTTP `no-store`. Returns the `PlatformSettingSummary` for `global`, including six editable fields, updater ID and timestamps. An idempotent insert initializes an empty database without changing existing values.

#### 37. `PATCH /api/v1/admin/settings`

Implemented. ADMIN only, 20 requests per minute. Send the last observed ISO `updatedAt` as `expectedUpdatedAt` with at least one editable field in `PatchPlatformSettingsRequest`.

```json
{ "expectedUpdatedAt": "2026-12-17T12:00:00.000Z", "maintenanceMode": true, "maintenanceBanner": "Scheduled maintenance" }
```

`patchPlatformSettingsSchema` requires the version and validates changes through `updatePlatformSettingsSchema`. Commission is 0–60%, GST 0–28%, and recharge ₹50–₹5,000, all integers. Both switches require booleans. The trimmed banner allows 300 characters. Unknown fields, including actor IDs, fail with `400 VALIDATION_ERROR`. Both routes enforce session and role checks (401/403).

An exclusive singleton lock serializes writers. Equivalent desired state returns the current record without a second audit or timestamp change. Conflicting stale edits return `409 SETTINGS_CONFLICT`. Successful changes preserve omitted fields, advance the timestamp, set `updatedBy` from the session and insert `PLATFORM_SETTINGS_UPDATED` with before and after snapshots atomically. Redis deletion follows commit. The response contains the saved summary.

Commission applies at new consultation settlement. Historical payouts, settled commissions, contracted rates and earned balances are preserved. GST is stored only. This phase introduces no tax calculation.

#### 38. `GET /api/v1/admin/reports/export`
- **Implementation Status**: `NOT_IMPLEMENTED`.
- **Business Purpose**: Stream full server-side CSV reconciliation report across all matching bookings/payments (fixes 50-row cap in `admin/reports/page.tsx`).
- **Auth & RBAC**: `ADMIN`.
- **Resource Ownership & Idempotency**: Admin-global read-only export; safe/idempotent `GET` with CWE-1236 formula injection escaping.
- **Shared TypeScript Types & Zod Validation**: `exportReportQuerySchema` in `@astrodev/validations`; `AdminReportFilter` in `@astrodev/types`.
- **Query Params**: `from?` (`YYYY-MM-DD`), `to?` (`YYYY-MM-DD`), `type?` (`bookings | payments | refunds`, default `bookings`).
- **Response**: `text/csv` attachment (`Content-Disposition: attachment; filename="astrodev-report-YYYY-MM-DD.csv"`), bypassing `ResponseEnvelopeInterceptor` (or using `@Res()` streaming).
- **Validation Rules**: `exportReportQuerySchema` (valid ISO dates, max 365-day span).
- **Database Operations**: Cursor/batched read over `Booking` / `Payment` / `Refund` with CSV formula-injection escaping (prefix `=`, `+`, `-`, `@` with `'`).
- **Transactions / Pagination / Filtering**: Read-only; date range filter.
- **Rate Limit**: `10 req / 5min`.
- **Error Codes**: `400 VALIDATION_ERROR`, `403 FORBIDDEN_ROLE`.
- **Acceptance Criteria**: Escapes CSV formula injection (`CWE-1236`); exports full filtered dataset.
- **Required Tests**: CSV format & formula-injection escaping unit test.

#### 39. `GET /api/v1/admin/payouts`

Implemented for ADMIN only with `adminPayoutsQuerySchema` and a limit of 120 requests per minute. Optional `status`, `page` and `limit` select newest-first requests, with ID breaking ties. The envelope includes `data` rows with astrologer ID, display name, masked bank label, amount and processing details, plus `meta`. Idempotency keys are omitted.

#### 40. `PATCH /api/v1/admin/payouts/:id`

Implemented for ADMIN only with `updatePayoutStatusSchema` and a limit of 30 requests per minute. The recipient cannot decide their own request. Only PROCESSING requests may change.

- For SETTLED, send `{"status":"SETTLED","gatewayReference":"UTR12345","transferVerified":true}`. The administrator attests that they verified the recipient, amount and completed external transfer against bank records. The reference is trimmed, uppercased and globally unique. The API records the manual transfer and never sends funds.
- For REJECTED, send `{"status":"REJECTED","failureReason":"Destination mismatch"}`. A reason of 3–300 characters is required. Rejection releases the reservation immediately.
- The response contains the updated payout. Each decision locks the astrologer, records actor and time, writes a sanitized audit record and notifies the owner atomically. Identical retries by that actor are harmless. Conflicting terminal decisions, reused references and settlement during a reconciliation hold return 409.

#### 41. `GET /api/v1/admin/pooja-orders`
- **Implementation Status**: `NOT_IMPLEMENTED`.
- **Business Purpose**: List customer Pooja Sankalp orders for Kashi operations & Prasad tracking.
- **Auth & RBAC**: `ADMIN` *(keep under `/admin` for operations portal oversight)*.
- **Resource Ownership & Idempotency**: Admin-global read across `PoojaOrder`; safe/idempotent `GET`.
- **Shared TypeScript Types & Zod Validation**: `AdminPoojaOrderFilterQuery` and `PoojaOrderItem` in `@astrodev/types`; `adminPoojaOrdersQuerySchema` / `paginationSchema` in `@astrodev/validations`.
- **Query Params**: `page?`, `limit?`, `status?` (`CONFIRMED | STREAM_SCHEDULED | COMPLETED | CANCELLED`), `search?`.
- **Response (`data` + `meta`)**: Paginated `PoojaOrder[]` with `user` and `service`.
- **Validation Rules**: `paginationSchema`.
- **Database Operations**: `prisma.poojaOrder.findMany` + `count`.
- **Transactions / Pagination / Filtering**: Read-only; paginated & filtered.
- **Rate Limit**: `120 req / 60s`.
- **Error Codes**: `401`, `403 FORBIDDEN_ROLE`.
- **Acceptance Criteria**: Displays Sankalp name, Gotra, preferred Muhurat date, and delivery notes.
- **Required Tests**: Filter & pagination test.

#### 42. `PATCH /api/v1/admin/pooja-orders/:id`
- **Implementation Status**: `NOT_IMPLEMENTED` (`PoojaOrder.livestreamUrl`, `prasadTrackingId`, and `deliveryAddress` added locally in Phase 2A.1 `schema.prisma`; endpoint missing).
- **Business Purpose**: Update Pooja ritual status, attach 1080p Sankalp livestream URL, and record Prasad courier tracking ID.
- **Auth & RBAC**: `ADMIN`.
- **Resource Ownership & Idempotency**: Admin RBAC; idempotent state/tracking field update inside `$transaction` + `AdminAuditLog`.
- **Shared TypeScript Types & Zod Validation**: `updatePoojaOrderSchema` in `@astrodev/validations`; `AdminUpdatePoojaOrderRequest` and `PoojaOrderItem` in `@astrodev/types`.
- **Request Params & Body (`updatePoojaOrderSchema`)**: Param `id`; Body `{ status?, livestreamUrl?, prasadTrackingId? }`.
- **Validation Rules**: `livestreamUrl` valid HTTPS URL if supplied; `prasadTrackingId` trimmed 3..100.
- **Response (`data`)**: Updated `PoojaOrder`.
- **Database Operations**: `$transaction`: update `PoojaOrder` -> write `AdminAuditLog` (`POOJA_ORDER_UPDATED`) -> notify customer (`Notification` + email job).
- **Transactions / Pagination / Filtering**: `$transaction`.
- **Rate Limit**: `60 req / 60s`.
- **Error Codes**: `400 VALIDATION_ERROR`, `403 FORBIDDEN_ROLE`, `404 POOJA_ORDER_NOT_FOUND`.
- **Acceptance Criteria**: Customer sees updated livestream link and Prasad tracking ID in `GET /astrology/pooja`.
- **Required Tests**: URL validation + notification test.

---

## 3. Remediation Contracts for Partially Implemented Endpoints (`36` Routes) & Current Differences

The following existing endpoints remain `PARTIALLY_IMPLEMENTED` or `EXTERNAL_PROVIDER_DEPENDENT` and require targeted security, contract, and database-wiring fixes without creating duplicate routes. **Original approved target contracts are preserved below alongside explicit notes on how the current implementation differs:**

| Endpoint | Current Implementation / Contract Diff (`2026-12-14`) | Required Contract / Behavior Fixes | Rate Limit / Security / Shared Types |
|---|---|---|---|
| `POST /api/v1/auth/otp/request` | **Phase 2A.3 security applied**: active-OTP cooldown (`OTP_RESEND_COOLDOWN_SECONDS`), Redis IP+identifier throttling (`5 req / 60s`, 300s block), HMAC hashing, no `devOtpPreview` in `production`. **External blocker remains**: `msg91` lacks DLT `template_id` and email supports Resend only. | Complete live MSG91 (`template_id` DLT) and Resend/SMTP transports when external credentials are configured. | `5 req / 60s` per IP + identifier hash; `requestOtpSchema` (`@astrodev/validations`) |
| `POST /api/v1/auth/otp/verify`, `POST /auth/refresh` & `POST /auth/logout` | **Phase 2A.3 completed**: `AuthSessionValidatorService` validates `sessionId`, Redis revocation cache (`auth:revoked:session:<id>`), and authoritative PG `UserSession` + live `User` (`isActive`, `deletedAt`, live `role.code`); `/auth/refresh` performs atomic CAS rotation + lineage (`familyId`) + grace-vs-theft `REUSE_DETECTED` family revocation; `@Public()` `/auth/logout` revokes sessions even on expired access tokens and clears matching cookies; `CsrfOriginGuard` enforces allowed origins & custom header/JSON checks; `apps/web` & `apps/admin` share single-flight refresh + `credentials: 'include'`. | None for core session/token security; monitor Redis connection availability in staging/prod. | Per-route Redis `@Throttle` (`verify`: 10/60s, `login`: 10/60s, `register`: 5/300s, `refresh`: 30/60s, `logout`: 30/60s) |
| `DELETE /api/v1/users/me/birth-profiles/:id` & `PATCH /notifications/:id/read` | `updateMany` returns HTTP `200` `{ deleted: true }` / `{ read: true }` silently even when `count === 0` (missing or unowned ID). | Check `updateMany.count === 0` and throw `404` (`BIRTH_PROFILE_NOT_FOUND` / `NOTIFICATION_NOT_FOUND`) instead of silent `{ deleted: true }` / `{ read: true }`. | Existing `JwtAuthGuard` + `user.sub` ownership |
| `GET /api/v1/users/me/notifications` | The panel reads persisted `readAt`. | Notification history remains limited to 30 rows. | Existing auth |
| `GET /api/v1/users/me/kundli-reports` | Hardcodes `take: 20` and returns full `calculationJson` + `birthSnapshot` blobs per list item. | Add `page`, `limit` pagination; omit heavy `calculationJson` from list response (fetch via `GET /astrology/kundli/:id`). | Existing auth |
| `GET /api/v1/astrologers/:id/slots` | **Phase 2B.1 implemented**: `AvailabilityService` validates query via `astrologerSlotQuerySchema` (`slotMinutes` 15..120), resolves `Asia/Kolkata` calendar date, returns `slots: []` when any `isActive: false` rule disables the day (with 0 active rules), iterates sorted multi-shifts, marks past and full-interval-overlapping `BookingSlot` intervals (`existing.start < requested.end && existing.end > requested.start`) as `available: false`, and returns UTC `slotStartIso` + `labelIst`. | Existing behavior enforced (`PATCH /astrologer-panel/availability` also rejects overlapping shifts via `OVERLAPPING_AVAILABILITY_RULES`). | `120 req / 60s` (`@Public()`) |
| `POST /api/v1/bookings` & `PATCH /bookings/:id/reschedule` & `/cancel` | **Phase 2B.1 implemented**: (1) `resolveOwnedBirthProfileId` verifies `birthProfileId` ownership (`403`/`404`) + preserves inline `birthDetails`; (2) `AvailabilityService` enforces active shifts & `400 ASTROLOGER_UNAVAILABLE`; (3) `assertAstrologerBookable` enforces active/verified astrologer & `400 ASTROLOGER_OFFLINE` for instant calls; (4) persists `Booking.holdPaise` and releases exact persisted hold via `WalletTransactionType.BOOKING_RELEASE` (free trial hold `0`); (5) translates Prisma `P2002` + PostgreSQL SQLSTATE `23P01` (`booking_slots_no_overlap_excl`) to `409 SLOT_ALREADY_BOOKED` on create & reschedule; (6) collision-resistant `bookingCode`. Phase 2C.4A checks maintenance and atomically claims an available trial for instant chat. | Set `expectsFreeTrial` for no-charge offers. | `20 req / 60s`; `createBookingSchema`, `rescheduleBookingSchema`, `cancelBookingSchema` |
| `GET /api/v1/bookings` & `GET /api/v1/wallet/transactions` | **Phase 2B.2 partial**: `GET /wallet/transactions` now validates `walletTransactionsQuerySchema` (`filter`: `ALL \| CREDIT \| DEBIT \| REFUND`, `type`); `GET /bookings` still omits `status` & `search`. | Add `status?` & `search?` filters on `GET /bookings` (`Phase 2C`). | Existing auth |
| `POST /api/v1/payments/recharge/initiate` & `/verify` | **Phase 2B.2 implemented (mocked/sandbox verified; awaiting live Razorpay keys)**: `initiate` enforces `PlatformSetting.minRechargeInr`, validates DB `PromoCode` (`isActive`, `validUntil`, `minAmountPaise`, `maxRedemptions`, per-user duplicate check), persists `Payment.promoCode` + integer `bonusPaise`, and rejects idempotency param drift (`409`); `/verify` verifies HMAC + calls Razorpay `GET /v1/payments/:id` (`captured`, `order_id`, `amount`, `currency`), blocks `gatewayPaymentId` reuse, and emits dev hints ONLY in `sandbox` non-prod mode (`wallet/page.tsx` loads Razorpay Checkout JS SDK in `real` mode). | Verify end-to-end against live Razorpay test/prod keys. | `initiateRechargeSchema`, `verifyPaymentSchema` |
| `POST /api/v1/payments/webhooks/:provider` | **Phase 2B.2 implemented (`razorpay` native)**: verifies raw-body HMAC, rejects unsupported providers (`'stripe'`), parses native Razorpay events (`x-razorpay-event-id`, `event`, `payload.payment.entity`, `payload.refund.entity`), handles `payment.captured`, `payment.failed` (never downgrading `CAPTURED`), `refund.created`, `refund.processed`, and `refund.failed` idempotently. | Verify live Razorpay webhook delivery in staging/prod. | `@Public()` + raw-body HMAC |
| `POST /api/v1/consultations/:id/messages`, `/end`, `/start`, `/pause`, `/resume` | **Phase 2B.3 implemented**: Canonical `session.id` room & lookup (`OR: [{ id }, { bookingId }]`), active-session pause/resume (`pausedAt`, `totalPausedSeconds`), `saveMessage` WS broadcast + `clientMessageId` unique dedup (`@@unique([sessionId, clientMessageId])`) + `REMEDY`/`SYSTEM` role restriction, `endSession` Zod `summaryNote` + atomic settlement (`Astrologer.totalConsultations` +1 once, pause exclusion, 300s free trial + `paidContinuationAuthorizedAt` check, single `session:end` emit). `ConsultationBillingTickerService` uses Redis locks (`tryAcquireLock`) for `session:tick` & low-balance / trial-limit auto-end. *Note*: scheduled start window guard & live RTC A/V client SDK remain separate/P1. | Maintain Redis availability for multi-pod tick coordination; wire WebRTC provider SDK when RTC credentials are configured. | Participant/Admin check + `pauseConsultationSchema`, `resumeConsultationSchema`, `endConsultationSchema`, `postMessageSchema` |
| `POST /api/v1/astrology/kundli` & `GET /kundli/:id/pdf` | Anonymous `POST /astrology/kundli` inserts permanent orphan `KundliReport` (`userId: null`); `/kundli/:id/pdf` is `@Public()` (IDOR on saved user reports) and generates PDFKit stream inline bypassing `ObjectStorageProvider` and `pdfStorageKey`. | Stop inserting permanent orphan `KundliReport` rows for anonymous preview calculations (or set TTL / return ephemeral signed or client-stateless result unless authenticated); persist PDFs via `ObjectStorageProvider` (`pdfStorageKey`); enforce ownership check on `/kundli/:id/pdf` when `report.userId !== null`. | `30 req / 60s` for PDF/Kundli; `birthDetailsSchema` |
| `GET /api/v1/astrology/panchang`, `/horoscope`, `/calculators/:slug`, `/tarot`, `/pooja` | (1) `panchang` uses Varanasi coords & skips `PanchangEntry`; (2) `horoscope` fallback static scores/object `transitContext`; (3) `calculators/:slug` ignores `:slug`; (4) `tarot` draws 5 cards; (5) **Phase 2B.2 fixed `POST /pooja`**: persists & enforces `PoojaOrder.idempotencyKey`, rejects param mismatch (`409`), aligns `navagraha-shanti-pooja` fallback price (`310000`). **Remaining**: `GET /astrology/pooja` history route. | Complete `panchang`, `horoscope`, `calculators/:slug`, `tarot`, and `GET /astrology/pooja` in Phase 2C. | `60 req / 60s`; `poojaOrderSchema` (`idempotencyKey` required) |
| `GET /api/v1/reviews` & `POST /api/v1/reviews` | Implemented in Phase 2C.2 | See public reviews and customer eligibility above for the booking requirement, moderation policy and analytics. | `5 req / 10min` on POST |
| Panel presence, availability and remedies | Linked profile required. All three use strict shared Zod inputs. Remedies require an assigned session and booking. | Implemented in Phase 2C.3 | ASTROLOGER or ADMIN |
| `GET /api/v1/admin/analytics`, `/customers`, `/bookings`, `/payments`, `POST /refunds`, `POST /services`, `PATCH /services/:id/toggle` | `/bookings` & `/payments` capped at `take: 50` without pagination/filters; `/customers` lacks `search`/`status`; `/analytics` omits chart time-series, format mix, active sessions, open tickets; `/services` mutations skip Redis invalidation; `POST /admin/refunds` skips external gateway refund (`Refund.refundTarget` / `Refund.idempotencyKey` schema fields unwired); audit logs miss `beforeJson` & `ipAddress`. | Add pagination + filters on `/customers`, `/bookings`, `/payments`; return 7-day & 6-month revenue series + format mix + open tickets + active sessions in `/analytics`; invalidate Redis `services:list:*` on `/services` mutations; wire gateway refund option (`RefundTarget`) + `Refund.idempotencyKey` in `POST /admin/refunds`; record `beforeJson` and `ipAddress` in all `AdminAuditLog` entries. | `ADMIN` role (`@Roles(UserRole.ADMIN)`) |
