# Stitch design fidelity revision

The original client's exported HTML in `docs/design-reference/stitch_migrated_copy_of_single_astrologer_platform_design_system/` is now the render source for all 22 numbered screens and the primary live-call/video screen. The other live-call export is a duplicate media-placeholder variant; the About route aliases the astrologer design. Build retains the original HTML, utility classes, text layout, inline effects, SVG geometry, and per-screen theme tokens, and compiles the exported Tailwind configurations to local CSS. Fonts are the project-provided Epilogue, Plus Jakarta Sans, and Material Symbols Outlined assets. No new visual sections are added. Small-screen navigation uses the existing items and layout adapts only at narrow widths. Placeholder links and controls are connected to the existing browser-local demo state; admin and the Acharya operations panel remain as they have no matching exported screen. Two existing detailed tool workbenches remain available behind original CTAs where no corresponding detailed form was exported.

## Reference and asset limitations

The supplied Stitch project URL redirected to Google sign-in. Live canvas verification was unavailable. All 21 remote generated-portrait image URLs in the repository export returned HTTP 403. The exact embedded image resources are retained and deduplicated; inaccessible portrait/video imagery uses the existing project portrait and media assets. No claim of pixel-perfect agreement with a newer live Stitch revision or inaccessible images is possible.

## QA on 11 Dec 2026

- Next.js web and admin production exports succeeded. Original Stitch Tailwind builds (six config groups), esbuild browser bridge and strict bridge type-check succeeded.
- Existing automated tests: 12 passed. Exported HTML routes/assets: no missing internal targets.
- Browser inspection verified the original desktop homepage, loaded local fonts and images, Epi­logue heading and original #110b02 background, no desktop page overflow at 1363 px, original booking screen, demo OTP login, booking, chat submission and receipt, simulated recharge, Kundli calculation, matching calculation and Panchang date control.
- Dedicated mobile-device comparison and the private live Stitch canvas are not verified. Some reference-only visual states contain sample captions; the site remains a simulated frontend, not a live payment, identity, or consultation system.

## Running the synced preview locally

From the existing AstroDev repository root, with Node.js 20+ (Node 24 recommended), npm and Bun installed:

```sh
bun run dev:stitch
```

This command prepares an isolated workspace under `.stitch-preview/`, installs the preview-only locked npm dependencies, builds the Next.js static exports and original Stitch screens, and serves them at http://localhost:3002. The first build may take several minutes. No backend environment variables, Redis, database or SMS provider are needed for this preview.

- `bun run build:stitch` builds without starting a server.
- `bun run start:stitch` serves the last completed build.
- `bun run test:stitch` runs the preview web and shared utility tests.
- `bun run test:stitch:e2e` runs the Playwright layout and responsive regression suite against port `3002`.
- `bun run dev` remains the existing full-stack Turborepo command and uses the original frontend, dynamic consultation routes and backend configuration.

The preview source is in `scripts/stitch-preview/`: `overlay/` holds the preview-specific Next.js overrides; `routing.patch` contains only the booking/panel route changes; `scripts/stitch/` holds the design exporter and interaction bridge; `e2e/` holds the Playwright layout regression suite. Edit these tracked files or the original HTML under `docs/design-reference/`, not the generated staging directory. The design preview remains an opt-in, local demo: no live backend services are connected. Production integration of the visual changes into the actual React screens remains separate work. The existing backend, Bun lockfile and standard build configuration are unchanged.

The latest About and Reviews canvas revisions have not been supplied as exports, so the preview retains the original repository reference screens. Do not use actual personal information, banking details, or secret tokens in the demo.

## Desktop alignment and responsive fix (12 Dec 2026)

### Root cause

Both `docs/design-reference/stitch_migrated_copy_of_single_astrologer_platform_design_system/index.html_11/code.html` (`/book/`) and `index.html_20/code.html` (`/astrologer/` and `/about/`) contained leftover SnapDOM capture artifacts on the root `<html>` element and at the end of `<body>`:

- `index.html_11/code.html`: `style="width: 1280px; height: 3348px; overflow: hidden; position: relative;"` on `<html>` plus `<div id="snapdom-sandbox" data-snapdom-sandbox="true" ...>`
- `index.html_20/code.html`: `style="width: 1280px; height: 4281px; overflow: hidden; position: relative;"` on `<html>` plus `<div id="snapdom-sandbox" data-snapdom-sandbox="true" ...>`

