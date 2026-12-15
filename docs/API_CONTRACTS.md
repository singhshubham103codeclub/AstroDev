# AstroDev — Proposed & Remediation API Contracts

> **Last Verified**: `2026-12-15` | **Base URL**: `/api/v1` | **WebSocket Namespace**: `/consultations`
> All endpoints must conform to `ResponseEnvelopeInterceptor` (`{ success: true, data, meta?, timestamp }`) and `GlobalExceptionFilter` (`{ success: false, error: { code, message, details? }, timestamp }`), validated via `ZodValidationPipe` with shared schemas in `packages/validations` and shared interfaces/enums in `packages/types`.
> **Synchronization Summary (`2026-12-15`)**: **`5 / 42`** new operational REST contracts and **`2 / 2`** new WS events (`session:tick`, `session:end`, plus `session:authorize_paid` & `session:remedies`) are implemented (`61` total REST endpoints across 11 modules, `37` missing remaining). Phase 2A.1–2B.3 implementations are in place; live A/V media streaming remains awaiting RTC provider credentials & client WebRTC SDK (`call/page.tsx` explicitly displays unconfigured status). Phase `2C` endpoints remain scheduled.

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
- **Remaining Route Throttles**: Per-route `@Throttle` additions for non-auth endpoints (`/astrology/kundli`, `/support/tickets`, `/reviews`, etc.) remain scoped to Phases 2B–2C as those endpoints are wired.

---

## 1.5 Implemented Core Contracts Summary (`56` Existing REST + `4` WS Handlers)

For full request/response contracts of the `56` already-implemented REST routes (`14` Fully Implemented, `36` Partially Implemented, `2` Implemented Not Connected, `4` External Provider Dependent) and `4` implemented WebSocket handlers, see **[API.md](./API.md)** and **[API_INVENTORY.md](./API_INVENTORY.md)**. Contract deviations and required remediations for partially implemented routes are documented in **Section 3** below without rewriting original requirements.

---

## 2. Missing REST API Contracts (42 Endpoints)

### 2.1 Platform Configuration (`PlatformController`)

#### 1. `GET /api/v1/platform/config`
- **Implementation Status**: `NOT_IMPLEMENTED` (Backbone models `PlatformSetting` (`id = 'global'`) and `PromoCode` + seed data verified in Phase 2A.1, and `PlatformConfigResponse` added in `@astrodev/types`; controller/service route not implemented yet).
- **Business Purpose**: Expose public runtime configuration (maintenance banner, free-trial eligibility flag, minimum recharge threshold, active recharge packs & promo rules) so `apps/web` stays synchronized with Admin Settings without reading `localStorage`.
- **Auth & RBAC**: `@Public()` (public read).
- **Resource Ownership & Idempotency**: Public singleton read (`id = 'global'`); safe/idempotent `GET`.
- **Shared TypeScript Types & Zod Validation**: `PlatformConfigResponse` exported in `@astrodev/types`; no input Zod schema needed.
- **Request**: None.
- **Response (`data`)**:
  ```json
  {
    "maintenanceMode": false,
    "maintenanceBanner": "",
    "freeTrialEnabled": true,
    "minRechargeInr": 199,
    "rechargePacks": [
      { "amountInr": 99, "bonusPaise": 1000, "tag": "Quick Intro", "featured": false },
      { "amountInr": 199, "bonusPaise": 3000, "tag": "10 mins chat", "featured": false },
      { "amountInr": 499, "bonusPaise": 15000, "tag": "Most Popular", "featured": true }
    ],
    "activePromos": [
      { "code": "WELCOME100", "minAmountPaise": 20000, "description": "100% Extra Credits up to ₹200" },
      { "code": "VEDIC150", "minAmountPaise": 49900, "description": "Flat +₹150 on ₹499+" }
    ]
  }
  ```
- **Validation**: None.
- **Database Operations**: Read `PlatformSetting` (`id = 'global'`) + active `PromoCode[]`; cached in Redis (`platform:config`, TTL 60s).
- **Transactions / Pagination / Filtering**: Read-only; no pagination.
- **Rate Limit**: `120 req / 60s`.
- **Error Codes**: `500 INTERNAL_ERROR` (safe defaults returned if table not seeded yet).
- **Acceptance Criteria**: Reflects `PATCH /admin/settings` updates within 1s via Redis key invalidation.
- **Required Tests**: Unit + integration test verifying public access and Redis cache invalidation on settings update.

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
- **Implementation Status**: `NOT_IMPLEMENTED` (`SupportTicket` model, `TicketStatus` enum, `SupportTicketItem`, and `createSupportTicketSchema` are ready; controller/service not implemented yet).
- **Business Purpose**: Create a persisted customer support ticket from `/help` (replaces `astrodev_support_tickets` `localStorage` mock).
- **Auth & RBAC**: `@Public()` with optional JWT attachment (if authenticated, attaches `userId: user.sub`; if guest, `userId: null`).
- **Resource Ownership & Idempotency**: Links optional `bookingRef -> bookingId` only when owned by authenticated `user.sub`; rate-limited (`5 req / 10min`) with collision-free `TKT-...` code generation.
- **Shared TypeScript Types & Zod Validation**: `TicketStatus`, `CreateSupportTicketRequest`, and `SupportTicketItem` in `@astrodev/types`; `createSupportTicketSchema` in `@astrodev/validations`.
- **Request Body (`createSupportTicketSchema`)**:
  ```json
  {
    "fullName": "Rahul Verma",
    "mobile": "+919876543210",
    "category": "Wallet & Refunds",
    "bookingRef": "AST-2026-8839",
    "message": "Need clarification on promo bonus hold."
  }
  ```
