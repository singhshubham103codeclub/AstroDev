# AstroDev Design System Inventory

Extracted directly from the 24 Stitch HTML references in `docs/design-reference/stitch_migrated_copy_of_single_astrologer_platform_design_system/`.

## 1. Typography

- **Display / Headline Font:** `Epilogue` (`500, 600, 700, 800`, italic `600`)
- **Body / UI / Label Font:** `Plus Jakarta Sans` (`400, 500, 600, 700`, italic `400`)
- **Iconography:** `Material Symbols Outlined` (`wght 100..700, FILL 0..1`)

### Type Scale
| Token | Size / Line Height | Letter Spacing | Weight | Font |
|---|---|---|---|---|
| `display` (web_standard) | `46px / 54px` | `-0.025em` | `700` | Epilogue |
| `display` (web_dashboard) | `40px / 48px` | `-0.02em` | `700` | Epilogue |
| `display-mobile` | `32px / 40px` (30/38 dash) | `-0.01em` | `700` | Epilogue |
| `headline-lg` | `28px / 36px` | `-0.01em` | `600` | Epilogue |
| `headline-lg-mobile` | `22px / 30px` | — | `600` | Epilogue |
| `headline-md` | `20px / 28px` | — | `600` | Epilogue |
| `title` | `17px / 24px` | — | `600` | Plus Jakarta Sans |
| `body-lg` | `16px / 24px` | — | `400` | Plus Jakarta Sans |
| `body-md` | `14px / 21px` | — | `400` | Plus Jakarta Sans |
| `body-sm` | `13px / 18px` | — | `400` | Plus Jakarta Sans |
| `label-md` | `14px / 18px` | `0.01em` | `600` | Plus Jakarta Sans |
| `label-sm` | `11px / 14px` | `0.04em` | `600` | Plus Jakarta Sans |

## 2. Color Palettes (Dark Vedic Sanctuary)

### Public / `web_standard` Shell (`index.html_2..4, 6..8, 10..17, 19..21`)
- `background`: `#110b02`
- `surface` / `surface-dim`: `#150d01`
- `surface-container-lowest`: `#0e0801`
- `surface-container-low`: `#191004`
- `surface-container`: `#1f1506`
- `surface-container-high`: `#281b0a`
- `surface-container-highest`: `#33240e`
- `surface-bright`: `#382914`
- `surface-variant`: `#2b1f0c`
- `primary`: `#f7ee7a` (on-primary: `#1c1304`)
- `primary-container`: `#d9961a` (on-primary-container: `#1c1304`)
- `primary-fixed`: `#ffddb1`, `primary-fixed-dim`: `#ffba49`
- `secondary`: `#ffb780`, `secondary-container`: `#f08a2c` (on-secondary-container: `#1c1304`)
- `tertiary`: `#5edf7e`, `tertiary-container`: `#34ba5e` (on-tertiary: `#003915`)
- `on-surface` / `on-background`: `#f3e0c4`
- `on-surface-variant`: `#c5b49d`
- `outline`: `#7e6c55`, `outline-variant`: `#3f301d`
- `error`: `#ffb4ab`, `error-container`: `#93000a`, `on-error-container`: `#ffdad6`

### Dashboard / Workspace Shell (`index.html_1, 5, 9, 18, 22`)
- `background` / `surface`: `#1b1203`
- `surface-container-lowest`: `#150d01`
- `surface-container-low`: `#241a09`
- `surface-container`: `#281e0d`
- `surface-container-high`: `#332816`
- `surface-container-highest`: `#3f3320`
- `surface-bright`: `#433724`
- `primary`: `#ffba49` (on-primary: `#442b00`)
- `primary-container`: `#d9961a` (on-primary-container: `#503400`)
- `secondary-container`: `#d97818`
- `on-surface-variant`: `#d6c4ae`
- `outline`: `#9e8e7b`, `outline-variant`: `#514535`

### Live Call Suite (`astrodev_live_call_video_consultation_suite_1, 2`)
- Canvas dark: `#120a02`, `#1c1304`, surface `#241a09`, card `#1a1205`, border `#382813`
- Brand accents: gold `#d9961a`, yellow `#f7ee7a`, orange `#f08a2c`, green `#5edf7e`, red `#e04f5f`

## 3. Complete 24-Screen Inventory

| Source Folder | Screen Name | App Route | Shell Type |
|---|---|---|---|
| `index.html_17` | Landing Page | `/` | `web_standard` |
| `index.html_20` | Astrologer Profile (Acharya Dev Sharma) | `/astrologer` (alias `/about`) | `web_standard` |
| `index.html_15` | Services & Sacred Offerings | `/services` | `web_standard` |
| `index.html_11` | Book Your Consultation | `/book` | `web_standard` |
| `index.html_8` | Daily Horoscope Reading | `/horoscope` | `web_standard` |
| `index.html_2` | Today's Panchang & Shubh Muhurat | `/panchang` | `web_standard` |
| `index.html_13` | Get Your Free Kundli | `/free-kundli` | `web_standard` |
| `index.html_7` | Janam Kundli Result (D-1 / Dasha / Dosha) | `/janam-kundli` | `web_standard` |
| `index.html_19` | Kundli Matching for Marriage (Ashtakoot) | `/kundli-matching` | `web_standard` |
| `index.html_3` | Love Compatibility Calculator | `/love-calculator` | `web_standard` |
| `index.html_10` | Free Astrology Calculators | `/calculators` | `web_standard` |
| `index.html_6` | Tarot Reading (3-Card & Celtic Cross) | `/tarot` | `web_standard` |
| `index.html_16` | Love & Relationship Guidance | `/love-guidance` | `web_standard` |
| `index.html_21` | Vedic Pooja & Anushthan Booking | `/pooja` | `web_standard` |
| `index.html_4` | Vedic Dakshina Wallet | `/wallet` | `web_standard` |
| `index.html_12` | Client Experiences & Audited Reviews | `/reviews` | `web_standard` |
| `index.html_18` | Help Center & Support | `/help` | `web_standard` |
| `index.html_5` | Terms of Service & Shastric Policy | `/terms` | `web_standard` |
| `index.html_22` | Sign In & OTP Verification | `/login` | `web_blank` |
| `index.html_1` | Customer Dashboard Sanctuary | `/dashboard` | `web_dashboard` |
| `index.html_9` | Live Consultation Chat Workspace | `/consultation/[id]` | `web_workspace` |
| `index.html_14` | Session Completed & Rating | `/consultation/[id]/completed` | `web_standard` |
| `astrodev_live_call_video_consultation_suite_1` | Live Audio/Video Call Suite | `/consultation/[id]/call` | `in_call` |
| `astrodev_live_call_video_consultation_suite_2` | Live Audio/Video Call Suite (No-img ref) | `/consultation/[id]/call` | `in_call` |

## 4. Extracted Assets

All embedded PNG data URIs were extracted cleanly from the HTML references into `docs/design-reference/extracted-assets/` (and served from `apps/web/public/images/`):
- `astrodev-logo.png` (1376x768)
- `acharya-meditation-thumb.png` (1024x1024)
- `acharya-video-bg.png`
- `client-self-view.png` (1024x1024)
