# External Integrations & Provider Boundaries

All external third-party providers are abstracted behind clean TypeScript interfaces (`apps/api/src/integrations/interfaces/`) so real providers can be swapped in via environment configuration without touching domain services.

## Pending Provider Decisions & Required Credentials

| Domain | Interface | Current Status | Required Credentials / Decisions |
|---|---|---|---|
| **Payment Gateway** | `PaymentGatewayProvider` | Interface + HMAC signature verification scaffold (`RAZORPAY` / `STRIPE` adapter contracts; sandbox test verifier only when `ALLOW_DEV_SANDBOX_GATEWAY=true`) | Choose Razorpay vs Stripe vs Cashfree; provide `PAYMENT_KEY_ID`, `PAYMENT_KEY_SECRET`, `PAYMENT_WEBHOOK_SECRET` |
| **SMS / OTP Provider** | `SmsOtpProvider` | Interface + console/dev sink only in non-production | Choose MSG91 / Twilio / AWS SNS; provide `SMS_API_KEY`, `SMS_SENDER_ID`, `DLT_TEMPLATE_ID` |
| **Email Provider** | `EmailProvider` | Interface + SMTP/Nodemailer or Resend adapter contract | Choose Resend / Postmark / AWS SES; provide `EMAIL_API_KEY` or `SMTP_HOST/USER/PASS`, `EMAIL_FROM` |
| **Audio / Video RTC** | `RtcMediaProvider` | Interface + WebRTC signaling / LiveKit / Agora token adapter contract | Choose LiveKit vs Agora vs Daily.co; provide `RTC_API_KEY`, `RTC_API_SECRET`, `RTC_WS_URL` |
| **Astrology Ephemeris** | `AstrologyEngineProvider` | Local deterministic astronomical ephemeris (`astronomy-engine`) for planetary longitudes, Lahiri Ayanamsa, Panchang, Ashtakoot, Dasha; optional external API adapter (`Prokerala` / `AstroAPI`) | Decide whether to keep local `astronomy-engine` or bind commercial API (`ASTRO_API_KEY`, `ASTRO_CLIENT_ID`) |
| **Object Storage** | `ObjectStorageProvider` | Interface + local signed-disk fallback in dev / S3-compatible adapter contract | Choose AWS S3 / Cloudflare R2 / MinIO; provide `S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY`, `S3_SECRET_KEY` |

> **Honesty Rule**: No integration adapter using local/dev fallbacks will ever be reported as a live third-party production integration. Production mode fails fast if required provider credentials are missing.
