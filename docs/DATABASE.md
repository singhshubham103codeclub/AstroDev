# AstroDev Database Schema & ER Design

Engine: **PostgreSQL 16** via **Prisma ORM** (`apps/api/prisma/schema.prisma`).

## 1. Core Principles
- **Normalized Relational Model**: 26 core tables matching all platform domains.
- **Double-Entry Financial Safety**: No wallet balance change occurs without an accompanying `wallet_transactions` ledger entry inside the same `prisma.$transaction`.
- **Concurrency & Anti-Double-Booking**: `booking_slots` enforces unique `(astrologer_id, slot_start_utc)` constraints and row-level locking (`SELECT ... FOR UPDATE` / conditional update) during reservation.
- **Soft Deletes & Audit Trail**: `deleted_at` timestamps on user/service/booking records where historical integrity is required; immutable `admin_audit_logs` and `booking_status_history`.

## 2. Entity Relationship Overview

```
users ──< user_sessions
  ├──< otp_verifications
  ├──< birth_profiles ──< kundli_reports
  ├─── wallets ──< wallet_transactions ──< payments ──< payment_webhook_events
  │                                  └──< refunds
  ├──< bookings ──> services
  │      ├──> astrologers ──< astrologer_availability
  │      ├─── booking_slots (unique slot lock)
  │      ├──< booking_status_history
  │      └─── consultation_sessions ──< consultation_messages
  ├──< tarot_orders
  ├──< pooja_orders
  ├──< reviews
  └──< notifications

roles ──< users (role_id + Role enum)
horoscopes (sign, period_type, valid_date)
panchang_entries (panchang_date, location_key)
admin_audit_logs ──> users (actor_id)
```

## 3. Entities Checklist (All 26 Required Tables)
1. `roles`
2. `users`
3. `user_sessions`
4. `otp_verifications`
5. `astrologers`
6. `astrologer_availability`
7. `services`
8. `bookings`
9. `booking_slots`
10. `booking_status_history`
11. `consultation_sessions`
12. `consultation_messages`
13. `wallets`
14. `wallet_transactions`
15. `payments`
16. `payment_webhook_events`
17. `refunds`
18. `birth_profiles`
19. `kundli_reports`
20. `horoscopes`
21. `panchang_entries`
22. `tarot_orders`
23. `pooja_orders`
24. `reviews`
25. `notifications`
26. `admin_audit_logs`
