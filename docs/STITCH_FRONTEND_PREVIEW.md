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
- `bun run dev` remains the existing full-stack Turborepo command and uses the original frontend, dynamic consultation routes and backend configuration.

The preview source is in `scripts/stitch-preview/`: `overlay/` holds the preview-specific Next.js overrides; `routing.patch` contains only the booking/panel route changes; `scripts/stitch/` holds the design exporter and interaction bridge. Edit these tracked files or the original HTML under `docs/design-reference/`, not the generated staging directory. The design preview remains an opt-in, local demo: no live backend services are connected. Production integration of the visual changes into the actual React screens remains separate work. The existing backend, Bun lockfile and standard build configuration are unchanged.

The latest About and Reviews canvas revisions have not been supplied as exports, so the preview retains the original repository reference screens. Do not use actual personal information, banking details, or secret tokens in the demo.
