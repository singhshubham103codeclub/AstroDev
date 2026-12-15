# AstroDev Database Schema & ER Design

Engine: **PostgreSQL 16** via **Prisma ORM** (`apps/api/prisma/schema.prisma`) and SQL migrations (`apps/api/prisma/migrations/`).

> **Git State Notice (`2026-12-11`)**:
> - **Pre-2A.1 Baseline (`bad373d`)**: Contained **26 Prisma models**, 7 enums, and **0 migrations** (`apps/api/prisma/migrations/` did not exist).
> - **Committed Phase 2A.1 (`0940c9a`) + Local TS Fixes**: Contains **33 Prisma models**, **17 enums**, **1 baseline SQL migration** (`20261207180000_init/migration.sql` + `migration_lock.toml`), updated `seed.ts`, and `database.pg.spec.ts` / `schema-migration.spec.ts`.
> - **Verification Status**: `prisma generate`, `prisma validate`, `typecheck`, `lint`, `build`, `schema-migration.spec.ts` (4/4), and GitHub Actions CI initial `migrate deploy` + repeated `db:seed` (`0940c9a`) succeed. **Live PostgreSQL 16 execution** of `database.pg.spec.ts` (`test:db`, 6 tests) is **pending** CI execution (PostgreSQL/Docker unavailable locally; the 3 `tsc` `noUncheckedIndexedAccess` errors in `database.pg.spec.ts` & `schema-migration.spec.ts` are now fixed locally).

---

## 1. Core Architectural Principles