- **Validation Rules**: `fullName` string 2..100; `mobile` matching `phoneSchema` (or trimmed 10-16 chars); `category` enum/string 2..60; `bookingRef` optional trimmed string max 40; `message` trimmed string 8..2000.
- **Response (`data`)**: `{ id, ticketCode, fullName, mobile, category, bookingRef, message, status: "OPEN", createdAt }`.
- **Database Operations**: Transaction: optionally resolve `bookingRef` -> `bookingId` (only link if owned by `userId` when authenticated), create `SupportTicket` with collision-free `TKT-...` code, create `Notification` if `userId` present, enqueue BullMQ notification email to support desk.
- **Transactions / Pagination / Filtering**: `$transaction`; N/A.
- **Rate Limit**: `5 req / 10min` per IP to prevent ticket spam.
- **Error Codes**: `400 VALIDATION_ERROR`, `429 TOO_MANY_REQUESTS`.
- **Acceptance Criteria**: Ticket visible immediately in Admin `/tickets` and customer `/help` ticket history.
- **Required Tests**: Integration test for authenticated & guest submission, rate limiting, and XSS/length validation.

#### 6. `GET /api/v1/support/tickets`
- **Implementation Status**: `NOT_IMPLEMENTED` (`SupportTicket` model added locally in Phase 2A.1 `schema.prisma`; endpoint not implemented).
- **Business Purpose**: List support tickets submitted by the authenticated customer.
- **Auth & RBAC**: Authenticated (`JwtAuthGuard`).
- **Resource Ownership & Idempotency**: Strictly owner-scoped (`where: { userId: user.sub }`); safe/idempotent `GET`.
- **Shared TypeScript Types & Zod Validation**: `supportTicketQuerySchema` / `supportTicketFilterSchema` in `@astrodev/validations` and `TicketStatus` / `SupportTicketListResponse` in `@astrodev/types`.
- **Query Params**: `page?` (default 1), `limit?` (default 20), `status?` (`OPEN | IN_PROGRESS | RESOLVED`).
- **Response (`data` + `meta`)**: Array of `SupportTicket` items (including `adminReply`, `resolvedAt`).
- **Validation Rules**: `supportTicketQuerySchema`.
- **Database Operations**: `prisma.supportTicket.findMany({ where: { userId: user.sub, ... }, orderBy: { createdAt: 'desc' } })`.
- **Transactions / Pagination / Filtering**: Read-only; paginated; filter by `status`.
- **Rate Limit**: `60 req / 60s`.
- **Error Codes**: `401 AUTH_REQUIRED`.
- **Acceptance Criteria**: Strictly scoped to `userId === user.sub`; shows `adminReply` once Admin responds.
- **Required Tests**: Integration test verifying cross-user isolation.

#### 7. `GET /api/v1/admin/tickets`
- **Implementation Status**: `NOT_IMPLEMENTED`.
- **Business Purpose**: List and filter all customer support tickets in Admin Desk (`/tickets`).
- **Auth & RBAC**: `ADMIN`.
- **Resource Ownership & Idempotency**: Admin-global read across all tickets (`@Roles(UserRole.ADMIN)`); safe/idempotent `GET`.
- **Shared TypeScript Types & Zod Validation**: `adminTicketFilterSchema` in `@astrodev/validations` and `TicketStatus` / `AdminSupportTicketItem` in `@astrodev/types`.
- **Query Params**: `page?`, `limit?`, `status?` (`OPEN | IN_PROGRESS | RESOLVED`), `category?`, `search?`.
- **Response (`data` + `meta`)**: Paginated `SupportTicket[]` with linked `user?: { id, fullName, email }`.
- **Validation Rules**: `adminTicketFilterSchema`.
- **Database Operations**: `prisma.supportTicket.findMany` + `count` with `status` and `OR` search on `ticketCode`, `fullName`, `mobile`, `bookingRef`.
- **Transactions / Pagination / Filtering**: Read-only; paginated & filtered.
- **Rate Limit**: `120 req / 60s`.
- **Error Codes**: `401 AUTH_REQUIRED`, `403 FORBIDDEN_ROLE`.
- **Acceptance Criteria**: Supports tab counts (`OPEN`, `IN_PROGRESS`, `RESOLVED`) and search.
- **Required Tests**: RBAC + search/filter integration test.

#### 8. `PATCH /api/v1/admin/tickets/:id`
- **Implementation Status**: `NOT_IMPLEMENTED`.
- **Business Purpose**: Update support ticket status, post official reply, notify customer, and log admin action.
- **Auth & RBAC**: `ADMIN`.
- **Resource Ownership & Idempotency**: Admin RBAC (`@Roles(UserRole.ADMIN)`); state update inside `$transaction` with immutable `AdminAuditLog` diff.
- **Shared TypeScript Types & Zod Validation**: `updateSupportTicketSchema` in `@astrodev/validations` and `AdminUpdateSupportTicketRequest` in `@astrodev/types`.
- **Request Params & Body (`updateSupportTicketSchema`)**: Param `id`; Body `{ status: 'OPEN' | 'IN_PROGRESS' | 'RESOLVED', adminReply?: string }`.
- **Validation Rules**: `adminReply` max 2000 chars; required when transitioning to `RESOLVED` (min 3 chars).
- **Response (`data`)**: Updated `SupportTicket`.
- **Database Operations**: Inside `$transaction`: fetch existing ticket (`404` if missing), update `status`, `adminReply`, `resolvedBy`, `resolvedAt`, create `AdminAuditLog` (`SUPPORT_TICKET_UPDATED`, `beforeJson`, `afterJson`, `ipAddress`), and if `ticket.userId` exists create `Notification` + enqueue email job.
- **Transactions / Pagination / Filtering**: `$transaction`; N/A.
- **Rate Limit**: `60 req / 60s`.
- **Error Codes**: `400 VALIDATION_ERROR`, `403 FORBIDDEN_ROLE`, `404 TICKET_NOT_FOUND`.
- **Acceptance Criteria**: Customer sees updated status and reply; audit log records before/after diff.
- **Required Tests**: Transaction + audit log + notification test.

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

