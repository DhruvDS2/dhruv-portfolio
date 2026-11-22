# Lane G (G3 + G4) → Lane I

From branch `lane/g-v2-g3-g4` (globe v2: G3 camera + interaction, G4 About UI; GLOBE-RUN.md).
Spec, research and the scroll rule: `docs/GLOBE.md` "G3 + G4". Package docs: `packages/globe/README.md`.
Captures: `docs/screens/g34/`. `npm run check` passes. No new dependencies, no package.json change.

## 1. BLOCKER for "works without WebGL" (site-wide, not this lane's files)
- **File(s):** `apps/web/src/components/hero/CityStage.tsx` (root layout's city canvas, Lane F/A)
- **Problem:** in a browser without WebGL (`--disable-webgl`, or `getContext("webgl*")` → null) the
  city's r3f `<Canvas>` throws `THREE.WebGLRenderer: Error creating WebGL context` and React unmounts
  the whole app after hydration: /about (and every page) ends up with ~70 characters of text. Not
  caused by this branch: the globe never mounts without WebGL.
- **Change:** probe WebGL before mounting the city canvas (same 10 lines as `useWebGL()` in
  `apps/web/src/components/globe/index.tsx`: create a canvas, `getContext("webgl2") ?? getContext("webgl")`,
  then `WEBGL_lose_context`), or wrap the Canvas in an error boundary that renders nothing.
- **Why:** RULES 11 / CLAUDE.md rule 4. The globe island itself was checked with WebGL denied to its
  probe only (`nowebgl-desktop.png`: strip + card, no stage) and with JS off (`nojs-desktop.png`:
  10 strip links + the "now" card, the empty stage hidden by a `<noscript>` style).
- **Blocking?** Yes for the no-WebGL guarantee; no for merging this branch.

## 2. Copy: move the globe's UI strings into content
- **File(s):** `apps/web/src/content/pages.ts`, `apps/web/src/components/pages/about/TheLine.tsx`
- **Change:** add `pageLabels.about.globe` with the values in `apps/web/src/components/globe/labels.ts`
  (`list`, `views`, `world`, `usa`, `stop`, `of`, `hintPointer`, `hintTouch`), then in TheLine pass
  `labels={{ ...pageLabels.about.globe, now: pageLabels.about.now }}`. Optionally delete the defaults.
  ```ts
  globe: {
    list: "Cities I've lived in, in order",
    views: "Globe view",
    world: "World",
    usa: "USA",
    stop: "Stop",
    of: "of",
    hintPointer: "Drag to turn · pinch or ⌘/Ctrl + scroll to zoom",
    hintTouch: "Swipe sideways to turn · pinch to zoom",
  },
  ```
- **Why:** RULES 13 (copy lives in content); this lane may not edit content/*.ts. None of these is a
  personal detail or a number.
- **Blocking?** No.

## 3. Decision for Dhruv: selecting a stop doesn't scroll the page
- **Spec:** GLOBE-RUN "Click a stop or a strip item: … the matching About chapter scrolls into sync",
  and the stub's comment "the globe scrolls to it on click".
- **Built:** a click on the globe or the strip (or ←/→) flies the globe, sweeps the line, slides the
  card in and marks the chapter (`data-active`, the same tint as `:target`), but doesn't move the
  page. The card's city and every strip link are real `#chapter-<id>` links that jump to the chapter.
  The other direction is live: scrolling a chapter to the reading line makes it the active stop.
- **Why:** the globe sits above the chapters, so scrolling to a chapter on click would carry the globe
  (and the card that just slid in) out of view mid-flight. Keeping both visible is the Iceberg /
  Horizonte pattern the references measured.
- **To switch to the literal spec:** in `select()` (components/globe/index.tsx), for sources `"globe"`
  and `"strip"`, add `document.getElementById("chapter-" + stop.id)?.scrollIntoView({ behavior: "smooth" })`
  and set `syncPausedUntil.current = performance.now() + 1500`.
- **Suggested decisions.md row (#34):** "About globe: selecting a stop marks + links its chapter but
  doesn't scroll the page (keeps the globe and card in view); scroll → active stays. One-line switch
  in AboutGlobe `select()`."

## 4. `app/(sections)/about/page.tsx`
- No change needed (the globe mounts through TheLine). Nothing to merge with the metadata lane.

## 5. Contract
`<AboutGlobe stops activeId onActiveChange />` is unchanged; two optional props were added:
`cards` (one server-rendered `GlobeCard` per stop) and `labels`. `AboutGlobe` is now a client
component; it imports `@dhruv/globe` as types only, and the canvas through `next/dynamic`.
`@dhruv/globe` gained `controls`, `intro`, `onInteract` and the handle's `flyTo`, `flyToPreset`,
`focusStop`, `playIntro`, `stopAutoRotate` (G2 props unchanged; `controls` is off by default).
`/dev/globe?ctl=1` exercises the controls (`&intro=1` for the package intro, `&crop=1`).

## 6. Perf (docs/screens/g34/perf.g34.json; Apple GPU, ANGLE/Metal headless)
| | 1440×900 | 390×844 (DPR 2) |
|---|---|---|
| Globe draw calls per frame (median / max) | 6 / 6 | 6 / 6 |
| Globe frames/s while the idle spin runs | 60.5 | 60.5 |
| Frames drawn off-screen (scrolled to top) | 0 | 0 |
| Canvas before the stage nears the viewport | none | none |
- Phones use the 24,840-point lattice (canvas < 640 px) and DPR [1, 2].
- **/about eager JS** (`node docs/screens/g34/eager-js.mjs about` after `npm run build`):
  **184.5 → 187.8 KB gzip (+3.3 KB)**; three.js is not in it (`threeInEager: []`). The globe chunk
  loads only when the stage is within 400 px of the viewport.
- `npm run shots -- --task g34 --path /about`: `grid.png` / `perf.json` (top of the page, globe not
  mounted yet; the 26 draw calls there are the city canvas).

## 7. Captures (`docs/screens/g34/`)
- `about-desktop.png`, `about-mobile.png`: /about with the globe after the intro settles.
- `intro-desktop.png`, `intro-mobile.png`: frame strips of the intro (leg-by-leg draw, camera follow,
  settle on Dallas).
- `usa-desktop.png`, `usa-mobile.png`: frame strips of a World → USA fly-to.
- `stop-desktop.png` (strip stop 03 Mumbai: line lit to it, the rest at 30%, card),
  `reduced-desktop.png`, `reduced-usa-150ms.png` (a cut, no flight), `nowebgl-desktop.png`,
  `nojs-desktop.png`, `touch-mobile.json` (scroll-hijack check), `grid.png` + `perf.json` (shots).
- Re-run: start one server, then `node docs/screens/g34/strips.mjs --url http://localhost:<port>`.
  Per-frame `f-*.png` files are deleted after composing (not committed).

## 8. Placeholders still visible on /about (from content, never invented)
- Card + chapter for 9 cities (all but Dallas): years `[PLACEHOLDER]`, one line `[PLACEHOLDER]`.
- Photo `[PLACEHOLDER]` for all 10 cities (card and chapter). Needs: `places[].years`, `.blurb`,
  `.photo`/`.caption` in content/site.ts (CONTENT.md).

## 9. PROGRESS.md line (under "Lane G v2")
- **G3 + G4 (`lane/g-v2-g3-g4`):** the About globe is live on /about: drag with inertia, pinch / ⌘-Ctrl+wheel zoom (1–4.5×; a plain wheel scrolls the page), 2°/s idle spin that stops on first interaction, World/USA fly-tos and stop flights (1.1 s, ease [.76,0,.24,1]; the line sweeps to the stop, later legs at 30%), a first-view intro (0.25 s per leg with a camera follow, settles on Dallas), reduced motion = cuts; phones never lose page scroll (touch-action pan-y + sideways-intent test, verified with real touch gestures). G4: lazy client-only canvas (no three.js in /about's eager JS, +3.3 KB gz), World/USA chips, a subway strip of the 10 stops (links to the chapters, swipeable, ←/→ + aria-live), a server-rendered chapter card ([PLACEHOLDER]s kept), two-way chapter sync. 6 draw calls, 60 fps at 1440×900 and 390×844, 0 frames off-screen. Shots: `docs/screens/g34`.

## 10. docs/INSPIRATION.md rows (new subsection under "Used in the build")
```md
### Globe v2 G3 + G4 (lane g34, 2026-11-22)
| Site | Category | What we took | Where in the code |
|---|---|---|---|
| Seasats (details: seasats-b51c6c) | 3D globe | Drag inertia: ×0.9/frame → τ 0.16 s coast; release velocity from the last 100 ms | `packages/globe/src/controls.ts` (inertia), `constants.ts` CONTROLS |
| Dub (dub-95cc6f) | 3D globe | Idle auto-rotate that stops once the visitor takes over; the section crop | `controls.ts` (idle spin), `components/globe/index.tsx` FRAMING |
| Flabbergast / World (flabbergast-unvlpn) | 3D globe | Select = stop the spin + a ~1 s camera tween to the place | `controls.ts` focusStop / fly |
| Iceberg (icebergdoc-9rmhp1) | 3D, Portfolio | List ↔ globe sync with one active marker | `components/globe/index.tsx` (select, chapter observer) |
| Horizonte Village (horizonte-village-xlynia) | Map | Numbered strip of places under the map, active in full ink | `components/globe/index.tsx` (strip) |
| Heidelberg Materials (heidelbergmaterials-yh1qyp) | 3D | ctrl+wheel as the zoom modifier; a plain wheel stays the page's | `controls.ts` onWheel |
| Alexandre Araujo, About (alexandre-araujo-a4950e) | List, About | Scroll-driven active entry in full ink with a small date badge, the rest gray | chapter sync (`data-active`), strip active stop, `GlobeCard` "03 / 10" |
```