- **Normalized Relational Model**: **33** tables (**26** baseline core platform tables + **7** Phase 2A.1 operational, dossier, promo, and support tables) and **17** PostgreSQL enums.
- **Double-Entry Financial Safety**: Wallet mutations occur alongside `wallet_transactions` ledger rows inside `prisma.$transaction`, enforced at the SQL layer in [`apps/api/prisma/migrations/20261207180000_init/migration.sql`](../apps/api/prisma/migrations/20261207180000_init/migration.sql#L1016-L1023) (not expressible in Prisma DSL, so verified via migration SQL):
  - `wallets_balance_non_negative_check`: `CHECK ("balance_paise" >= 0)`
  - `wallets_locked_non_negative_check`: `CHECK ("locked_paise" >= 0)`
  - `wallets_locked_lte_balance_check`: `CHECK ("locked_paise" <= "balance_paise")`
- **Anti-Double-Booking Concurrency & Exclusion Constraints**:
  - Prisma schema defines `@@unique([astrologerId, slotStartUtc])` on `BookingSlot` (`booking_slots`).
  - Baseline SQL migration ([`migration.sql`](../apps/api/prisma/migrations/20261207180000_init/migration.sql#L990-L1014)) adds `btree_gist`, an `IMMUTABLE STRICT` helper `"astrodev_utc_tstzrange"(TIMESTAMP(3), TIMESTAMP(3))`, and two PostgreSQL table constraints on `booking_slots`:
    - `booking_slots_valid_range_check`: `CHECK ("slot_end_utc" > "slot_start_utc")`
    - `booking_slots_no_overlap_excl`: `EXCLUDE USING gist ("astrologer_id" WITH =, "astrodev_utc_tstzrange"("slot_start_utc", "slot_end_utc") WITH &&) WHERE ("is_reserved" = true)`
  - Under PostgreSQL 16, overlapping reserved `[slot_start_utc, slot_end_utc)` ranges for the same astrologer raise `23P01`, adjacent intervals `[10:00, 10:30)` / `[10:30, 11:00)` are allowed, different astrologers at the same interval are allowed, and released slots (`is_reserved = false`) do not block new reservations.
- **Idempotency & Review Uniqueness**:
  - `@unique` `idempotencyKey` fields exist on `Booking`, `WalletTransaction`, `Payment`, `Refund`, `PoojaOrder`, `DossierOrder`, and `AstrologerPayout` (plus `PaymentWebhookEvent.eventId`).
  - `Review` defines `@@unique([userId, bookingId])` (PostgreSQL treats `NULL` `booking_id` values as distinct, allowing multiple general reviews while blocking duplicate booking reviews).
- **Soft Deletes & Immutable Audit Trail**: `deletedAt` (`deleted_at`) columns on `User`, `Service`, `BirthProfile`, and `Booking`; append-only `AdminAuditLog` (`admin_audit_logs`) and `BookingStatusHistory` (`booking_status_history`).

---

## 2. Schema-to-Application Parity Audit (Phase 2A.1 Gap Notes)

Although the 7 new models, extended columns, and SQL constraints exist in `schema.prisma` and `migration.sql`, application services have **not yet been updated** (pending Phases 2A.2–2C):

| Schema Element | Schema / Migration Status | Current Application Service Status |
|---|---|---|
| `BookingSlot` GiST exclusion & `Wallet` `CHECK` constraints | Present in `20261207180000_init/migration.sql` | Verified on PG 16 (`database.pg.spec.ts` `6/6`); **Phase 2B.1** wired `BookingsService` overlap checks + recursive `23P01` (`booking_slots_no_overlap_excl`) -> `409 SLOT_ALREADY_BOOKED` translation (verified in CI [`49487716184`](https://github.com/singhshubham103codeclub/AstroDev/actions/runs/49487716184) via `booking-safety.pg.spec.ts` `3/3`). |
| `Booking.holdPaise` | Added (`Int @default(0)`) in `schema.prisma` | **Phase 2B.1 implemented**: `BookingsService.createBooking` persists `holdPaise` (`0` for free trial, `ratePerMin * 5` otherwise) and `cancelBooking` releases exact `booking.holdPaise`. |
| `WalletTransactionType.BOOKING_RELEASE` & `DOSSIER_DEBIT` | Added to Prisma enum & `@astrodev/types` | **Phase 2B.1 implemented** `WalletTransactionType.BOOKING_RELEASE` in `WalletService.releaseHoldInTx`; `DOSSIER_DEBIT` endpoint remains in Phase 2C. |
| `ConsultationSession` (`pausedAt`, `totalPausedSeconds`, `freeTrialSeconds`, `isFlagged`, `moderatorNote`) | Added in `schema.prisma` | `ConsultationsService` and `AdminController` do not yet read or update these fields (`/pause`, `/resume`, moderation endpoints pending). |
| `PoojaOrder` (`orderCode`, `idempotencyKey`, `livestreamUrl`, `prasadTrackingId`, `deliveryAddress`) | Added in `schema.prisma` | `AstrologyService.createPoojaOrder` still generates random `crypto.randomUUID()` instead of accepting client `idempotencyKey`. |
| `Review` (`format`, `moderationStatus`, `moderatedBy`, `moderatedAt`, `@@unique([userId, bookingId])`) | Added in `schema.prisma` | `ReviewsController` still omits booking ownership/completion checks, `P2002` handling, `ratingAvg` recalculation, and moderation endpoints. |
| `Refund` (`refundTarget`, `gatewayRefundId`, `idempotencyKey`) | Added in `schema.prisma` | `AdminController.processRefund` still credits internal wallet only and writes `refund_idem_<key>` to `WalletTransaction` rather than `Refund.idempotencyKey`. |
| `Notification.broadcastId` & `NotificationBroadcast` | Added in `schema.prisma` | Broadcast endpoints do not exist yet; `UsersController` does not expose `read-all`. |
| `AutoRechargeConfig`, `SupportTicket`, `AstrologerPayout`, `PlatformSetting`, `DossierOrder`, `PromoCode` | Added in `schema.prisma` (and `PlatformSetting`/`PromoCode` seeded in `seed.ts`) | Backend endpoints & service consumers are **not implemented yet** (`WalletService` still hardcodes `WELCOME100`/`VEDIC150`). |

---

## 3. Entity Relationship Diagram

```mermaid
erDiagram
    roles ||--o{ users : "role_id"
    users ||--o{ user_sessions : "user_id"
    users ||--o{ otp_verifications : "user_id"
    users ||--o| astrologers : "user_id"
    users ||--o| wallets : "user_id"
    users ||--o| auto_recharge_configs : "user_id"
    users ||--o{ wallet_transactions : "user_id"
    users ||--o{ payments : "user_id"
    users ||--o{ refunds : "user_id"
    users ||--o{ birth_profiles : "user_id"
    users ||--o{ kundli_reports : "user_id"
    users ||--o{ bookings : "user_id"
    users ||--o{ tarot_orders : "user_id"
    users ||--o{ pooja_orders : "user_id"
    users ||--o{ dossier_orders : "user_id"
    users ||--o{ reviews : "user_id"
    users ||--o{ notifications : "user_id"
    users ||--o{ notification_broadcasts : "created_by"
    users ||--o{ support_tickets : "user_id"
    users ||--o{ admin_audit_logs : "actor_id"
    users ||--o{ consultation_messages : "sender_id"

    astrologers ||--o{ astrologer_availability : "astrologer_id"
    astrologers ||--o{ booking_slots : "astrologer_id"
    astrologers ||--o{ bookings : "astrologer_id"
    astrologers ||--o{ consultation_sessions : "astrologer_id"
    astrologers ||--o{ astrologer_payouts : "astrologer_id"

    services ||--o{ bookings : "service_id"
    services ||--o{ pooja_orders : "service_id"
    services ||--o{ dossier_orders : "service_id"

    birth_profiles ||--o{ bookings : "birth_profile_id"
    birth_profiles ||--o{ kundli_reports : "birth_profile_id"
    birth_profiles ||--o{ dossier_orders : "birth_profile_id"

    bookings ||--o| booking_slots : "booking_id"
    bookings ||--o{ booking_status_history : "booking_id"
    bookings ||--o| consultation_sessions : "booking_id"
    bookings ||--o{ reviews : "booking_id"
    bookings ||--o{ support_tickets : "booking_id"

    consultation_sessions ||--o{ consultation_messages : "session_id"
    wallets ||--o{ wallet_transactions : "wallet_id"
    payments ||--o{ payment_webhook_events : "payment_id"
    payments ||--o{ refunds : "payment_id"
    notification_broadcasts ||--o{ notifications : "broadcast_id"
```

Standalone lookup/configuration tables (no FKs): `horoscopes`, `panchang_entries`, `platform_settings`, `promo_codes`.

---

## 4. Complete Entity Inventory (All 33 Implemented Prisma Models)

### 4.1 Core & Identity Models (26 Baseline Models)

| # | Prisma Model (`@@map`) | Key Columns & Constraints | Foreign Keys | Key Indexes |
|---|---|---|---|---|
| 1 | `Role` (`roles`) | `id` (PK), `code` (`UserRole` `@unique`), `name`, `permissions` (`Json`) | — | `code` (unique) |
| 2 | `User` (`users`) | `id` (PK), `roleId`, `fullName`, `email` (`@unique`), `phone` (`@unique`), `passwordHash`, `preferredLanguage`, `isPhoneVerified`, `isEmailVerified`, `isFirstChatFreeUsed`, `isActive`, `deletedAt` | `roleId -> roles.id` | `roleId`, `deletedAt` |
| 3 | `UserSession` (`user_sessions`) | `id` (PK), `userId`, `refreshTokenHash` (`@unique`), `userAgent`, `ipAddress`, `expiresAt`, `revokedAt` | `userId -> users.id` (`Cascade`) | `[userId, revokedAt]` |
| 4 | `OtpVerification` (`otp_verifications`) | `id` (PK), `userId?`, `identifier`, `channel`, `codeHash`, `attempts`, `maxAttempts`, `expiresAt`, `consumedAt` | `userId -> users.id` (`SetNull`) | `[identifier, expiresAt]` |
| 5 | `Astrologer` (`astrologers`) | `id` (PK), `userId` (`@unique`), `displayName`, `slug` (`@unique`), `title`, `lineage`, `bio`, `experienceYears`, `languages[]`, `specializations[]`, `chatRatePaisePerMin`, `audioRatePaisePerMin`, `videoRatePaisePerMin`, `ratingAvg`, `totalConsultations`, `isOnline`, `verifiedStatus` (`AstrologerVerificationStatus`) | `userId -> users.id` | `[verifiedStatus, isOnline]` |
| 6 | `AstrologerAvailability` (`astrologer_availability`) | `id` (PK), `astrologerId`, `dayOfWeek` (`0..6`), `startTimeIst`, `endTimeIst`, `slotMinutes`, `isActive` | `astrologerId -> astrologers.id` (`Cascade`) | `@@unique([astrologerId, dayOfWeek, startTimeIst])` |
| 7 | `Service` (`services`) | `id` (PK), `slug` (`@unique`), `name`, `category` (`ServiceCategory`), `description`, `durationMinutes`, `pricePaise`, `ratePerMinPaise?`, `isActive`, `deletedAt?` | — | `[category, isActive]` |
| 8 | `BookingSlot` (`booking_slots`) | `id` (PK), `astrologerId`, `slotStartUtc`, `slotEndUtc`, `isReserved`, `bookingId?` (`@unique`) + SQL `CHECK` & GiST `EXCLUDE` | `astrologerId -> astrologers.id`, `bookingId -> bookings.id` (`SetNull`) | `@@unique([astrologerId, slotStartUtc])`, `slotStartUtc`, GiST exclusion (`is_reserved = true`) |
| 9 | `Booking` (`bookings`) | `id` (PK), `bookingCode` (`@unique`), `userId`, `astrologerId`, `serviceId`, `birthProfileId?`, `format`, `topic`, `status` (`BookingStatus`), `scheduledStartAt`, `scheduledEndAt`, `isInstant`, `isFreeTrial`, `estimatedPaise`, `holdPaise`, `idempotencyKey?` (`@unique`), `deletedAt?` | `userId -> users.id`, `astrologerId -> astrologers.id`, `serviceId -> services.id`, `birthProfileId -> birth_profiles.id` (`SetNull`) | `[userId, status]`, `[astrologerId, scheduledStartAt]`, `[status, createdAt]` |
| 10 | `BookingStatusHistory` (`booking_status_history`) | `id` (PK), `bookingId`, `fromStatus?`, `toStatus`, `reason?`, `changedBy?`, `createdAt` | `bookingId -> bookings.id` (`Cascade`) | `[bookingId, createdAt]` |
| 11 | `ConsultationSession` (`consultation_sessions`) | `id` (PK), `bookingId` (`@unique`), `astrologerId`, `format`, `status` (`ConsultationStatus`), `roomId` (`@unique`), `ratePaisePerMin`, `startedAt?`, `endedAt?`, `pausedAt?`, `totalPausedSeconds`, `freeTrialSeconds`, `paidContinuationAuthorizedAt?`, `endReason?`, `lastHeartbeatAt?`, `billedSeconds`, `totalChargedPaise`, `isFlagged`, `moderatorNote?`, `remediesJson?`, `summaryNote?` | `bookingId -> bookings.id`, `astrologerId -> astrologers.id` | `status`, `[isFlagged, status]` |
| 12 | `ConsultationMessage` (`consultation_messages`) | `id` (PK), `sessionId`, `senderId`, `senderRole`, `messageType`, `content`, `clientMessageId?`, `metadata?` | `sessionId -> consultation_sessions.id` (`Cascade`), `senderId -> users.id` | `@@unique([sessionId, clientMessageId])`, `[sessionId, createdAt]` |
| 13 | `Wallet` (`wallets`) | `id` (PK), `userId` (`@unique`), `balancePaise`, `lockedPaise`, `currency` + 3 SQL `CHECK` constraints | `userId -> users.id` | `userId` (unique) |
| 14 | `WalletTransaction` (`wallet_transactions`) | `id` (PK), `walletId`, `userId`, `type` (`WalletTransactionType`), `amountPaise`, `balanceAfterPaise`, `referenceType?`, `referenceId?`, `description`, `idempotencyKey?` (`@unique`) | `walletId -> wallets.id`, `userId -> users.id` | `[walletId, createdAt]`, `[userId, createdAt]` |
| 15 | `Payment` (`payments`) | `id` (PK), `userId`, `provider`, `gatewayOrderId` (`@unique`), `gatewayPaymentId?` (`@unique`), `amountPaise`, `bonusPaise`, `currency`, `status` (`PaymentStatus`), `paymentMethod`, `idempotencyKey` (`@unique`), `verifiedAt?`, `metadata?` | `userId -> users.id` | `[userId, status]` |
| 16 | `PaymentWebhookEvent` (`payment_webhook_events`) | `id` (PK), `paymentId?`, `provider`, `eventId` (`@unique`), `eventType`, `signature`, `payload`, `processedAt?`, `status` | `paymentId -> payments.id` (`SetNull`) | `[provider, eventType]` |
| 17 | `Refund` (`refunds`) | `id` (PK), `paymentId?`, `userId`, `amountPaise`, `reason`, `status`, `refundTarget` (`RefundTarget`), `gatewayRefundId?`, `idempotencyKey?` (`@unique`), `processedBy?` | `paymentId -> payments.id` (`SetNull`), `userId -> users.id` | `[userId, createdAt]`, `paymentId` |
| 18 | `BirthProfile` (`birth_profiles`) | `id` (PK), `userId`, `label`, `fullName`, `gender`, `birthDate`, `birthTime`, `birthPlace`, `latitude`, `longitude`, `timezoneOffsetMinutes`, `deletedAt?` | `userId -> users.id` | `[userId, deletedAt]` |
| 19 | `KundliReport` (`kundli_reports`) | `id` (PK), `userId?`, `birthProfileId?`, `subjectName`, `birthSnapshot`, `calculationJson`, `pdfStorageKey?` | `userId -> users.id` (`SetNull`), `birthProfileId -> birth_profiles.id` (`SetNull`) | `[userId, createdAt]` |
| 20 | `Horoscope` (`horoscopes`) | `id` (PK), `sign`, `periodType`, `validDate`, `prediction`, `loveScore`, `careerScore`, `healthScore`, `luckyColor`, `luckyNumber` | — | `@@unique([sign, periodType, validDate])` |
| 21 | `PanchangEntry` (`panchang_entries`) | `id` (PK), `panchangDate`, `locationKey`, `dataJson` | — | `@@unique([panchangDate, locationKey])` |
| 22 | `TarotOrder` (`tarot_orders`) | `id` (PK), `userId`, `spreadType`, `question`, `cardsJson`, `status`, `amountPaise` | `userId -> users.id` | `[userId, createdAt]` |
| 23 | `PoojaOrder` (`pooja_orders`) | `id` (PK), `orderCode` (`@unique`), `userId`, `serviceId`, `sankalpName`, `gotra?`, `preferredDate`, `specialIntention?`, `amountPaise`, `status`, `idempotencyKey?` (`@unique`), `livestreamUrl?`, `prasadTrackingId?`, `deliveryAddress?` | `userId -> users.id`, `serviceId -> services.id` | `[userId, createdAt]`, `[status, createdAt]` |
| 24 | `Review` (`reviews`) | `id` (PK), `userId`, `bookingId?`, `rating`, `topic`, `comment`, `format?`, `isVerified`, `isPublished`, `moderationStatus` (`ReviewModerationStatus`), `moderatedBy?`, `moderatedAt?` | `userId -> users.id`, `bookingId -> bookings.id` (`SetNull`) | `@@unique([userId, bookingId])`, `[isPublished, createdAt]`, `[moderationStatus, createdAt]` |
| 25 | `Notification` (`notifications`) | `id` (PK), `userId`, `broadcastId?`, `title`, `body`, `channel`, `readAt?` | `userId -> users.id` (`Cascade`), `broadcastId -> notification_broadcasts.id` (`SetNull`) | `[userId, readAt]`, `[userId, createdAt]`, `broadcastId` |
| 26 | `AdminAuditLog` (`admin_audit_logs`) | `id` (PK), `actorId`, `action`, `entityType`, `entityId`, `beforeJson?`, `afterJson?`, `ipAddress?`, `createdAt` | `actorId -> users.id` | `[actorId, createdAt]`, `[entityType, entityId]`, `[action, createdAt]` |

### 4.2 Phase 2A.1 Operational, Support & Commerce Models (7 Phase 2A.1 Models)

| # | Prisma Model (`@@map`) | Key Columns & Constraints | Foreign Keys | Key Indexes |
|---|---|---|---|---|
| 27 | `AutoRechargeConfig` (`auto_recharge_configs`) | `id` (PK), `userId` (`@unique`), `enabled`, `thresholdPaise` (`10000`), `topupPaise` (`49900`), `paymentMethod` (`"UPI"`) | `userId -> users.id` (`Cascade`) | `userId` (unique) |
| 28 | `SupportTicket` (`support_tickets`) | `id` (PK), `ticketCode` (`@unique`), `userId?`, `fullName`, `mobile`, `category`, `bookingRef?`, `bookingId?`, `message`, `status` (`TicketStatus`), `adminReply?`, `resolvedBy?`, `resolvedAt?` | `userId -> users.id` (`SetNull`), `bookingId -> bookings.id` (`SetNull`) | `[userId, createdAt]`, `[status, createdAt]`, `bookingId` |
| 29 | `AstrologerPayout` (`astrologer_payouts`) | `id` (PK), `payoutCode` (`@unique`), `astrologerId`, `amountPaise`, `commissionPaise`, `netAmountPaise`, `bankLabel`, `status` (`PayoutStatus`), `gatewayReference?`, `failureReason?`, `idempotencyKey?` (`@unique`), `processedBy?`, `processedAt?` | `astrologerId -> astrologers.id` | `[astrologerId, status, createdAt]`, `[status, createdAt]` |
| 30 | `PlatformSetting` (`platform_settings`) | `id` (`@id @default("global")`), `platformCommissionPercent` (`20`), `gstPercent` (`18`), `minRechargeInr` (`199`), `freeTrialEnabled` (`true`), `maintenanceBanner` (`""`), `maintenanceMode` (`false`), `updatedBy?` | — | PK `"global"` |
| 31 | `NotificationBroadcast` (`notification_broadcasts`) | `id` (PK), `broadcastCode` (`@unique`), `title`, `body`, `audience` (`BroadcastAudience`), `channel` (`BroadcastChannel`), `recipientCount`, `status` (`BroadcastStatus`), `createdBy`, `sentAt` | `createdBy -> users.id` | `createdAt`, `[createdBy, createdAt]` |
| 32 | `DossierOrder` (`dossier_orders`) | `id` (PK), `orderCode` (`@unique`), `userId`, `serviceId`, `birthProfileId?`, `subjectName`, `birthSnapshot` (`Json`), `status` (`DossierOrderStatus`), `amountPaise`, `pdfStorageKey?`, `idempotencyKey?` (`@unique`), `deliveredAt?` | `userId -> users.id`, `serviceId -> services.id`, `birthProfileId -> birth_profiles.id` (`SetNull`) | `[userId, createdAt]`, `[serviceId, status]` |
| 33 | `PromoCode` (`promo_codes`) | `id` (PK), `code` (`@unique`), `description?`, `minAmountPaise`, `bonusType` (`PromoBonusType`), `bonusValue`, `maxBonusPaise?`, `isActive`, `validUntil?`, `maxRedemptions?` | — | `[isActive, validUntil]` |

---

## 5. Enum Definitions (All 17 Enums in `schema.prisma`)

| Enum | Values |
|---|---|
| `UserRole` | `CUSTOMER`, `ASTROLOGER`, `ADMIN` |
| `ConsultationFormat` | `CHAT`, `AUDIO`, `VIDEO` |
| `BookingStatus` | `PENDING_PAYMENT`, `CONFIRMED`, `IN_PROGRESS`, `COMPLETED`, `CANCELLED`, `RESCHEDULED`, `NO_SHOW` |
| `ConsultationStatus` | `SCHEDULED`, `WAITING`, `ACTIVE`, `PAUSED`, `COMPLETED`, `CANCELLED` |
| `WalletTransactionType` | `RECHARGE_CREDIT`, `PROMO_BONUS`, `CONSULTATION_DEBIT`, `BOOKING_HOLD`, `BOOKING_CAPTURE`, `BOOKING_RELEASE`, `POOJA_DEBIT`, `TAROT_DEBIT`, `DOSSIER_DEBIT`, `REFUND_CREDIT`, `ADMIN_ADJUSTMENT` |
| `PaymentStatus` | `INITIATED`, `AUTHORIZED`, `CAPTURED`, `FAILED`, `REFUNDED`, `PARTIALLY_REFUNDED` |
| `ServiceCategory` | `CONSULTATION`, `POOJA`, `TAROT`, `DOSSIER` |
| `AstrologerVerificationStatus` | `VERIFIED`, `REVIEW` |
| `TicketStatus` | `OPEN`, `IN_PROGRESS`, `RESOLVED` |
| `PayoutStatus` | `PROCESSING`, `SETTLED`, `REJECTED` |
| `DossierOrderStatus` | `PENDING`, `PROCESSING`, `DELIVERED`, `FAILED`, `CANCELLED` |
| `BroadcastAudience` | `ALL`, `SEEKERS`, `ASTROLOGER` |
| `BroadcastChannel` | `IN_APP`, `EMAIL`, `PUSH` |
| `BroadcastStatus` | `QUEUED`, `SENT`, `FAILED` |
| `PromoBonusType` | `FLAT`, `PERCENT` |
| `RefundTarget` | `WALLET`, `SOURCE_GATEWAY` |
| `ReviewModerationStatus` | `VISIBLE`, `FLAGGED`, `HIDDEN` |

---

## 6. Financial Transaction & Booking Reservation Models

### Financial Ledger (`wallets` + `wallet_transactions` + `payments` + `refunds`)
- Wallet `availablePaise` is `balancePaise - lockedPaise`.
- Recharges follow `INITIATED -> CAPTURED` (via `POST /payments/recharge/verify` or `POST /payments/webhooks/:provider`), inserting `RECHARGE_CREDIT` (`+amountPaise`, key `pay_credit_<paymentId>`) and optional `PROMO_BONUS` (`+bonusPaise`, key `pay_bonus_<paymentId>`).
- Booking holds increment `wallets.locked_paise` via conditional SQL `UPDATE wallets SET locked_paise = locked_paise + amount WHERE (balance_paise - locked_paise) >= amount` (`idempotencyKey = booking_hold_<bookingId>`).
- Consultation settlement releases the booking hold and atomically debits `CONSULTATION_DEBIT` (`consult_bill_<sessionId>`).
- **Financial Settlement Guarantees (`Phases 2B.1–2B.3`)**: `WalletService.releaseHoldInTx` records `WalletTransactionType.BOOKING_RELEASE` using immutable `Booking.holdPaise` (`2B.1`); gateway verification & refunds enforce `Payment.promoCode`, `RefundTarget`, and `FOR UPDATE` locks (`2B.2`); consultation settlement excludes cumulative & active pause intervals (`pausedAt`, `totalPausedSeconds`), caps the `300s` free trial unless `paidContinuationAuthorizedAt` is set (`20261215180000_consultation_billing_idempotency`), and enforces unique per-session message retries via `@@unique([sessionId, clientMessageId])` (`2B.3`).

### Booking Slot Reservation (`booking_slots` + `bookings`)
- Scheduled bookings create/reclaim a `BookingSlot` row and link `booking_id` + `is_reserved = true`.
- Rescheduling releases the old `BookingSlot` (`is_reserved = false, booking_id = null`) and claims/creates the new slot inside the same `$transaction`.
- At the SQL layer, `booking_slots_no_overlap_excl` prevents concurrent overlapping active reservations even under PostgreSQL's default `READ COMMITTED` isolation level.

---

## 7. Migration, Baselining & Seed Strategy

### Clean Database Initialization
```bash
cd apps/api
bun run db:generate
bunx prisma migrate deploy
bun run db:seed
```
Never run `prisma db push` in staging or production.

### Non-Destructive Baselining for Existing `prisma db push` Databases
Never execute `prisma migrate reset` on an existing `db push` database:
1. Back up the database first (`pg_dump "$DATABASE_URL" > astrodev_pre_baseline_backup.sql`).
2. Generate and inspect the incremental SQL diff:
   ```bash
   cd apps/api
   bunx prisma migrate diff \
     --from-url "$DATABASE_URL" \
     --to-schema-datamodel prisma/schema.prisma \
     --script > /tmp/delta_to_baseline.sql
   ```
3. Audit existing `wallets` and `booking_slots` rows against the `CHECK` bounds and overlapping `is_reserved = true` rules, then apply `/tmp/delta_to_baseline.sql` plus the `Custom PostgreSQL Safety Constraints (Phase 2A.1)` SQL block from `apps/api/prisma/migrations/20261207180000_init/migration.sql`.
4. Mark the baseline migration applied and verify:
   ```bash
   cd apps/api
   bunx prisma migrate resolve --applied 20261207180000_init
   bunx prisma migrate status
   bun run db:seed
   ```

### Seed Script (`apps/api/prisma/seed.ts`)
- Idempotent across repeated runs (`upsert` / conditional existence checks).
- Seeds: 3 `Role`s (`CUSTOMER`, `ASTROLOGER`, `ADMIN`), `Acharya Dev Sharma` + 7-day `09:00–21:00` IST availability, Admin account (`admin@astrodev.in`), optional non-prod demo seeker (`rahul.verma@example.com` with `₹499` credit), **13 `Service` rows** (3 Consultations, 6 Poojas, 3 Dossiers, 1 Tarot), today's Varanasi `PanchangEntry`, 2 sample `Review`s (when demo seeker is seeded), singleton `PlatformSetting` (`global`), and 2 `PromoCode`s (`WELCOME100`, `VEDIC150`).
- In `NODE_ENV=production`, `seed.ts` aborts unless an explicit non-default `SEED_DEFAULT_PASSWORD` (`>= 12` chars) is set, and skips the demo seeker unless `ALLOW_DEMO_SEED=true`.

### Database Tests (`apps/api/src/schema-migration.spec.ts` & `apps/api/src/database.pg.spec.ts`)
- `schema-migration.spec.ts` (4/4 pass offline): verifies generated Prisma delegates for all 33 models & enums, verifies `migration.sql` matches `prisma migrate diff --from-empty`, and checks `seed.ts` coverage.
- `database.pg.spec.ts` (`cd apps/api && bun run test:db`): tests live PostgreSQL 16 migration status, repeat `migrate deploy` + repeat `db:seed` idempotency, FK enforcement, `booking_slots` exclusion/range constraints under concurrency, `wallets` `CHECK` constraints, and `PoojaOrder`/`DossierOrder`/`Review` uniqueness.
- **Current Verification Status (`2026-12-11`)**: Strict TypeScript `noUncheckedIndexedAccess` errors in `database.pg.spec.ts:174-179` and `schema-migration.spec.ts:144-149` have been fixed with type-safe guards (`typecheck`, `lint`, `build`, and `schema-migration.spec.ts` 4/4 all pass). Live PostgreSQL execution of `test:db` (`database.pg.spec.ts`) remains pending CI execution against PostgreSQL 16 (PostgreSQL/Docker unavailable locally).