#### 16. `GET /api/v1/astrologer-panel/bookings`
- **Implementation Status**: `NOT_IMPLEMENTED`.
- **Business Purpose**: Paginated, searchable, filterable booking queue for Acharya Console (removes 30-item cap in `overview`).
- **Auth & RBAC**: `ASTROLOGER`, `ADMIN`.
- **Resource Ownership & Idempotency**: Scoped to resolved `astrologer.id` via `user.sub`; safe/idempotent `GET`.
- **Shared TypeScript Types & Zod Validation**: `astrologerQueueQuerySchema` in `@astrodev/validations` and `BookingStatus`, `ConsultationFormat`, and `AstrologerBookingListResponse` in `@astrodev/types`.
- **Query Params**: `page?` (1), `limit?` (10), `statusGroup?` (`ALL | UPCOMING_LIVE | COMPLETED | CANCELLED`), `format?` (`CHAT | AUDIO | VIDEO`), `search?`.
- **Response (`data` + `meta`)**: Paginated `Booking[]` with `user`, `service`, `birthProfile`, `session`.
- **Validation Rules**: `astrologerQueueQuerySchema`.
- **Database Operations**: `prisma.booking.findMany` + `count` scoped to resolved `astrologer.id`.
- **Transactions / Pagination / Filtering**: Read-only; paginated & filtered.
- **Rate Limit**: `120 req / 60s`.
- **Error Codes**: `401`, `403 FORBIDDEN_ROLE`.
- **Acceptance Criteria**: Matches all tab, format, search, and pagination controls in `astrologer-panel/page.tsx`.
- **Required Tests**: Filter & pagination integration test.

