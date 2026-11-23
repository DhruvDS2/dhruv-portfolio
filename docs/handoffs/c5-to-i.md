# Lane C5 (one-screen home + light/dark) → I

Branch `lane/c5-home-theme` (from `next` @b5bee97). City final run decisions 2, 3 (verify) and 7.
Captures: `docs/screens/c5/` (dark + light). Never merged by this lane.

**PROGRESS line (for Lane I to add):**
`Nov 22 · C5: "/" is one screen (no index below the hero; scrollHeight = innerHeight at 1440×900 and 390×844), light/dark theme (head script before paint, nav + phone-sheet toggle, remembered, follows prefers-color-scheme until chosen; app palettes, page reveal, poster loading state; scene uDay for land, labels, zones, project line) · docs/screens/c5`

## 1. Home = one screen (decision 2)
- `app/page.tsx`: hero copy + fade only (`<main data-home>`). `HomeSections` and `SectionBody` (Lane PA's
  section teasers; only the home index used them) are deleted; `.sg-index*` styles and
  `UI_COPY.openPage` are gone. No facts were removed: every section is still its own route.
- `globals.css`: `html:has(main[data-home])` (and its body) is `height: 100%; overflow: hidden;
  overscroll-behavior: none`: no scroll, no rubber-band, no scroll chaining, with or without JS.
