# Mobile console error + 53-draw-call spike: root cause (Nov 22, 2026, before wave 1 merges)

Dhruv's instruction (RESUME-PLAN §2): "before wave 1 merges, investigate the console error and the 53-draw-call spike; log the root cause in docs/gates/." Measured on `next` @cd6bb9b (= v1-merge-p5 + contracts) with a per-frame, per-WebGL-context tracer (Playwright, new headless, ANGLE/Metal, M2) and the harness.

## 1. The 53-draw-call "spike" is not the scene
- One frame at t≈1.3 s, on **desktop and mobile alike**: 21 draws on the page's canvas + **32 draws on a detached 2048×128 WebGL canvas**. That canvas is troika-three-text's SDF glyph generator (one draw per glyph) building the JetBrains Mono atlas when the landmark labels (part 5) first appear. It happens once per page load.
- The harness wrapped `WebGL2RenderingContext.prototype`, so it counted every context. On Nov 21 the glyph pass landed inside mobile's 2 s measurement window (t = 5–7 s) because files were being served from iCloud-evicted storage (slow font fetch); on desktop it fell before the window. Hence "mobile 22 median / 53 max".
- The scene itself: **22 draw calls on both viewports, max 22, 60 fps** (`docs/screens/i-1122-base/`). The 49 fps came from the same window (the glyph pass + a slow font load inside it).
- **Fix (Lane I, `scripts/shots.mjs`):** draw calls are counted only for canvases in the DOM (the RULES 5 budget); detached/offscreen contexts are reported separately as `offscreenDrawCallsMax`. Optional later (Lane B, part 6): preload the label glyphs with troika's `preloadFont` during the loading screen, so the 32 glyph draws never coincide with the intro.

## 2. The console error was a blocked Google Fonts request
- `Failed to load resource: net::ERR_TIMED_OUT` = the only external request the page makes: `https://fonts.googleapis.com/css2?family=Inter+Tight…&family=JetBrains+Mono…` from `apps/web/src/app/layout.tsx` (a `<link>`, plus preconnects to fonts.googleapis.com / fonts.gstatic.com). Nov 21's session ran behind a network allowlist without Google Fonts, so the stylesheet timed out. Today the network allows it, so it loads, but the page still depends on a third-party host at runtime (open handoff f-to-i #2, "self-host Inter Tight + JetBrains Mono").
- **Fix:** self-host both families through `@fontsource/inter-tight` + `@fontsource/jetbrains-mono` (OFL-1.1, npm = allowed; bundled by Next, so no build-time or runtime network) and drop the `<link>`s. Applied right after `lane/f-f2` merges, because f-f2 rewrites `layout.tsx` and `globals.css`.

## 3. Also found
- `/favicon.ico` 404 on every page (pre-existing; S3 flagged it): fixed with `app/icon.svg` (bg `#050607`, two white signage rules, an amber `#E8A33D` square; colours from `COLORS`).
- `THREE.Clock: This module has been deprecated` warning: from @react-three/fiber internals, not our code. Harmless; no action.
- The harness's `page.screenshot` failed once in 3 full runs ("Unable to capture screenshot", second context right after the first). Retry added (3 tries, 300 ms).
- A 330–350 ms startup stall at t≈0.7–1.1 s on both viewports (city.bin parse + first shader compile); before the intro is visible. Part 6 should look at it.

## Verdict
No mobile-specific defect. Wave 1 can merge. Budget check on `next`: 22 draw calls desktop and mobile (limit < 50), 60 fps both.
