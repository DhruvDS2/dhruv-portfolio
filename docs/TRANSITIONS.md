# TRANSITIONS.md: the station dive page layer

Lane S2 (docs/TRANSITIONS-RUN.md §A). This file covers the measured references, the timeline, the API and how S1, S3, S4 and S5 plug in. Code: `packages/ui/src/transition/*`, exported from `@dhruv/ui`. Demo: `/dev/transition` (dev only).

## 1. References (details.so), measured

We copy the pacing, not the visuals. Numbers marked *source* come from the captured code; *observed* means from the recording or the capture's runtime notes.

| Reference | What the transition is | Timing and easing | We take | We leave out |
|---|---|---|---|---|
| [Tomoya Okada](https://www.details.so/inspo/tomoyaokada-69mk94), main reference | Category → category: a full-bleed preview clips open, the route changes, then the hero crops into a header band above the category copy and list | *source* (`4840d5dd…js` 246–284): image `clip-path` → `inset(0 0 21% 0)` (25% under 767px), **0.9 s power4.out**; progress-bar clip `inset(0 0 0 100%)` and title `y: -100%`, **0.5 s power4.out**, both starting with the image (`"<"`); `router.push` fires when the 0.5 s wipe ends, i.e. **mid-clip**; image scale scrubbed 1.2 → 1. *observed*: clip at `inset(0 0 15.68%)` when the URL changed; the new page's SplitText starts ≈1220 ms after mount; hero parallax 300 px over 2000 px of scroll | The shape of our two phases: full-bleed, then fold into a header band with a hard horizontal edge and the title and content below it. The URL changes *during* the motion (ours: at FOLD start) | Scroll-scrubbed trigger (ours is a click), power4.out for the main move (our camera moves too, so we use an in-out), photography, the progress bar |
| [ONTO](https://www.details.so/inspo/studio-onto-swzj3c) | Work grid → case: the clicked tile grows from its own rect to 100vw × 100vh, with a pre-mounted big title in it | *source* (`66023624…js` 16549–16656): tile `x/y/width/height` from `getBoundingClientRect()` to the viewport, **2 s** CustomEase "custom"; siblings fly ±100vw/vh in 2 s and fade in 1.2 s; title fade 0.6 s; caption 0.2 s power3.inOut; inner image `y` → 65% (80% mobile) in 1.8 s; case metadata fades 0.6 s **after** the expand completes (sequential); Lenis stopped during. *observed*: the URL changes at click | Grow from the element's own screen rect (ours: the label slab via `getLabelRect`); the big title already sits inside the growing layer and scales with it; content waits until the growth is done | 2 s (too slow for navigation; ours 0.95 s), width/height tweens (layout; ours is clip-path), flying siblings |
| [Jam Area](https://www.details.so/inspo/jamarea-grtlz5) | Home → project: GSAP Flip moves the thumbnail into a fixed overlay, a dark background slides up, title lines stagger in, then the image Flips into the project hero | *source* summary: CustomEase "butter" `M0,0 C0.7,0 0.05,1 1,1` (= cubic-bezier(.7, 0, .05, 1)); Flip **1.25–1.35 s**; background and title lines **0.05 s** stagger from `translateY(-500%)`; page dim 2 s power4.out; the overlay is mounted once, globally, in the layout | A strong in-out for the shared move, the same family as our `(.76, 0, .24, 1)`. The overlay lives in the layout, not the page, so it survives the route change (our `StationOverlay`) | Brightness dimming (a filter, not transform/opacity), the image Flip |
| [Exo Ape](https://www.details.so/inspo/exoape-e8b45f) | Menu overlay: an angled clip reveals a dark panel while the page underneath tilts away; close is the mirror | *source* summary: **1 s** CustomEase `M0,0 C0.496,0.004 0,1 1,1` for the clip and the page; links stagger **0.1 s**, 1 s each, `yPercent` 100 → 0 with ease-out `M0,0 C0,0.202 0.204,1 1,1`; primary links start at 0.5 s, socials at 1 s; close reverses the same states; a 1 s guard blocks overlapping toggles | Back is the exact reverse of the same states. In-out for the clip, out-ease for the staggered rows. An interrupt rule (ours: `finishPhase`, then retarget) | Rotation and scale 1.3 on the page, the 1 s length |
| [Cyd Stumpel](https://www.details.so/inspo/cydstumpel-xmhexv) | Archive → project with native View Transitions: year, title and media morph into the project hero, the root cross-fades | *source* summary: `view-transition-name` from `data-vt` on year, title and media; root `concaveOut/concaveIn` **0.6 s** `var(--ease-in-out-circ)` (the variable's value was not read); navigation delayed **100 ms** after click; temporary names cleared after 400 ms; scroll effects gated by `prefers-reduced-motion: no-preference` | The title as a shared element across routes (our slab label → big section name). Persistent named chrome. Gate every motion on reduced motion | The View Transitions API: the browser owns its clock, so the r3f camera can't share one timeline with it. The 3D "concave" root |

**Summary.** The main move runs 0.9–2 s; ours is 0.95 s (DIVE) + 0.8 s (FOLD). Each reference uses a strong in-out for the shared move: Jam `(.7, 0, .05, 1)`, Exo `(.496, .004, 0, 1)`, Cyd in-out-circ, ours `(.76, 0, .24, 1)`. Out-eases are kept for the content reveal, with a 50–100 ms stagger: Jam 0.05, Exo 0.1, ours 0.07. Two references change the URL mid-motion (Okada mid-clip, ONTO at click); ours changes at FOLD start. Content waits for the main move (ONTO, Exo); ours starts the rows halfway through FOLD. The details MCP has no "collections" tool (decision #11), so these are logged here and in docs/INSPIRATION.md.

## 2. The timeline

One gsap timeline, built by `buildStationTimeline`. Each phase is **one tween of a progress proxy**. Its setter writes the DOM (only `clip-path`, `transform` and `opacity`) and calls `camera.setDivePose()` with the **same eased number in the same frame**. So the camera and the page can't drift, and seek, scrub and interrupts render correctly, because the work happens in setters, not callbacks. All durations and eases come from `TRANSITION` (`@dhruv/city/constants`, frozen).

| Phase | Time (ENTER / BACK) | What moves | Ease |
|---|---|---|---|
| `dive` | 0 → 0.95 s | Overlay `clip-path: inset(slab rect → 0 round 4px → 0)`. Section name: translate from the slab centre to the viewport centre, scale from slab-size (fits 80% × 62% of the slab) to 1. Teal tint (`COLORS.slab`) opacity 0.95 → 0.25. Camera `{ dive: 0 → 1, band: 0 }` (dolly ×3, pitch → −60°) | `easeInOut` (.76, 0, .24, 1) |
| `fold` | 0.95 → 1.75 s | Band wrapper `scaleY(1 → bandPx / H)`, origin top; counter-scaled content `scaleY(1 / s)` about its centre, so the name rides up undistorted and stays centred in the band. Tint 0.25 → 0 (the band ends as a transparent window). Name fades over fold progress 0.4–0.9. Panel `translateY(H − band → 0)`: its 3px white top rule *is* the band's bottom edge. Band content (Back pill) fades over 0.6–1. Camera `{ dive: 1, band: 0 → 1 }`. `frameBand(id, band)` at start, `setRenderRegion(band)` at end | `easeInOut` |
| rows | 1.35 s → tail | Each `[data-station-row]` in the first screen: `translateY(14px → 0)`, opacity 0 → 1, `TRANSITION.stagger` (70 ms) apart, starting halfway through FOLD; each row takes the other half (0.4 s). At most 8 slots; rows below the first screen are placed at once | `easeOut` (.22, 1, .36, 1) |
| `unfold` | 0 → 0.65 s | FOLD backwards: same states, same ease. `setRenderRegion(null)` at start; rows reset hidden at the end | `easeInOut` |
| `undive` | 0.65 → 1.5 s | DIVE backwards, shrinking onto the slab's **map-pose** rect; overlay hidden at the end | `easeInOut` |
| `ride` | (between) | Page → page only. `options.ride` is added here; default an instant cut (decision #10) | (S4's ride) |

Labels: `"<phase>"` at each start and `"<phase>:end"` at each end. ENTER ends at 2.24 s, after the rows tail; `fold:end` is at 1.75 s.

**Reduced motion** (`reducedMotion: true`): the whole sequence becomes one `TRANSITION.reducedMotionFade` (0.2 s) crossfade. The camera cuts to the end pose at t = 0. Entering, the page fades in from 0 in its folded state; with no clip, fold or stagger. Leaving, the page fades out, then rests at "map". Callbacks still fire in order: every phase but the last starts and ends at 0, and the last ends at 0.2 s. So the shell's "URL at FOLD start, focus at FOLD end" logic stays the same.

**Deep link** (`deepLink: true`): the end state is applied synchronously inside `buildStationTimeline`, with no animation and no flash: camera pose, `frameBand`, `setRenderRegion`, then panel, rows and overlay. The returned timeline has zero duration; its callbacks fire at time 0 on the next tick. `StationPanel` server-renders the folded state, so a deep link with no JS already looks right.

## 3. API

```ts
import {
  StationLayer, StationOverlay, StationPanel,             // client components
  buildStationTimeline, ENTER, BACK, PAGE_TO_PAGE,          // the timeline
  finishPhase, phaseAt, sequenceTo, STATE_AFTER, POSE_OF,   // orchestration helpers (S4)
  applyStationState, bandRect, createStubCamera,
  type StationCamera, type BuildStationOptions, type StationLayerHandle,
} from "@dhruv/ui"

buildStationTimeline({
  gsap,         // the gsap instance: `import { gsap } from "gsap"`, or `(await import("gsap")).gsap` on the first nav intent
  phase,        // TransitionPhase | readonly TransitionPhase[]: ENTER, BACK, PAGE_TO_PAGE, or sequenceTo(from, to)
  id,           // SectionId entered (dive/fold); also left by unfold/undive unless fromId is set
  fromId?,      // page → page: the station unfold leaves
  fromRect?,    // ScreenRect | null | () => ScreenRect | null: the slab in the MAP pose (dive origin, undive target).
                //   Resolved lazily when that phase first renders; null → camera.getLabelRect(id) → a 20px centred rect
  camera,       // StationCamera
  layer,        // StationLayerElements | () => … (handle.elements()); retried every frame until present
  rows?,        // ArrayLike<HTMLElement> | () => …; cached once non-empty
  label?,       // big section name, written when DIVE first renders (page → page)
  reducedMotion?, deepLink?, ride?, paused?,
  onPhase?,     // (phase, "start" | "end") => void
}): gsap.core.Timeline   // plays on the next tick unless paused
```

- **Why `gsap` is an option:** `@dhruv/ui` has no `"sideEffects": false`, so a static gsap import in the package shipped gsap (≈27 KB gz) to every page that imports anything from the `@dhruv/ui` barrel. Measured on `/`: 182.8 KB gz eager JS before this lane, 214.3 KB with a static import, **187.0 KB with the injected instance** (+4.2 KB, no gsap). The package imports gsap types only.
- **`StationCamera`** = `Pick<CityApi, "getLabelRect" | "frameBand" | "setRenderRegion">` + `setDivePose(id, { dive, band })`. The timeline calls `setDivePose` every frame with already-eased values; the camera only maps the pose to a transform and calls `invalidate()`. It never runs a tween of its own.
- **`StationLayer`** (overlay + panel), props `{ ref, label, initial: "folded" | "map", band, className, overlayClassName, children }`. The handle has `elements()` and `rows()`. Mark staggered rows with `data-station-row`.
- **`StationOverlay`**: fixed, `aria-hidden`, `pointer-events: none`, `z-40` by default. The label's text node is managed imperatively (prop or the timeline's `label`).
- **`StationPanel`**: in flow. A transparent band window (`38vh`, or `30vh` under 768px, from `TRANSITION`), then the solid panel (`COLORS.bg`, 3px `#FFFFFF` top rule, `min-height: 100vh − band`). `initial="map"` hides it below the viewport in a layout effect (client navigations). The default, `"folded"`, is the server HTML.
- **Helpers:**
  - `finishPhase(tl)` jumps to the current phase's end, firing its callbacks, pauses, and returns the resting state.
  - `sequenceTo(from, to)` returns the phases between two resting states.
  - `phaseAt(tl)` returns the active phase.
  - `applyStationState(els, state)` puts the layer in a resting state with no animation.
  - `bandRect(W, H)` returns the band in viewport px.

## 4. Integration (who calls what)

- **S1 (camera, `packages/city/src/travel/dive.ts`):** implement `StationCamera` on the City ref.
  - `setDivePose(id, { dive, band })`: interpolate from the map pose to `TRANSITION.diveZoom`× into the station at pitch `TRANSITION.divePitch` for `dive`. Then for `band`, shift the station from the viewport centre to the band centre (`setViewOffset` or a target offset). Call `invalidate()`. Both values arrive already eased: don't ease again, and interpolate zoom geometrically (`diveZoom ** dive`), as the stub does.
  - `frameBand(id, rect)`: store the band rect and resolve at once (the timeline drives the move).
  - `setRenderRegion(rect | null)`: scissor to the band at 30fps / full canvas.
  - `getLabelRect(id)`: once a page is open, return the slab's **map-pose** rect (the undive target); see the handoff.
- **S3 (page shell, `(sections)/layout.tsx`):**
  - Mount `<StationOverlay>` once in the layout, so it survives route changes.
  - Each page renders `<StationPanel band={backPill} initial={arrivedByDive ? "map" : "folded"}>{sign, h1, content}</StationPanel>`, with `data-station-row` on the sign and the content rows. The h1 needs `tabIndex={-1}`.
  - Handle `onPhase("fold", "start")` → URL, and `onPhase("fold", "end")` → `h1.focus({ preventScroll: true })`.
  - Deep link: build with `deepLink: true` (or do nothing: the server HTML is already folded) and skip the focus.
- **S4 (orchestration, `apps/web/src/lib/travel.ts`):**
  - Use one master timeline: `buildStationTimeline({ gsap, phase: PAGE_TO_PAGE, id: next, fromId: current, ride, fromRect: () => city.getLabelRect(next), layer: () => ({ ...overlay.elements(), ...panel.elements() }), rows: () => panel.rows(), label })`.
  - From the map: `phase: ENTER`. Back: `phase: BACK, fromRect: rectCachedAtDive`.
  - Interrupt: `const rest = finishPhase(tl)`, then build `sequenceTo(rest, target)`.
  - Scroll to the top instantly before building; the fold assumes `scrollY = 0`.
  - Update `setRenderRegion` on scroll, since the band rect moves; that's the PERF item.
- **S5 (phone):** works as is. The band is 30vh from `TRANSITION.bandVhPhone` (`docs/screens/s2/phone-enter-strip.png`). For the tapped station, pass a 20px rect as `fromRect`; `centreRect` is the fallback.

## 5. Demo and strips

`/dev/transition` (it 404s in production) has:
- a fake dark-grid map with a CSS-3D plane, driven by `createStubCamera`
- a fake teal label slab
- buttons for **dive**, **fold**, **back** and **next** (page → page with an instant-cut stub ride)
- reduced-motion and deep-link toggles
- the phase, state and URL, plus a call log

`?at=about` deep-links. `window.__stationDemo` exposes `reset`, `run`, `seek` and `set` for captures.

Strips (Playwright, 1440×900 unless noted):
- `docs/screens/s2/dive-strip.png`
- `docs/screens/s2/fold-strip.png`
- `docs/screens/s2/reverse-strip.png`
- `docs/screens/s2/reduced-motion-strip.png`
- `docs/screens/s2/phone-enter-strip.png` (390×844)

## 6. Known gaps

- Waiting on S1: the real camera; the stub's dolly is a CSS plane. Pitch and zoom feel need checking on the r3f scene.
- The slab label (mono, uppercase) and the overlay name (display face) differ in font at the first frame. The 95% teal covers the slab, but S1/E could hide the 3D label at DIVE start.
- Two values have no `TRANSITION` constant, so they are derived from TRANSITION in `STATION_STYLE`: the row duration (0.4 s = fold × 0.5) and the row start (halfway through FOLD). If Dhruv wants to tune them separately, add `rowDuration` / `rowsAt` to `TRANSITION` (docs/handoffs/s2-to-i.md).
- `TRANSITION` has no tint or radius fields, so `0.95 / 0.25` and `4 → 0` live in `STATION_STYLE`.