- Phone: `<PhoneNav>` drops its in-flow spacer on "/" (the sheet lies over the bottom of the map; the
  map's phone framing already leaves FRAMING.phoneSheetPx for it). Safe areas: the hero copy keeps
  `env(safe-area-inset-top)`, the sheet `env(safe-area-inset-bottom)`, viewport-fit stays `cover`.
- Kept: the skip link (on "/" it lands on the hero copy, which has no links: the keyboard test now
  checks "next Tab stop is in the content" on /about), ZoneKeys, the phone sheet, the no-WebGL
  poster, and the no-JS nav (desktop band + phone chips are plain links).
- `CityStage` "/" mode comment updated (absolute, the whole viewport, never scrolls).

## 2. Lines hidden at rest (decision 3): NOT verified, C4 is held
On this branch the subway ribbons, trains and entrance dashes are still drawn at rest (see
`home-desktop-*.png`). When C4 lands, check on "/" at rest: no `SubwayLines`/`Trains`/`Entrances`
pixels. Suggested test (tests/home.spec.ts): read a CityApi/debug flag C4 exposes for the subway
layer opacity at rest, or sample the canvas over a known line (e.g. the 7 across the East River).

## 3. Light / dark (decision 7)
**State, no flash.** `apps/web/src/lib/theme-init.ts` → `THEME_INIT_SCRIPT`, inlined first in `<head>`
(before the WebGL probe). It sets `<html data-theme>` from `?theme=dark|light` (one visit, not saved:
for captures/QA), else `localStorage["dp-theme"]` (try/catch), else `prefers-color-scheme`. React never
renders the attribute (removed `data-theme="dark"` from the JSX), so hydration never resets it.
Without JS the attribute is absent and the `--sg-*` tokens follow the OS through
`@media (prefers-color-scheme: light) { :root:not([data-theme]) … }`.
`lib/theme.ts` (client): `useTheme()` (useSyncExternalStore over a MutationObserver), `chooseTheme()`
(attribute + storage + `<meta name="theme-color">`), and it follows OS changes live until a choice
is saved. `viewport.themeColor` is per-scheme; `colorScheme: "dark light"`. The switch is instant
(no tween anywhere), so reduced motion is a cut by construction.

**Toggle.** `components/theme/ThemeToggle.tsx`: a `<button type="button" aria-pressed>` named
"Light mode" (UI_COPY.themeLight; pressed = light). Desktop: a 20px half-filled disc (route-bullet
size, ink colour) at the right end of the signage band, after the Sections nav (outside the landmark),
32px target, `aria-label` + `title`. Phone: the last row of the expanded sheet (disc + "Light mode",
48px). The disc turns over from `html[data-theme]` in CSS, so it's right before hydration. No JS: an
inert button. The band's gaps tighten below 1024px (labels `nowrap`) so the six routes + toggle stay
on one line at 768px (measured: band inner 768/768, toggle right edge 744). The global `:focus-visible`
ring now uses `--sg-ink` (the legacy `--ink` followed the old paper theme, which without JS no longer
matches the signage palette). details.so reference: Maria Vasilyeva (mariavasilyeva.com, Navigation): take = a quiet
control at the edge that states its state; leave = the handwritten circling. **For INSPIRATION.md.**

**Tokens (packages/ui styles.css).** Dark unchanged. Light: `--sg-bg #E4E8EC`, `--sg-ink #14171A`
(14.6:1), `--sg-ink-2 #4F5862` (5.9:1), `--sg-rule #14171A`, `--sg-chip-line #B9C1CA`. New tokens used by
the app: `--sg-line-rgb` (255 255 255 / 20 23 26: every former `rgba(255,255,255,a)` / `white/[a]`
hairline is now `rgb(var(--sg-line-rgb)/a)`, same alpha), `--sg-raised`, `--sg-scrim`, `--sg-veil` (ride
HUD), `--sg-panel-rule` (S2/S3 panel's 3px rule: white at night, ink by day). A subtree can pin the
night palette with its own `data-theme="dark"` (`:root, [data-theme="dark"]`).
**THEME.light in constants.ts (tuning, recorded):** bg `#E4E8EC` (= --sg-bg, so the hero fade meets
the canvas), land `#F1F3F5` (lighter than the water), water `#D3DAE1`, haze `#C9D2DB`, ink2 `#4F5862`;
building values untouched for C2. Scene light companions that aren't THEME tokens:
`THEME_SCENE.light` in `packages/city/src/theme.ts` (marker/edge teal `#17806A`, zone tint, slab band,
casing, coast).

**What flips in light mode.** Page background, nav band + rule, chips, notice badge (yellow both),
hero copy + fade, zone keys, phone sheet (+ scrim, current chip), section shell (band rule, panel,
sign, footer), every page body's hairlines/outlines, the ride HUD, S2's page reveal (panel + rule via
CSS vars in `transition/style.ts`; the tint stays the teal slab and the big name its light ink: the
dive starts from the teal slab in both themes), the 404, the poster's background colour, the canvas
clear colour. Scene (`themeUniforms.uDay`, same uniform object in every material):
`Boroughs` (land fill → THEME.light.land at 0.92, coast dashes ink-grey), landmark label ink +
marker teal (`labels/config.ts`, `markers.ts`, `LandmarkLabels.tsx`: colours only), zones (ground tint
alpha-blended instead of additive, deep-teal edges, slab side band), project line + stations + labels.
`SectionSlabs.tsx` is unchanged on purpose: the slab face stays teal with light text in both themes.
**Provisional, City.tsx:** besides `theme` → `setTheme()` (useLayoutEffect) and the clear colour
(`palette(theme).bg`, canvas style + `<color attach="background">`), the `look` props passed to
`<GridPlane>` take day values (plane = THEME.light.water at 0.85, grid = ink). That's C4's area (GridPlane
props, not the file): without it the day water was a mid-grey slab. C4 can replace it with uDay.

## 4. Still wrong in light mode (owners)
- **C2 Buildings/windows/fog/street lights:** buildings are still the night greys (dark blocks on light
  land, see `home-desktop-light.png`); windows still lit. Needs `uDay` mixes to THEME.light
  top/topTall/roof/sideA/sideB, windowsLit 0.05, fog → THEME.light.haze. Landmark labels (dark ink by
  day) read badly on the dark blocks until then.
- **C3 Landmarks:** iconic models + crowns are night-only; decide the crown glow by day (off or dimmer).
- **C4 Subway/slabs:** ribbons' lane-gap casing (COLORS.lineGap, near-black), entrances, trains, the slab
  fill/edges/shafts. Line colours themselves must stay the GTFS hexes. Also replace my GridPlane look
  props above.
- **C1 Haze:** the point field / silhouettes need the day haze (THEME.light.haze) and no dim lights.
- **Globe (/about):** kept night on purpose: the stage has `data-theme="dark"` (a night panel in the
  light page; its chips/hint use night tokens). GLOBE_COLORS are tuned for the night background.
- **Poster:** both stills are night renders. No-WebGL visitors in light mode get the night still; with
  WebGL the light loading state is the flat day background (no night flash). Re-run
  `scripts/poster.mjs` for day stills once C2–C4's light materials land (it has no theme option:
  needs `colorScheme` or `?theme=light`, not this lane's file).
- **The OG card** (`/dev/og`) is pinned to night (`data-theme="dark"`).

- **Legacy /now and /uses** still use the v0.2 paper tokens (`--muted`, `--line`); with JS they follow
  `data-theme`, but with no JS on a dark OS they get the light paper values (`:root`). Niche; noted.
- **Pre-existing, not C5:** /about overflows horizontally at 768px (a `dd` in the About body reaches
  805px; Lane PA's page). "/" has no overflow at 768.

## 5. Requests for Lane I
1. **Harness defaults (important):** Playwright's default `colorScheme` is **light**, so after this merge
   `scripts/shots.mjs`, `poster.mjs`, `og.mjs`, `verify.mjs` and the Playwright suite render the LIGHT
   theme unless told otherwise. For night captures pass `colorScheme: "dark"` in `newContext` (or add
   `?theme=dark`). Suggest a `--theme dark|light` flag in shots/poster (default dark). The test specs
   here don't depend on the theme except `tests/home.spec.ts`, which sets it per test.
2. PROGRESS line above; INSPIRATION.md entry (§3 Toggle); DESIGN.md §2: add the light tokens.
3. decisions.md (safe defaults taken, GO WIDE):
   a. toggle = one "Light mode" toggle button (aria-pressed), icon-only in the desktop band, a row in
      the phone sheet; b. storage key `dp-theme`, `?theme=` override not saved; c. no JS follows the OS
      via CSS; d. instant switch (no tween); e. globe stays night; f. night poster kept until a day
      capture; g. SectionBody deleted with the home index (dead code; git has it);
      h. City.tsx day `look` props for GridPlane (provisional for C4).

## 6. Tests
`tests/home.spec.ts` (new): one screen at 1440×900 and 390×844 (scrollHeight === innerHeight,
scrollWidth === innerWidth, scrollTo/wheel can't move it, before and after the map draws), no index on
"/", section routes still scroll; theme: first visit follows prefers-color-scheme (dark, light), the
attribute is set before `<body>` exists (no flash), nav toggle by keyboard (Space) flips + saves +
rewrites theme-color + survives navigation + beats the OS, OS changes followed live until chosen,
`?theme=` not saved, storage that throws, phone sheet row (≥ 44px), reduced motion instant, no-JS
(tokens follow the OS, toggle inert, still one screen).
Updated: `tests/keyboard.spec.ts` (toggle is Tab stop 9, zone keys 10–15, nothing after; skip link
checked on "/" and /about), `tests/nojs.spec.ts` (nav links replace the home index),
`tests/a11y.spec.ts` + `tests/smoke.spec.ts`: the `networkidle` waits are capped at 5 s. A `blob:`
request (a worker) never finishes, so uncapped they each hung until the test timeout (4–10 min).

**Results** (against `next start` of this branch, port 3150, GPU Chromium; Playwright's default
colour scheme = light): home.spec 14/14 + nojs.spec 3/3 (26 s); keyboard.spec 9/9 (2.0 min);
a11y.spec 5/5 (4.6 min; includes the contrast audit of every route, desktop + phone, in LIGHT).
Dark scheme (`colorScheme: "dark"` config override): a11y every-route + axe and smoke (both tests) 4/4 (5.8 min).
Not run here: travel.spec (C4's), reduced-motion.spec, nowebgl.spec. `npm run check` passes.