None of the other 22 Stitch reference HTML files had these inline attributes. Because `<html>` was pinned inline to `width: 1280px` and `overflow: hidden`, `<body>`, `<main>`, and `<footer>` were locked to 1280px at `x = 0` while the fixed top header spanned the full browser viewport (`1440px`, `1649px`, `1920px`), leaving 369px–389px of empty dark space on the right at `1649px`, breaking mobile/tablet layout below `1280px` (`body.scrollWidth = 1280`), and clipping taller mobile/desktop document heights.

Two secondary responsive CSS issues were also found and fixed:

1. On `/book/` at `375px` and `390px`, the consultation format `<label>` cards in `#service-format-selection` lacked `min-w-0 flex-1` / `flex-wrap` / `flex-shrink-0`, allowing the non-wrapping metadata row (`Instant Connect • Audio Notes Supported • End-to-End Encrypted`) to push the radio button and per-minute price outside the card (`right = 483px` clipped by ancestor `overflow-hidden`).
2. In `scripts/stitch-preview/scripts/stitch/export.mjs`, the `@media(max-width:639px)` rules targeted `.shrink-0` rather than the `.flex-shrink-0` class used by Stitch HTML and used `padding-top: 9.5rem` on `main.pt-[112px]` while the wrapped mobile banner + header reached 177px–219px, partially overlapping the `/book/` breadcrumb; at `1280px`, `gap-6` on `<nav>` plus `gap-3.5` on the header controls exceeded `1280px` (`right = 1322px`).

### Files changed

- `docs/design-reference/stitch_migrated_copy_of_single_astrologer_platform_design_system/index.html_11/code.html` — removed SnapDOM `style` on `<html>` and `#snapdom-sandbox`; added `min-w-0 flex-1`, `min-w-0`, `flex-wrap gap-y-1`, and `flex-shrink-0` to the three consultation format cards.
- `docs/design-reference/stitch_migrated_copy_of_single_astrologer_platform_design_system/index.html_20/code.html` — removed SnapDOM `style` on `<html>` and `#snapdom-sandbox`.
- `scripts/stitch-preview/scripts/stitch/export.mjs` — added defensive `#snapdom-sandbox` / fixed-viewport `html[style]` stripping during HTML export; updated `@media(max-width:639px)` header control sizing/wrapping and `main.pt-[112px]` clearance (`11.75rem`); tightened `@media(min-width:1280px) and (max-width:1365px)` header spacing so desktop layout `>= 1366px` remains untouched while `1280px` fits without clipping the profile avatar.
- `scripts/stitch-preview/playwright.config.ts` & `scripts/stitch-preview/e2e/stitch-layout.spec.ts` — added Playwright regression suite covering `/book/`, `/astrologer/`, `/about/`, and cross-route checks.
- `package.json` — added `"test:stitch:e2e": "playwright test -c scripts/stitch-preview/playwright.config.ts"`.

### Verification summary

- **Tested viewport widths**: `375px`, `390px`, `768px`, `1024px`, `1280px`, `1440px`, `1649px`, and `1920px` on `/book/` and `/astrologer/` (plus `1280px`–`1920px` on `/about/` and `390px`–`1649px` cross-route checks on `/`, `/services/`, `/horoscope/`, `/panchang/`, `/free-kundli/`, `/wallet/`, `/reviews/`, `/login/`, `/dashboard/`).
- **Measured desktop centering after fix**:
  - `/book/` (`max-w-[1280px]`): `1440px` -> `left=80px, right=80px`; `1649px` -> `left=184.5px, right=184.5px`; `1920px` -> `left=320px, right=320px`.
  - `/astrologer/` & `/about/` (`max-w-[1240px]`): `1280px` -> `left=20px, right=20px`; `1440px` -> `left=100px, right=100px`; `1649px` -> `left=204.5px, right=204.5px`; `1920px` -> `left=340px, right=340px`.
- **Screenshots & Playwright assertions**: Before-and-after screenshots captured at `390px`, `1440px`, and `1649px`; `bun run test:stitch:e2e` (30/30), `bun run test:stitch` (12/12), `bun run typecheck` (8/8), `bun run lint` (8/8, 0 errors), `bun run test` with `SKIP_DB_CONNECT=true SKIP_REDIS_CONNECT=true` (26/26), `bun run build` (4/4), and `bun run test:e2e` on port `3000` (3/3) all passed.

### Remaining known limitations

- Pre-existing `/login/` (`index.html_22`, `390px` mobile `scrollWidth = 555px`) and `/dashboard/` (`index.html_1`, `1024px` tablet `scrollWidth = 1103px`) narrow-viewport overflow in unrelated screens was observed and left untouched as out of scope.
- `apps/web/src/app/` React routes on port `3000` remain separate from the static Stitch reference exporter (`docs/design-reference/`).
