# AstroDev REST & WebSocket API Specification

Base URL: `/api/v1`  
Swagger UI: `/api/docs`

## Response Envelope
All REST endpoints return:
```json
{
  "success": true,
  "data": {},
  "meta": { "page": 1, "limit": 20, "total": 100 },
  "timestamp": "2026-12-06T11:25:00.000Z"
}
```
Errors return `{ "success": false, "error": { "code": "...", "message": "...", "details": [] }, "timestamp": "..." }`.

## Endpoints by Module

### Health
- `GET /api/v1/health` — API, PostgreSQL, and Redis readiness check

### Auth (`/api/v1/auth`)
- `POST /api/v1/auth/otp/request` — Request SMS/Email OTP (rate-limited)
- `POST /api/v1/auth/otp/verify` — Verify OTP, issue JWT access + HTTP-only refresh cookie
- `POST /api/v1/auth/register` — Register customer with name/email/phone
- `POST /api/v1/auth/login` — Password or OTP login
- `POST /api/v1/auth/refresh` — Rotate refresh token
- `POST /api/v1/auth/logout` — Revoke current session
- `GET /api/v1/auth/me` — Authenticated user profile

### Users & Birth Profiles (`/api/v1/users`)
- `PATCH /api/v1/users/me` — Update user profile
- `GET /api/v1/users/me/birth-profiles` — List saved birth profiles
- `POST /api/v1/users/me/birth-profiles` — Create birth profile
- `DELETE /api/v1/users/me/birth-profiles/:id` — Soft-delete birth profile
- `GET /api/v1/users/me/notifications` — List notifications
- `PATCH /api/v1/users/me/notifications/:id/read` — Mark notification read

### Services & Astrologer (`/api/v1/services`, `/api/v1/astrologers`)
- `GET /api/v1/services` — List active services (consultations, dossiers, poojas, tarot)
- `GET /api/v1/astrologers/primary` — Get Acharya Dev Sharma profile, rates, availability summary
- `GET /api/v1/astrologers/:id/slots` — Available booking slots for a date range

### Bookings (`/api/v1/bookings`)
- `POST /api/v1/bookings` — Create booking with atomic slot reservation & lock
- `GET /api/v1/bookings` — Paginated customer bookings
- `GET /api/v1/bookings/:id` — Booking details + status history
- `PATCH /api/v1/bookings/:id/reschedule` — Atomically move slot
- `PATCH /api/v1/bookings/:id/cancel` — Cancel booking and trigger eligible refund

### Wallet & Payments (`/api/v1/wallet`, `/api/v1/payments`)
- `GET /api/v1/wallet` — Current wallet balance & recent ledger
- `GET /api/v1/wallet/transactions` — Paginated transaction ledger
- `POST /api/v1/payments/recharge/initiate` — Create payment order with idempotency key
- `POST /api/v1/payments/recharge/verify` — Verify gateway signature before crediting wallet
- `POST /api/v1/payments/webhooks/:provider` — HMAC-verified idempotent webhook handler
- `POST /api/v1/payments/refunds` — Initiate/process refund (Admin or cancellation rule)

### Consultations (`/api/v1/consultations`) & WebSocket (`/consultations`)
- `POST /api/v1/consultations/:bookingId/start` — Create/activate consultation session
- `GET /api/v1/consultations/:id` — Session metadata, timer state, message history
- `POST /api/v1/consultations/:id/end` — End session, finalize per-minute billing, generate summary
- `POST /api/v1/consultations/:id/media-token` — Issue audio/video room token via provider interface
- **WS Events**: `session:join`, `session:message`, `session:typing`, `session:tick`, `session:end`, `session:reconnect`

### Astrology Modules (`/api/v1/astrology`)
- `POST /api/v1/astrology/kundli` — Calculate planetary positions, Lagna D-1, Navamsha D-9, Vimshottari Dasha, Manglik/Kaal Sarp Dosha
- `GET /api/v1/astrology/kundli/:id/pdf` — Download Kundli PDF report
- `POST /api/v1/astrology/kundli-matching` — 36-Guna Ashtakoot calculation
- `GET /api/v1/astrology/horoscope` — Daily/Weekly/Monthly/Yearly sign predictions
- `GET /api/v1/astrology/panchang` — Tithi, Nakshatra, Yoga, Karana, Sunrise/Sunset, Rahu Kaal, Muhurat
- `POST /api/v1/astrology/love-compatibility` — Vedic & Nakshatra compatibility calculation
- `POST /api/v1/astrology/calculators/:slug` — Rashi, Nakshatra, Manglik, Sade Sati, Numerology, Rudraksha, Gemstone
- `POST /api/v1/astrology/tarot` — Create tarot spread reading / order
- `POST /api/v1/astrology/pooja` — Create Vedic Pooja / Anushthan booking order

### Reviews, Astrologer & Admin (`/api/v1/reviews`, `/api/v1/astrologer-panel`, `/api/v1/admin`)
- `GET /api/v1/reviews`, `POST /api/v1/reviews`
- `GET/PATCH /api/v1/astrologer-panel/*` (Role: `ASTROLOGER` / `ADMIN`)
- `GET/POST/PATCH/DELETE /api/v1/admin/*` (Role: `ADMIN`, emits `admin_audit_logs`)
