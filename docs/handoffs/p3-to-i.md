# P3 → I (QA lane for the city final run: a11y in both themes, the suite, `npm run verify`; 2026-11-22)

Branch `lane/p3-qa` (from `next` @c08d164). P3 never merged anything. No new dependency, and no package.json or lockfile edit. Nothing in `packages/city/**` (C2, C3 and C4 are working there) or in `tests/travel.spec.ts` (C4's). `npm run check` passes.

Report: **docs/gates/a11y-1122.md** (pass/fail per check, both themes, contrast tables, the `networkidle` finding, Lighthouse, suite). Captures: **docs/screens/p3/** (`shots.mjs`, both themes).

## What landed (this branch, on top of the earlier P3 work already in `next`)
- **`packages/ui/src/transition/style.ts`:** the page reveal's big name takes `--sg-ink`.
  - By day it was the night ink over a 25% teal tint on the light map: 1.34:1.
  - Now ≥ 3.23:1 (large text) across the whole dive, in both themes.
- **Tests:**
  - `tests/a11y.spec.ts`:
    - the every-route audit and the open phone sheet, in both themes;
    - the theme toggle's name, state and ring;
    - a mid-ride HUD contrast check in both themes;
    - the reveal's ink;
    - axe-core in both themes.
  - `tests/reduced-motion.spec.ts`: the theme switch is a cut.
  - `tests/nowebgl.spec.ts`: light theme.
  - `tests/helpers.ts`: `trackRequests()` replaces `networkidle` (see §6 of the report).
  - `tests/smoke.spec.ts`: now fails if an http(s) request never finishes.
- **`scripts/verify.mjs`:**
  - Lighthouse runs per theme through C5's one-visit `?theme=`: budgets on / and /about by night, and a11y on both by day (`--lh-all` adds every other section in both themes);
  - the lock poll is now every 2 s.
- **Probes:** `docs/screens/p3/probe-requests.mjs` (the stuck request) and `probe-esc.mjs` (focus after Esc).
- **`tests/home.spec.ts`:** a new check that the subway is hidden at rest (§8 of the report).
- **Scroll margins:** the anchors' `scroll-mt` in `pages/about/TheLine.tsx` and `pages/shared/ui.tsx` are trimmed by the new scroll-padding, so anchors land where they did before.
- **verify:** reports check-orientation as SKIP when a git-ignored raw input is missing (decision 17's copy step). The lock poll is now every 0.5 s.
- **`next` merged in:** @b907f98 (C4), then @6bca317 (C2).
- **`packages/ui/src/styles.css`:** the zone-key strip folds away while a trip runs (`html[data-station-phase]`); before, it sat under the ride HUD. Focus stays on the key that started the trip.
- **verify:** logs the 1-minute load average with every Lighthouse run.

## Results (production build, `next` @6bca317 + P3)
- **`node scripts/verify.mjs --owner p3`: ALL PASSED (exit 0), 399 s, lock held 6.6 min.**
  - typecheck, build;
  - 4 offline data checks;
  - Playwright **52/52**: smoke 2, no-WebGL 3, no-JS 3, reduced motion 5, keyboard 9 (on C4's travel), a11y 10 (both themes, axe included), home 15 (+ lines hidden at rest), travel 5 (C4's);
  - Lighthouse mobile:
    - `/` dark: **perf 96**, a11y 100, BP 100, SEO 100 (TBT 230 ms).
    - `/about` dark: **perf 92**, a11y 100, BP 100, SEO 100 (TBT 360 ms).
    - A11y by day: 100 / 100.
  - Machine load during Lighthouse: 4.2–4.4 (1-min load average) on 8 cores, with iCloud `fileproviderd` and `bird` using about 1.3 cores.
- **Earlier run on @b907f98 (before C2), under load 18–35:** perf 76 / 82 and exit 1. Superseded; see report §7.

## Requests
### 1. Root `package.json`: the verify script (Lane I)
- **File:** `package.json`
- **Change:** `"verify": "node scripts/verify.mjs"` in `scripts`.
- **Why:** `npm run verify` is the release gate (TASKS M3). Until then, run `node scripts/verify.mjs`.
- **Blocking?** No.
- **Notes:**
  - verify takes the shared lock itself (`--owner NAME`).
  - It holds the lock for its whole server phase: the Playwright suite plus 4 Lighthouse runs, about 15 min. Run it alone, not inside another lane's round.
  - Its typecheck step reads `.next/types`, so after a route is removed (e.g. `/dev/ride`), the first typecheck on a stale `.next` fails until a build regenerates them. `npm run check` has the same order.

### 2. Zone slab bullet letters: the bullet rule (C4, or whoever owns `scene/SectionSlabs.tsx` now)
- **File:** `packages/city/src/scene/SectionSlabs.tsx`
- **Change:** use the accepted bullet rule instead of "black on #F6BC26 only". Today the slab letter P is white on #009952 (3.70:1), and L and S are white on #7C858C (3.76:1). The nav, sheet, HUD and signs already use the rule.
  ```ts
  // Same rule as @dhruv/ui ink.ts (bulletInk): white or #0B0B0B, whichever contrasts more.
  const lum = (hex: string) => {
    const n = parseInt(hex.slice(1), 16)
    const c = [n >> 16, (n >> 8) & 255, n & 255].map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 })
    return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!
  }
  const inkFor = (accent: string) => (1.05 / (lum(accent) + 0.05) >= (lum(accent) + 0.05) / (lum("#0B0B0B") + 0.05) ? "#FFFFFF" : "#0B0B0B")
  const letterInk = (accent: string) => batchHex(inkFor(accent))
  ```
  This is inlined, not imported, because `@dhruv/ui` already imports `@dhruv/city/constants`.
- **Why:** WCAG 1.4.3. The letters are 11px.
- **Blocking?** No.

### 3. Landmark label opacity by night (C2 / C3, `scene/labels/config.ts`)
- **File:** `packages/city/src/scene/labels/config.ts`
- **Change:** `LABEL_STYLE.opacity: 0.7 → 0.75`. Night labels over the tallest roofs measure 4.36:1 on #4A505A and 4.64:1 on #454B54. At 0.75 that becomes 4.73 and 5.06, and by day 5.9:1 or better on every day ground.
- **Why:** labels are 11px text over the buildings.
- **Blocking?** No. Re-measure once C2's final building and window colours land.

### 4. Day buildings under the labels (C2): closed by C2's merge
- C2 has `uDay` on the buildings. `docs/screens/p3/light-*.png` (re-shot on @6bca317) shows light day buildings. Day labels now measure 5.2–6.7:1, and the page reveal's big name in `--sg-ink` reads clearly over them.
- **Still open, for C3:** the iconic landmark models and crowns are night-dark by day. You can see them in `light-ride-hud.png`: ESB, One WTC, One Vanderbilt.

### 5. Day poster stills (C5 noted; after C2–C4)
- **File:** `scripts/poster.mjs` (plus a theme option) → `public/poster/*-light.webp`, and `fallback/poster.module.css` per theme.
- **Why:** no-WebGL visitors in the light theme get the night still over a light page.
- **Blocking?** No.

### 6. DESIGN.md §2/§4 (Lane I, accepted)
- **File:** `DESIGN.md`
- **Change:** in the bullets' "Letter" column, black on 4 5 6, B D F M, G and L/S. §4 should read: "one bold letter, white or near-black, whichever contrasts more with the fill (≥ 5:1 on every GTFS colour; `@dhruv/ui` ink.ts)".
- **Blocking?** No.

### 7. Lighthouse performance (closed)
- **What:** before C2, under heavy machine load, the scores were 76 (/) and 82 (/about). After C2 at normal load they are **96 / 92**.
- **Change:** nothing. Re-run `node scripts/verify.mjs --skip-tests --lh-runs 3` after C3 (SelectiveBloom) lands.

### 8. Optional: troika's worker probe (third party, nothing to change in the app)
- **What:** `troika-worker-utils` `supportsWorkers()` starts a worker from an empty blob and terminates it at once. That leaves one `blob:` script request that never reports finished, so Playwright's `networkidle` never settles. No network is involved, and it isn't a bug in the site.
- **Change:** none. P3's specs use `trackRequests()` (http(s) only), so don't use `networkidle` in new specs.

## PROGRESS line
```
- **P3 QA (a11y both themes + tests + verify):** WCAG 2.2 AA pass in dark and light (docs/gates/a11y-1122.md).
  - Fixes: bullet letters by contrast (ink.ts, ≥ 5:1 on every GTFS colour); page-reveal name in --sg-ink (1.3 → ≥ 3.2:1 by day); h1-focus fallback no longer steals focus; keyboard trips back to the map focus the zone key left; the phone sheet collapses on focus-out; zone keys clear of the sheet; scroll-padding under the fixed bars; map canvas aria-hidden; footer copy from content.
  - Playwright 52/52 on a prod build: smoke, no-WebGL, no-JS, reduced motion, keyboard on C4's travel, a11y + axe both themes, home + "subway hidden at rest" pixel check, travel. The never-finishing request is troika's terminated blob-worker probe, not a bug. The zone-key strip folds away during trips.
  - `scripts/verify.mjs`: typecheck, build, offline data checks, lock + next start, suite, Lighthouse. verify ALL PASSED on next@6bca317. Lighthouse mobile: / perf 96, /about 92; a11y, BP and SEO 100.
```