#### 17. `PATCH /api/v1/astrologer-panel/profile`
- **Implementation Status**: `NOT_IMPLEMENTED`.
- **Business Purpose**: Persist Acharya profile fields and per-minute consultation rates (replaces `astrodev_mock_astrologer_profile`).
- **Auth & RBAC**: `ASTROLOGER`, `ADMIN`.
- **Resource Ownership & Idempotency**: Resolved `astrologer.id` (`where: { userId: user.sub }` — tighten fallback for non-primary astrologers); idempotent `PATCH` field update.
- **Shared TypeScript Types & Zod Validation**: `updateAstrologerProfileSchema` in `@astrodev/validations` and `AstrologerProfileUpdateRequest` / `AstrologerProfileSummary` in `@astrodev/types`.
- **Request Body (`updateAstrologerProfileSchema`)**:
  ```json
  {
    "displayName": "Acharya Dev Sharma",
    "title": "Jyotish Acharya • Kashi Vidvat Parishad Lineage",
    "lineage": "Traditional Varanasi Vedic Jyotish & Navamsha Specialist",
    "bio": "...",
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
- **Database Operations**: `$transaction`: update `Astrologer` -> also sync `ratePerMinPaise` / `pricePaise` on linked consultation `Service` rows (or keep `Astrologer` rates canonical) -> invalidate Redis cache (`astrologer:primary`, `services:list:*`).
- **Transactions / Pagination / Filtering**: `$transaction`.
- **Rate Limit**: `20 req / 60s`.
- **Error Codes**: `400 VALIDATION_ERROR`, `403 FORBIDDEN_ROLE`, `404 ASTROLOGER_NOT_FOUND`.
- **Acceptance Criteria**: Public `/astrologer`, `/book`, and landing hero immediately show updated bio and rates.
- **Required Tests**: Validation + DB persistence + cache invalidation test.

#### 18. `PATCH /api/v1/astrologer-panel/bookings/:id/status`
- **Implementation Status**: `NOT_IMPLEMENTED`.
- **Business Purpose**: Allow Acharya to mark a confirmed/live booking `IN_PROGRESS`, `COMPLETED`, or `NO_SHOW` (replaces `astrodev_mock_astrologer_booking_statuses`).
- **Auth & RBAC**: `ASTROLOGER`, `ADMIN`.
- **Resource Ownership & Idempotency**: Must assert `booking.astrologerId === astrologer.id`; conditional transition guards repeat settlement or duplicate hold release.
- **Shared TypeScript Types & Zod Validation**: `BookingStatus` and `AstrologerBookingStatusUpdateRequest` in `@astrodev/types`; `astrologerUpdateBookingStatusSchema` in `@astrodev/validations`.
- **Request Params & Body (`astrologerUpdateBookingStatusSchema`)**: Param `id`; Body `{ status: 'IN_PROGRESS' | 'COMPLETED' | 'NO_SHOW', reason?: string }`.
- **Validation Rules**: Cannot transition from `CANCELLED` or `COMPLETED`; `reason` max 300.
- **Response (`data`)**: Updated `Booking` + `session`.
- **Database Operations**: Verify `booking.astrologerId === astrologer.id`; if transitioning to `COMPLETED` and session isn't closed, delegate to `ConsultationsService.endSession` inside transaction; if `NO_SHOW`, release `BookingSlot`, release `Wallet` hold (`releaseHoldInTx`), update `ConsultationSession` -> `CANCELLED`, record `BookingStatusHistory`, notify user.
- **Transactions / Pagination / Filtering**: `$transaction`.
- **Rate Limit**: `60 req / 60s`.
- **Error Codes**: `400 INVALID_STATUS_TRANSITION`, `403 FORBIDDEN`, `404 BOOKING_NOT_FOUND`.
- **Acceptance Criteria**: Releasing a `NO_SHOW` booking unlocks wallet hold and frees the booking slot atomically.
- **Required Tests**: `COMPLETED` settlement vs `NO_SHOW` hold-release test + ownership test.

#### 19. `GET /api/v1/astrologer-panel/payouts`
- **Implementation Status**: `NOT_IMPLEMENTED` (`AstrologerPayout` model & `PayoutStatus` enum added locally in Phase 2A.1 `schema.prisma`; endpoint & `PayoutStatus` shared export missing).
- **Business Purpose**: Retrieve Acharya's payout settlement request history and current withdrawable balance.
- **Auth & RBAC**: `ASTROLOGER`, `ADMIN`.
- **Resource Ownership & Idempotency**: Scoped to resolved `astrologer.id`; safe/idempotent `GET`.
- **Shared TypeScript Types & Zod Validation**: `PayoutStatus` and `AstrologerPayoutHistoryResponse` in `@astrodev/types`; `astrologerPayoutQuerySchema` / `paginationSchema` in `@astrodev/validations`.
- **Query Params**: `page?`, `limit?`, `status?` (`PROCESSING | SETTLED | REJECTED`).
- **Response (`data` + `meta`)**: `{ summary: { totalEarnedPaise, platformCommissionPaise, totalRequestedOrSettledPaise, availableForPayoutPaise }, items: AstrologerPayout[], meta }`.
- **Validation Rules**: `paginationSchema`.
- **Database Operations**: Aggregate completed sessions (`totalChargedPaise`), subtract commission (`PlatformSetting.platformCommissionPercent`) and non-rejected `AstrologerPayout` sum, query `AstrologerPayout[]`.
- **Transactions / Pagination / Filtering**: Read-only; paginated & status filter.
- **Rate Limit**: `60 req / 60s`.
- **Error Codes**: `401`, `403 FORBIDDEN_ROLE`.
- **Acceptance Criteria**: Prevents requesting payouts exceeding net earned balance.
- **Required Tests**: Balance computation & pagination test.

#### 20. `POST /api/v1/astrologer-panel/payouts`
- **Implementation Status**: `NOT_IMPLEMENTED` (`AstrologerPayout.idempotencyKey` added locally in Phase 2A.1 `schema.prisma`; endpoint not implemented).
- **Business Purpose**: Create a persisted payout settlement request (replaces `astrodev_astrologer_payout_requests`).
- **Auth & RBAC**: `ASTROLOGER`, `ADMIN`.
- **Resource Ownership & Idempotency**: Scoped to caller's `astrologer.id` with row/advisory lock against earnings overdraw; idempotent when `idempotencyKey` supplied.
- **Shared TypeScript Types & Zod Validation**: `createPayoutRequestSchema` in `@astrodev/validations`; `PayoutStatus`, `AstrologerPayoutRequest`, and `AstrologerPayoutItem` in `@astrodev/types`.
- **Request Body (`createPayoutRequestSchema`)**: `{ amountPaise: number, bankLabel: string, idempotencyKey?: string }`.
- **Validation Rules**: `amountPaise` int `>= 50000` (₹500 min); `bankLabel` string 4..160.
- **Response (`data`)**: `AstrologerPayout` (`status: 'PROCESSING'`).
- **Database Operations**: `$transaction` with advisory/row lock on `Astrologer`: check idempotency -> calculate `availableForPayoutPaise` -> reject `400 INSUFFICIENT_EARNINGS_BALANCE` if `amountPaise > availableForPayoutPaise` -> create `AstrologerPayout` -> notify Admin.
- **Transactions / Pagination / Filtering**: `$transaction`.
- **Rate Limit**: `10 req / 60s`.
- **Error Codes**: `400 VALIDATION_ERROR`, `400 INSUFFICIENT_EARNINGS_BALANCE`, `403 FORBIDDEN_ROLE`.
- **Acceptance Criteria**: Concurrent payout requests cannot overdraw astrologer's available earnings.
- **Required Tests**: Concurrency overdraw test + min ₹500 validation test.

---

### 2.8 Admin Operations Portal (`AdminController`)

#### 21. `PATCH /api/v1/admin/customers/:id/status`
- **Implementation Status**: `NOT_IMPLEMENTED`.
- **Business Purpose**: Suspend or reactivate a customer account (replaces `astrodev_admin_customer_status_overrides`).
- **Auth & RBAC**: `ADMIN`.
- **Resource Ownership & Idempotency**: Admin governance across customer `User` rows (blocks self-suspension); state-setting `PATCH`.
- **Shared TypeScript Types & Zod Validation**: `updateCustomerStatusSchema` in `@astrodev/validations`; `AdminCustomerStatusUpdateRequest` and `AdminCustomerSummary` in `@astrodev/types`.
- **Request Params & Body (`updateCustomerStatusSchema`)**: Param `id`; Body `{ isActive: boolean, reason?: string }`.
- **Validation Rules**: Prevent admin from suspending their own `admin.sub` account (`400 CANNOT_SUSPEND_SELF`).
- **Response (`data`)**: Safe `User` summary (`passwordHash` omitted).
- **Database Operations**: `$transaction`: verify user exists -> update `User.isActive` -> if `isActive === false`, revoke all active `UserSession` rows (`revokedAt = now`) and add `userId` to Redis revocation key (15m TTL so `JwtAuthGuard` immediately rejects existing tokens) -> write `AdminAuditLog` (`CUSTOMER_ACTIVATED` / `CUSTOMER_SUSPENDED`, `beforeJson`, `afterJson`, `ipAddress`).
- **Transactions / Pagination / Filtering**: `$transaction`.
- **Rate Limit**: `30 req / 60s`.
- **Error Codes**: `400 CANNOT_SUSPEND_SELF`, `403 FORBIDDEN_ROLE`, `404 USER_NOT_FOUND`.
- **Acceptance Criteria**: Suspended user's subsequent API/WS requests immediately fail `401 ACCOUNT_DISABLED`.
- **Required Tests**: Session revocation + Redis immediate-block integration test.

#### 22. `PATCH /api/v1/admin/astrologers/:id`
- **Implementation Status**: `NOT_IMPLEMENTED` (`Astrologer.verifiedStatus` & `AstrologerVerificationStatus` enum added locally in Phase 2A.1 `schema.prisma`; endpoint & shared enum export missing).
- **Business Purpose**: Admin override of astrologer online presence, verification status, bio, and tariffs (replaces `astrodev_admin_astrologer_override`).
- **Auth & RBAC**: `ADMIN`.
- **Resource Ownership & Idempotency**: Admin-only mutation on `Astrologer`; idempotent field update.
- **Shared TypeScript Types & Zod Validation**: `AstrologerVerificationStatus` and `AdminAstrologerUpdateRequest` in `@astrodev/types`; `adminUpdateAstrologerSchema` in `@astrodev/validations`.
- **Request Params & Body (`adminUpdateAstrologerSchema`)**: Param `id` (supports CUID or `'primary'` / slug); Body partial of `{ displayName, title, lineage, bio, experienceYears, languages, specializations, chatRatePaisePerMin, audioRatePaisePerMin, videoRatePaisePerMin, isOnline, verifiedStatus }`.
- **Validation Rules**: Same bounds as `updateAstrologerProfileSchema`; `verifiedStatus` `'VERIFIED' | 'REVIEW'`.
- **Response (`data`)**: Updated `Astrologer`.
- **Database Operations**: `$transaction`: fetch before snapshot -> update `Astrologer` -> invalidate Redis cache -> write `AdminAuditLog` (`ASTROLOGER_UPDATED`).
- **Transactions / Pagination / Filtering**: `$transaction`.
- **Rate Limit**: `30 req / 60s`.
- **Error Codes**: `400 VALIDATION_ERROR`, `403 FORBIDDEN_ROLE`, `404 ASTROLOGER_NOT_FOUND`.
- **Acceptance Criteria**: Changes reflect in `GET /astrologers/primary` and `astrologer-panel`.
- **Required Tests**: Audit diff + DB persistence test.

#### 23. `GET /api/v1/admin/services`
- **Implementation Status**: `NOT_IMPLEMENTED`.
- **Business Purpose**: List ALL catalog services (including `isActive: false`) so disabled services stay visible and re-enableable in Admin `/services`.
- **Auth & RBAC**: `ADMIN`.
- **Resource Ownership & Idempotency**: Admin-only read; safe/idempotent `GET`.
- **Shared TypeScript Types & Zod Validation**: `ServiceCategory` and `AdminServicesFilterQuery` in `@astrodev/types`; `adminServicesQuerySchema` in `@astrodev/validations`.
- **Query Params**: `category?`, `isActive?`, `search?`, `page?`, `limit?`.
- **Response (`data` + `meta`)**: Paginated `Service[]` (`deletedAt: null`).
- **Validation Rules**: `adminServicesQuerySchema`.
- **Database Operations**: `prisma.service.findMany({ where: { deletedAt: null, ... }, orderBy: { createdAt: 'desc' } })`.
- **Transactions / Pagination / Filtering**: Read-only; paginated & filtered.
- **Rate Limit**: `120 req / 60s`.
- **Error Codes**: `401`, `403 FORBIDDEN_ROLE`.
- **Acceptance Criteria**: Toggling a service off in `/services` retains it in the Admin table as `DISABLED`.
- **Required Tests**: Disabled-service visibility integration test.

#### 24. `PATCH /api/v1/admin/bookings/:id/status`
- **Implementation Status**: `NOT_IMPLEMENTED`.
- **Business Purpose**: Transition booking status from Admin `/bookings` with slot/hold cleanup (replaces `astrodev_admin_booking_status_overrides`).
- **Auth & RBAC**: `ADMIN`.
- **Resource Ownership & Idempotency**: Admin RBAC; conditional transition guards duplicate hold releases or settlements.
- **Shared TypeScript Types & Zod Validation**: `BookingStatus` and `AdminBookingStatusUpdateRequest` in `@astrodev/types`; `adminBookingStatusSchema` in `@astrodev/validations`.
- **Request Params & Body (`adminBookingStatusSchema`)**: Param `id`; Body `{ status: BookingStatus, reason: string }`.
- **Validation Rules**: `status` valid `BookingStatus` enum (`CONFIRMED`, `IN_PROGRESS`, `COMPLETED`, `CANCELLED`, `NO_SHOW`); `reason` min 3 max 300.
- **Response (`data`)**: Updated `Booking`.
- **Database Operations**: `$transaction`: validate transition -> if `CANCELLED` or `NO_SHOW`, release `BookingSlot` + `WalletService.releaseHoldInTx` + close `ConsultationSession` -> if `COMPLETED`, delegate to `endSession` -> record `BookingStatusHistory` + `AdminAuditLog` + notify user.
- **Transactions / Pagination / Filtering**: `$transaction`.
- **Rate Limit**: `30 req / 60s`.
- **Error Codes**: `400 INVALID_STATUS_TRANSITION`, `403 FORBIDDEN_ROLE`, `404 BOOKING_NOT_FOUND`.
- **Acceptance Criteria**: Aligns frontend `'LIVE'` label with backend `'IN_PROGRESS'` enum cleanly; never leaves orphan locked funds or locked slots.
- **Required Tests**: Transition matrix + wallet/slot release test.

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
- **Implementation Status**: `NOT_IMPLEMENTED` (`Review.moderationStatus` & `ReviewModerationStatus` enum added locally in Phase 2A.1 `schema.prisma`; admin list endpoint & shared enum export missing).
- **Business Purpose**: List all seeker reviews across `VISIBLE`, `FLAGGED`, and `HIDDEN` states for `/reviews` moderation (public `/reviews` hides non-published reviews).
- **Auth & RBAC**: `ADMIN`.
- **Resource Ownership & Idempotency**: Admin-global read; safe/idempotent `GET`.
- **Shared TypeScript Types & Zod Validation**: `ReviewModerationStatus` and `AdminReviewListResponse` in `@astrodev/types`; `adminReviewsQuerySchema` in `@astrodev/validations`.
- **Query Params**: `page?`, `limit?`, `rating?` (`1..5`), `moderationStatus?` (`VISIBLE | FLAGGED | HIDDEN`).
- **Response (`data` + `meta`)**: `{ summary: { averageRating, totalCount, visibleCount, flaggedOrHiddenCount }, items: Review[], meta }`.
- **Validation Rules**: `adminReviewsQuerySchema`.
- **Database Operations**: `prisma.review.findMany` + `aggregate` + `groupBy`.
- **Transactions / Pagination / Filtering**: Read-only; paginated & filtered.
- **Rate Limit**: `120 req / 60s`.
- **Error Codes**: `401`, `403 FORBIDDEN_ROLE`.
- **Acceptance Criteria**: Hidden reviews remain visible in Admin UI so they can be re-approved.
- **Required Tests**: Hidden review visibility + summary stats test.

#### 32. `PATCH /api/v1/admin/reviews/:id/moderation`
- **Implementation Status**: `NOT_IMPLEMENTED` (`Review.moderationStatus`, `moderatedBy`, `moderatedAt` added locally in Phase 2A.1 `schema.prisma`; moderation route not implemented).
- **Business Purpose**: Approve, flag, or hide a review (replaces `astrodev_admin_review_moderation`).
- **Auth & RBAC**: `ADMIN`.
- **Resource Ownership & Idempotency**: Admin RBAC; idempotent state update + recalculates `Astrologer.ratingAvg` cleanly.
- **Shared TypeScript Types & Zod Validation**: `ReviewModerationStatus` and `AdminModerateReviewRequest` in `@astrodev/types`; `moderateReviewSchema` in `@astrodev/validations`.
- **Request Params & Body (`moderateReviewSchema`)**: Param `id`; Body `{ moderationStatus: 'VISIBLE' | 'FLAGGED' | 'HIDDEN', reason?: string }`.
- **Validation Rules**: Valid enum; `reason` optional max 300.
- **Response (`data`)**: Updated `Review`.
- **Database Operations**: `$transaction`: update `Review.moderationStatus`, `isPublished = (moderationStatus === 'VISIBLE')`, `moderatedBy`, `moderatedAt` -> recalculate `Astrologer.ratingAvg` from `VISIBLE` reviews -> write `AdminAuditLog` (`REVIEW_MODERATED`).
- **Transactions / Pagination / Filtering**: `$transaction`.
- **Rate Limit**: `60 req / 60s`.
- **Error Codes**: `400 VALIDATION_ERROR`, `403 FORBIDDEN_ROLE`, `404 REVIEW_NOT_FOUND`.
- **Acceptance Criteria**: Hidden reviews disappear immediately from public `GET /reviews` and update aggregate rating.
- **Required Tests**: Public visibility toggle & `ratingAvg` recalculation test.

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
- **Implementation Status**: `NOT_IMPLEMENTED` (`PlatformSetting` model with `id = 'global'` seeded locally in Phase 2A.1 `schema.prisma`/`seed.ts`; endpoint missing).
- **Business Purpose**: Fetch persisted global platform governance settings for `/settings`.
- **Auth & RBAC**: `ADMIN`.
- **Resource Ownership & Idempotency**: Global platform config singleton (`id = 'global'`); safe/idempotent `GET` with `upsert` fallback.
- **Shared TypeScript Types & Zod Validation**: `PlatformSettingSummary` in `@astrodev/types`.
- **Request**: None.
- **Response (`data`)**: `PlatformSetting` (`platformCommissionPercent`, `gstPercent`, `minRechargeInr`, `freeTrialEnabled`, `maintenanceBanner`, `maintenanceMode`, `updatedAt`).
- **Validation Rules**: None.
- **Database Operations**: `prisma.platformSetting.upsert({ where: { id: 'global' }, ... })`.
- **Transactions / Pagination / Filtering**: Read/upsert default row.
- **Rate Limit**: `60 req / 60s`.
- **Error Codes**: `401`, `403 FORBIDDEN_ROLE`.
- **Acceptance Criteria**: Always returns valid settings object even on empty DB.
- **Required Tests**: Default initialization test.

#### 37. `PATCH /api/v1/admin/settings`
- **Implementation Status**: `NOT_IMPLEMENTED` (`PlatformSetting` model added locally in Phase 2A.1; endpoint & Redis cache invalidation not implemented).
- **Business Purpose**: Persist platform settings changes, invalidate Redis public config cache, and emit `AdminAuditLog` (replaces `astrodev_admin_platform_settings`).
- **Auth & RBAC**: `ADMIN`.
- **Resource Ownership & Idempotency**: Admin RBAC on global singleton (`id = 'global'`); idempotent `PATCH` inside `$transaction` with audit log diff.
- **Shared TypeScript Types & Zod Validation**: `updatePlatformSettingsSchema` in `@astrodev/validations`; `UpdatePlatformSettingsRequest` and `PlatformSettingSummary` in `@astrodev/types`.
- **Request Body (`updatePlatformSettingsSchema`)**:
  ```json
  {
    "platformCommissionPercent": 20,
    "gstPercent": 18,
    "minRechargeInr": 199,
    "freeTrialEnabled": true,
    "maintenanceBanner": "",
    "maintenanceMode": false
  }
  ```
- **Validation Rules**: `platformCommissionPercent` 0..60; `gstPercent` 0..28; `minRechargeInr` int `50..5000`; `maintenanceBanner` max 300.
- **Response (`data`)**: Updated `PlatformSetting`.
- **Database Operations**: `$transaction`: fetch `before` -> update `PlatformSetting` -> create `AdminAuditLog` (`PLATFORM_SETTINGS_UPDATED`) -> delete Redis key `platform:config`.
- **Transactions / Pagination / Filtering**: `$transaction`.
- **Rate Limit**: `20 req / 60s`.
- **Error Codes**: `400 VALIDATION_ERROR`, `403 FORBIDDEN_ROLE`.
- **Acceptance Criteria**: Immediately governs `POST /payments/recharge/initiate` (`minRechargeInr`), `POST /bookings` (`freeTrialEnabled`), and `GET /platform/config`.
- **Required Tests**: Validation + audit diff + cache invalidation test.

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
- **Implementation Status**: `NOT_IMPLEMENTED` (`AstrologerPayout` model & `PayoutStatus` enum added locally in Phase 2A.1 `schema.prisma`; endpoint missing).
- **Business Purpose**: List all Acharya payout settlement requests for Admin approval/disbursement.
- **Auth & RBAC**: `ADMIN`.
- **Resource Ownership & Idempotency**: Admin-global read across `AstrologerPayout`; safe/idempotent `GET`.
- **Shared TypeScript Types & Zod Validation**: `PayoutStatus` and `AdminPayoutFilterQuery` in `@astrodev/types`; `adminPayoutsQuerySchema` / `paginationSchema` in `@astrodev/validations`.
- **Query Params**: `page?`, `limit?`, `status?` (`PROCESSING | SETTLED | REJECTED`).
- **Response (`data` + `meta`)**: Paginated `AstrologerPayout[]` with `astrologer: { id, displayName }`.
- **Validation Rules**: `paginationSchema`.
- **Database Operations**: `prisma.astrologerPayout.findMany` + `count`.
- **Transactions / Pagination / Filtering**: Read-only; paginated & status filter.
- **Rate Limit**: `120 req / 60s`.
- **Error Codes**: `401`, `403 FORBIDDEN_ROLE`.
- **Acceptance Criteria**: Admin can review pending `PROCESSING` requests.
- **Required Tests**: RBAC + status filter test.

#### 40. `PATCH /api/v1/admin/payouts/:id`
- **Implementation Status**: `NOT_IMPLEMENTED` (`AstrologerPayout` added locally in Phase 2A.1 `schema.prisma`; endpoint missing).
- **Business Purpose**: Mark an Acharya payout request `SETTLED` (with UTR/bank ref) or `REJECTED` (with reason).
- **Auth & RBAC**: `ADMIN`.
- **Resource Ownership & Idempotency**: Admin RBAC; conditional SQL/ORM update `where: { id, status: 'PROCESSING' }` guarantees single settlement transition.
- **Shared TypeScript Types & Zod Validation**: `PayoutStatus` and `AdminUpdatePayoutStatusRequest` in `@astrodev/types`; `updatePayoutStatusSchema` in `@astrodev/validations`.
- **Request Params & Body (`updatePayoutStatusSchema`)**: Param `id`; Body `{ status: 'SETTLED' | 'REJECTED', gatewayReference?: string, failureReason?: string }`.
- **Validation Rules**: `gatewayReference` required if `SETTLED`; `failureReason` required if `REJECTED`.
- **Response (`data`)**: Updated `AstrologerPayout`.
- **Database Operations**: `$transaction`: conditional `updateMany` where `status = 'PROCESSING'` -> emit `AdminAuditLog` (`ASTROLOGER_PAYOUT_UPDATED`) -> notify Acharya.
- **Transactions / Pagination / Filtering**: `$transaction`.
- **Rate Limit**: `30 req / 60s`.
- **Error Codes**: `400 PAYOUT_ALREADY_PROCESSED`, `403 FORBIDDEN_ROLE`, `404 PAYOUT_NOT_FOUND`.
- **Acceptance Criteria**: Cannot double-settle an already settled or rejected payout.
- **Required Tests**: Concurrent settlement guard test.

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
| `GET /api/v1/users/me/notifications` | Hardcodes `take: 30` with no pagination and omits `isRead` boolean expected by `astrologer-panel/page.tsx` (`readAt` only). | Add optional `page`, `limit`, and map computed `isRead: Boolean(readAt)` alongside `readAt` so `astrologer-panel/page.tsx` renders unread badges accurately. | Existing auth |
| `GET /api/v1/users/me/kundli-reports` | Hardcodes `take: 20` and returns full `calculationJson` + `birthSnapshot` blobs per list item. | Add `page`, `limit` pagination; omit heavy `calculationJson` from list response (fetch via `GET /astrology/kundli/:id`). | Existing auth |
| `GET /api/v1/astrologers/:id/slots` | **Phase 2B.1 implemented**: `AvailabilityService` validates query via `astrologerSlotQuerySchema` (`slotMinutes` 15..120), resolves `Asia/Kolkata` calendar date, returns `slots: []` when any `isActive: false` rule disables the day (with 0 active rules), iterates sorted multi-shifts, marks past and full-interval-overlapping `BookingSlot` intervals (`existing.start < requested.end && existing.end > requested.start`) as `available: false`, and returns UTC `slotStartIso` + `labelIst`. | Existing behavior enforced (`PATCH /astrologer-panel/availability` also rejects overlapping shifts via `OVERLAPPING_AVAILABILITY_RULES`). | `120 req / 60s` (`@Public()`) |
| `POST /api/v1/bookings` & `PATCH /bookings/:id/reschedule` & `/cancel` | **Phase 2B.1 implemented**: (1) `resolveOwnedBirthProfileId` verifies `birthProfileId` ownership (`403`/`404`) + preserves inline `birthDetails`; (2) `AvailabilityService` enforces active shifts & `400 ASTROLOGER_UNAVAILABLE`; (3) `assertAstrologerBookable` enforces active/verified astrologer & `400 ASTROLOGER_OFFLINE` for instant calls; (4) persists `Booking.holdPaise` and releases exact persisted hold via `WalletTransactionType.BOOKING_RELEASE` (free trial hold `0`); (5) translates Prisma `P2002` + PostgreSQL SQLSTATE `23P01` (`booking_slots_no_overlap_excl`) to `409 SLOT_ALREADY_BOOKED` on create & reschedule; (6) collision-resistant `bookingCode`. **Remaining**: check `PlatformSetting.freeTrialEnabled` / single-trial eligibility (Phase 2B.2). | Wire `PlatformSetting.freeTrialEnabled` / single-free-trial eligibility in Phase 2B.2. | `20 req / 60s`; `createBookingSchema`, `rescheduleBookingSchema`, `cancelBookingSchema` |
| `GET /api/v1/bookings` & `GET /api/v1/wallet/transactions` | **Phase 2B.2 partial**: `GET /wallet/transactions` now validates `walletTransactionsQuerySchema` (`filter`: `ALL \| CREDIT \| DEBIT \| REFUND`, `type`); `GET /bookings` still omits `status` & `search`. | Add `status?` & `search?` filters on `GET /bookings` (`Phase 2C`). | Existing auth |
| `POST /api/v1/payments/recharge/initiate` & `/verify` | **Phase 2B.2 implemented (mocked/sandbox verified; awaiting live Razorpay keys)**: `initiate` enforces `PlatformSetting.minRechargeInr`, validates DB `PromoCode` (`isActive`, `validUntil`, `minAmountPaise`, `maxRedemptions`, per-user duplicate check), persists `Payment.promoCode` + integer `bonusPaise`, and rejects idempotency param drift (`409`); `/verify` verifies HMAC + calls Razorpay `GET /v1/payments/:id` (`captured`, `order_id`, `amount`, `currency`), blocks `gatewayPaymentId` reuse, and emits dev hints ONLY in `sandbox` non-prod mode (`wallet/page.tsx` loads Razorpay Checkout JS SDK in `real` mode). | Verify end-to-end against live Razorpay test/prod keys. | `initiateRechargeSchema`, `verifyPaymentSchema` |
| `POST /api/v1/payments/webhooks/:provider` | **Phase 2B.2 implemented (`razorpay` native)**: verifies raw-body HMAC, rejects unsupported providers (`'stripe'`), parses native Razorpay events (`x-razorpay-event-id`, `event`, `payload.payment.entity`, `payload.refund.entity`), handles `payment.captured`, `payment.failed` (never downgrading `CAPTURED`), `refund.created`, `refund.processed`, and `refund.failed` idempotently. | Verify live Razorpay webhook delivery in staging/prod. | `@Public()` + raw-body HMAC |
| `POST /api/v1/consultations/:id/messages`, `/end`, `/start`, `/pause`, `/resume` | **Phase 2B.3 implemented**: Canonical `session.id` room & lookup (`OR: [{ id }, { bookingId }]`), active-session pause/resume (`pausedAt`, `totalPausedSeconds`), `saveMessage` WS broadcast + `clientMessageId` unique dedup (`@@unique([sessionId, clientMessageId])`) + `REMEDY`/`SYSTEM` role restriction, `endSession` Zod `summaryNote` + atomic settlement (`Astrologer.totalConsultations` +1 once, pause exclusion, 300s free trial + `paidContinuationAuthorizedAt` check, single `session:end` emit). `ConsultationBillingTickerService` uses Redis locks (`tryAcquireLock`) for `session:tick` & low-balance / trial-limit auto-end. *Note*: scheduled start window guard & live RTC A/V client SDK remain separate/P1. | Maintain Redis availability for multi-pod tick coordination; wire WebRTC provider SDK when RTC credentials are configured. | Participant/Admin check + `pauseConsultationSchema`, `resumeConsultationSchema`, `endConsultationSchema`, `postMessageSchema` |
| `POST /api/v1/astrology/kundli` & `GET /kundli/:id/pdf` | Anonymous `POST /astrology/kundli` inserts permanent orphan `KundliReport` (`userId: null`); `/kundli/:id/pdf` is `@Public()` (IDOR on saved user reports) and generates PDFKit stream inline bypassing `ObjectStorageProvider` and `pdfStorageKey`. | Stop inserting permanent orphan `KundliReport` rows for anonymous preview calculations (or set TTL / return ephemeral signed or client-stateless result unless authenticated); persist PDFs via `ObjectStorageProvider` (`pdfStorageKey`); enforce ownership check on `/kundli/:id/pdf` when `report.userId !== null`. | `30 req / 60s` for PDF/Kundli; `birthDetailsSchema` |
| `GET /api/v1/astrology/panchang`, `/horoscope`, `/calculators/:slug`, `/tarot`, `/pooja` | (1) `panchang` uses Varanasi coords & skips `PanchangEntry`; (2) `horoscope` fallback static scores/object `transitContext`; (3) `calculators/:slug` ignores `:slug`; (4) `tarot` draws 5 cards; (5) **Phase 2B.2 fixed `POST /pooja`**: persists & enforces `PoojaOrder.idempotencyKey`, rejects param mismatch (`409`), aligns `navagraha-shanti-pooja` fallback price (`310000`). **Remaining**: `GET /astrology/pooja` history route. | Complete `panchang`, `horoscope`, `calculators/:slug`, `tarot`, and `GET /astrology/pooja` in Phase 2C. | `60 req / 60s`; `poojaOrderSchema` (`idempotencyKey` required) |
| `GET /api/v1/reviews` & `POST /api/v1/reviews` | `GET /reviews` omits filters (`rating`/`topic`/`format`/`sort`) and histogram summary; `POST /reviews` skips `bookingId` ownership/status checks, hardcodes `isVerified: true, isPublished: true`, and never updates `Astrologer.ratingAvg` (Phase 2A.1 added `@@unique([userId, bookingId])` & `moderationStatus` in schema only). | `GET /reviews`: add `rating`, `topic`, `format`, `sort` filters + rating histogram summary; `POST /reviews`: verify `bookingId` ownership + `COMPLETED` status + handle uniqueness (`409` duplicate), set `isVerified: Boolean(validBooking)`, update `Astrologer.ratingAvg`, enqueue admin alert on 1–2★ ratings. | `5 req / 10min` on POST; `createReviewSchema` |
| `PATCH /api/v1/astrologer-panel/status`, `/availability`, `/sessions/:sessionId/remedies` | **Phase 2B.1 & 2B.3 partial**: `/availability` wired to `updateAvailabilitySchema` + overlap rejection (`2B.1`); `/sessions/:sessionId/remedies` wired to `ZodValidationPipe(prescribeRemediesSchema)` + `resolveAstrologer(user.sub, user.role)` (no non-ADMIN `acharya-dev-sharma` fallback) + `session.astrologerId` ownership check + seeker notification + WS `session:remedies` emit (`2B.3`). `/status` still omits `ZodValidationPipe` (`Phase 2C`). | Wire `ZodValidationPipe(updateAstrologerStatusSchema)` on `PATCH /astrologer-panel/status` in Phase 2C. | `30 req / 60s` + `@Roles(ASTROLOGER, ADMIN)` |
| `GET /api/v1/admin/analytics`, `/customers`, `/bookings`, `/payments`, `POST /refunds`, `POST /services`, `PATCH /services/:id/toggle` | `/bookings` & `/payments` capped at `take: 50` without pagination/filters; `/customers` lacks `search`/`status`; `/analytics` omits chart time-series, format mix, active sessions, open tickets; `/services` mutations skip Redis invalidation; `POST /admin/refunds` skips external gateway refund (`Refund.refundTarget` / `Refund.idempotencyKey` schema fields unwired); audit logs miss `beforeJson` & `ipAddress`. | Add pagination + filters on `/customers`, `/bookings`, `/payments`; return 7-day & 6-month revenue series + format mix + open tickets + active sessions in `/analytics`; invalidate Redis `services:list:*` on `/services` mutations; wire gateway refund option (`RefundTarget`) + `Refund.idempotencyKey` in `POST /admin/refunds`; record `beforeJson` and `ipAddress` in all `AdminAuditLog` entries. | `ADMIN` role (`@Roles(UserRole.ADMIN)`) |
