# GLOBE.md: About globe v2 (research + measured specs)

Lane G v2 (G1 data + G2 render), Nov 22, 2026. Spec: docs/GLOBE-RUN.md. Research ran on the
details MCP. There is no collection tool (decision 11), so the "Globe" collection lives here and
in docs/INSPIRATION.md (rows handed to Lane I in docs/handoffs/gv2-to-i.md). We take ideas and
numbers, never code or assets; no reference image is committed.

Searches: the three given references, then "globe", "world map", "travel timeline" and
"location pins". Five extras were picked from those results.

## References

Each line: **Reference → what we take → what we leave out.** Numbers are measured from each
reference's verified source (details evidence), not eyeballed.

### Given
1. **Cloudflare "Region: Earth"** ([details](https://www.details.so/inspo/cloudflare-20cde6)) →
   dotted land as ONE instanced cloud from packed int16 xyz (16,098 dots, radius 0.99); markers
   and arcs appear by camera-facing hysteresis (enter at n·v > 0.12, stay while > 0.02); arcs are
   raised curves (parabolic outward offset over 20 steps) that grow in 1.5 s and retract in
   0.55 s, cubic ease-out; the globe is clipped by its section (500 px tall desktop, 420 px
   mobile); an IntersectionObserver (160 px rootMargin) switches continuous ↔ on-demand
   rendering; reduced motion stops auto-rotate → leave out: the orange land tint, depth fog and
   graticule, HTML icon markers, tube-geometry arcs (we use screen-space ribbons), floating
   callouts (sin bob ±6 px), the 0.97 → 1 entrance scale.
2. **Heidelberg Materials CCUS** ([details](https://www.details.so/inspo/heidelbergmaterials-yh1qyp))
   → the point-cloud land in a custom vertex shader that displaces points along their normal
   and sizes them by depth (up to 50k particles; capped at 8k ≤ 1024 px wide); the cursor makes
   the land react; zoom is 0.95^delta with a 10× multiplier on ctrl+wheel (for G3) → leave out:
   noise/dispersion drift, focus blur (bokeh), the green gradient field, floating particles,
   glow, the damped DOM cursor.
3. **Dub "Our People"** ([details](https://www.details.so/inspo/dub-95cc6f)) → the globe sits
   absolutely behind its section and is cropped by it (max 440 px wide); 17,000 map samples;
   markers projected each frame with a depth + silhouette occlusion test and a 150 ms opacity
   fade; drag via a spring (mass 1, tension 280, friction 60) that keeps its offset on release;
   auto-rotate 0.002 rad/frame (≈ 0.12 rad/s) (G3) → leave out: flags, the pale diffuse
   lighting and soft halo, the CSS mask fade (we crop hard at the section edge), the white theme.

### Extras (5 best of the four searches)
4. **Flabbergast / World** ([details](https://www.details.so/inspo/flabbergast-unvlpn)) → square,
   crisp, flat markers and thin diagram lines on a sphere; a per-frame raycast against the sphere
   hides back-side markers; select = stop auto-rotate + a 1 s camera tween; OrbitControls
   damping 0.05, autoRotateSpeed 0.4 → leave out: cyan, the graticule and continent outlines,
   the stats panel.
5. **Seasats missions** ([details](https://www.details.so/inspo/seasats-b51c6c)) → one route line
   per journey with markers at its stops; drag at 0.005 rad/px with inertia decaying ×0.9 per
   frame; "animate to rotation" by lerp until within 0.01 rad; on phones a swipeable card row
   under the globe drives the highlight (G3/G4) → leave out: the textured globe, the glowing
   atmosphere, photo bubbles on the globe, the body-scaling split modal.
6. **White Desert** ([details](https://www.details.so/inspo/white-desert-ebba29)) → a single flown
   route over a dark grayscale map: a dim base arc with the flown part drawn over it from 0 to
   100%, a small caps "starting point" label → leave out: cyan, the three-ring radar pulse
   (opacity 1 → 0 while growing 100% → 500%, reads as a glow), scroll scrubbing.
7. **Iceberg / Impact in action** ([details](https://www.details.so/inspo/icebergdoc-9rmhp1)) →
   list ↔ globe sync: hovering a row pans the globe to its place with a duration that scales with
   distance (5000 / r ms, r clamped 0.5–5) and switches that one marker to its active state while
   the rest stay grayscale (G3/G4) → leave out: Mapbox, the star field, coral row fills, photos.
8. **Horizonte Village** ([details](https://www.details.so/inspo/horizonte-village-xlynia)) → a
   horizontal strip of numbered places under the map, in sync with the pins; selecting a place
   draws its route (2 s forward, 0.5 s reverse); small uppercase mono place labels (G4 strip) →
   leave out: the raster map, serif type, hover photos, the drag cursor.

## Chosen direction
A dark, flat, diagram globe: about 40k pixel-sharp #3A3F47 squares on empty black, one 1 px
#2A2F36 silhouette line, and the ten cities as ONE subway line in the About accent (#F6BC26),
nine great-circle legs lifted in proportion to their length, white-ringed station dots with mono
numbers, names only around the active stop. Motion is only the line drawing, a hard red ring
pulse at Dallas and a subtle Heidelberg-style cursor lift; framing, flights and the strip are
G3/G4, which get clean props and an imperative handle.

## Fit check (DESIGN.md, RULES.md)
- **Color only means something.** Grayscale land and rim; the journey is the About route color
  (#F6BC26, the GTFS hex since decision 29; the About page's TheLine draws the same line in it);
  "now" is the GTFS 1 2 3 red (#D82233), the city's "you are here" mark. Nothing else has hue.
  `accent` stays a prop (the Metro3D mock used the Travel orange, now GTFS #EB6800).
- **No glow, bloom or halos.** Normal alpha blending only, no additive blending, no blur. The
  pulse is a hard-edged 2 px ring that only grows (and fades out at the end of each loop so the
  loop doesn't pop, like the city's pulse). Points are opaque squares snapped to the pixel grid.
  Label outlines are a hard 2 px knockout in the background colour (the mock's text stroke, the
  ribbon's casing), not a blurred halo.
- **Two typefaces.** Labels are self-hosted JetBrains Mono (troika SDF, 11 px), no CDN font.
- **Plain HTML first.** The canvas is decorative (aria-hidden unless given a label); the About
  page's numbered list stays the real content (RULES 11).
- **Reduced motion.** Line fully drawn, no pulse, no cursor lift; nothing animates.
- **Performance.** 6 draw calls (rim, land, line, stops, label outline, label fill); DPR capped
  at 2; renders on demand and pauses off-screen; 25k-point lattice on narrow canvases; 15.8 KB
  gzip data.
- **Real data only.** Natural Earth 110m via world-atlas 2.0.2 (decision 23) and the city
  coordinates already in content/site.ts. Years and blurbs stay placeholders (not used here).

## Measured spec (what G2 ships)

| Part | Spec |
|---|---|
| Land | Fibonacci lattice ("fibonacci-v1") tested against NE 110m land: **39,825** points of 138,000 (desktop), **24,840** of 86,000 (mobile, used when the canvas is < 640 CSS px wide). 99.06% agreement with the independent 1.25° global-land-mask grid. |
| Land points | `THREE.Points`, one draw call. Square, pixel-snapped (odd sizes on pixel centres, even on corners), size round(css × dpr). Facing size = 0.55 × the lattice's on-screen pitch, clamped to 1–2 CSS px: **2 px on desktop** (pitch 3.6 px at the default view), **1 px on phones** (25k lattice, pitch 2 px: at 1.5 px the dots merged into moiré in the first capture), back to 2 px when zoomed in; 0.75× that at the limb. Color #3A3F47; within 2°–5° of a stop it mixes to #5A616B. Opacity 0.45 → 1 over the first 30° from the limb. Back hemisphere culled in the vertex shader. |
| Cursor | Points within 8° of the cursor lift 2% off the surface and mix 45% toward #5A616B. The spot the cursor leaves (every 50 ms, or after a 2° move) joins an 11-sample trail and fades over 600 ms, so points ease back over 600 ms even after a jump. Off under reduced motion. |
| Rim | A camera-facing quad; 1 device px #2A2F36 line exactly at the silhouette (what a fresnel term gives at n·v = 0). Ocean fill 0 (empty). |
| Journey | One ribbon mesh for all 9 legs, extruded in screen space (miter joins, limit 2×), core 2 CSS px in the accent with a 1 px #050607 casing each side (the city's subway-ribbon technique). Leg lift: h(t) = 0.08·θ·sin(πt) (0.12 sent the longest leg, Bangalore → San Jose, out of the frame; at 0.08 it peaks at 0.18 R). Fragments behind the globe are discarded (ray–sphere test). `drawProgress` cuts the line at leg + t; legs after `activeStop` draw at 30%. |
| Stops | One instanced quad mesh: radius 5 CSS px dot (6.5 active), 2 px white ring, #050607 centre. Dallas adds a static 2 px #D82233 ring (r 9) and a pulse ring (2 px, r 9 → 20 over 2 s, ease-out, fades out) — off under reduced motion. |
| Labels | troika BatchedText (two draw calls: a 2 px hard #050607 knockout outline, no blur, then the fill), JetBrains Mono 11 px: two-digit numbers on every visible stop (#7C828C), city names (#EDEDED active, #7C828C neighbours) for the active stop and its neighbours only; greedy collision (active first, always shown with its name), right side preferred. Never drei `<Html>`. |
| Framing | Orthographic camera, globe radius = `framing.radius` × the container's shorter side (default 0.42), centre shifted by `framing.offsetY` × height (Dub-style crop: e.g. radius 0.62, offsetY 0.28). |
| Render | `frameloop="demand"`; frames are requested only while something animates (pulse, cursor trail, label fades) and the canvas is on screen (IntersectionObserver) and the tab visible. DPR [1, 2]. |

Data file: `apps/web/public/data/globe.bin`, 32,240 B raw / 15,849 B gzip. Format in
`scripts/data/globe.mjs` and `packages/globe/README.md`.

## G3 + G4: camera, interaction and the About UI (lane g34, Nov 22, 2026)

Code: `packages/globe/src/controls.ts` (G3, no React), `apps/web/src/components/globe/*` (G4).
Captures: `docs/screens/g34/` (script `strips.mjs`). Handoff: `docs/handoffs/g34-to-i.md`.

### Research (details MCP, time-boxed)
The references above already carried the G3/G4 numbers, so one new search ran ("map location
detail card slide in with numbered stops list"); the rest of its results were list-hover previews.
- **Seasats** → drag inertia: ×0.9 per 60 fps frame = an exponential coast with τ 0.16 s; release
  velocity from the last 100 ms of pointer samples → leave out: the textured globe, bubbles.
- **Dub** → idle auto-rotate that stops once the visitor takes over; the crop by the section →
  leave out: the spring drag (we keep the surface under the pointer), the halo.
- **Flabbergast** → select = stop the spin + a ~1 s camera tween to the place → leave out: the
  OrbitControls damping feel (our flights use the brief's ease [.76,0,.24,1]).
- **Iceberg** → list ↔ globe sync: one active marker, the list drives the globe → leave out:
  distance-scaled durations (the brief fixes 1.1 s), Mapbox.
- **Horizonte Village** → the numbered strip of places under the map, active one in full ink →
  leave out: serif type, hover photos.
- **Heidelberg** → ctrl+wheel as the zoom modifier (a plain wheel stays the page's) → leave out:
  their 0.95^delta step (we use e^(−0.01·deltaY), clamped per event).
- **Alexandre Araujo, About** ([details](https://www.details.so/inspo/alexandre-araujo-a4950e), new)
  → a scroll-driven list where the entry being read is in full ink with a small date badge and the
  rest are gray: our chapter sync and the strip's active stop → leave out: the photo column, the
  light theme.

**Chosen direction.** The globe stays a diagram you can hold: drag turns it under the pointer and
coasts briefly, zoom only on purpose (pinch or a modifier), and every programmatic move is one
1.1 s flight. The page around it stays plain HTML: a subway strip of the ten stops (links to the
chapters), two mono chips, and a hairline card for the active city, in sync with the chapters.

**Fit check.** Grayscale UI, the line in About's #F6BC26 and "now" in #D82233 only (DESIGN.md §2);
no glow (the card is a 1 px hairline on solid #050607, the "now" ring a hard 2 px box-shadow
ring); JetBrains Mono for labels, Inter Tight for the city; works without WebGL or JS (RULES 11);
reduced motion = cuts only (RULES 16); placeholders stay `[PLACEHOLDER]`.

### G3 measured spec (constants.ts `CONTROLS`)

| Part | Spec |
|---|---|
| Drag | The surface follows the pointer: Δlon = −dx/R, Δlat = dy/R (R = sphere radius in CSS px). Lat clamped to [−75°, 80°]. Mouse starts after 3 px; cursor grab → grabbing. |
| Inertia | Release velocity from the last 100 ms of samples (none if the pointer rested > 80 ms), capped 720°/s; decays e^(−t/0.16 s) until < 1.5°/s. Off under reduced motion. |
| Zoom | Pinch (two pointers; Safari gesture events), or ctrl/⌘ + wheel (macOS trackpad pinches arrive as ctrl+wheel): zoom × e^(−0.01·deltaY), deltaY clamped ±60 px per event, eased τ 0.08 s. A plain wheel is never taken. Clamped [1, 4.5] = whole globe … a city region (desktop 1° ≈ 25 px). |
| Idle spin | 2°/s (view longitude decreases, the Earth's own turn), 1.5 s after the intro settles; stops for good on the first drag, zoom, chip, stop or chapter change. |
| Flights | 1.1 s, cubic-bezier(.76, 0, .24, 1), shortest way round in longitude; flights over 30° dip the zoom by up to 35% (full at 150°) so the camera never cuts through a zoomed-in globe. Interrupted by a drag or a newer flight. |
| Stop flight | The stop lands on an anchor (wide: 38% across, 50% down the stage, left of the card; else the disc centre) by an exact orthographic solve (`anchorView`); zoom 1.8 (phones 1.5). The lit line (ribbon `uActive`) sweeps from the old stop to the new one on the same ease; legs after it stay at 30%. |
| Presets | Crop framing (desktop): World {58°N, 12°W, ×1} (all ten stops in front and above the crop), USA {14°N, 91°W, ×2.2} (tilted: the six US stops sit high on the disc, the curve of the Earth under them). Whole framing (phones): World {60°N, 10°W, ×1}, USA {29°N, 98°W, ×2.4}. Found by a search over all stops + leg samples with the chips/card boxes as keep-out zones. |
| Intro | Armed at mount; starts when ≥ 35% of the canvas is in view. drawProgress 0 → 9 at 0.25 s per leg; the camera follows the line's head (τ 0.35 s, follow lat clamped [−30°, 55°] because two legs cross the Arctic) at ×1, then flies to "now" (Dallas) at the stop zoom. Any app flight or drag hands the camera back (the draw finishes on its own). |
| Reduced motion | No intro (line fully drawn, view cut to "now"), no flights (cuts), no spin, no inertia, no zoom easing. Drag and pinch still move the globe 1:1. |
| Off-screen | Time is advanced per rendered frame (dt clamped 50 ms), so nothing advances while the canvas is paused; a flight resumes where it was. |

### SCROLL RULE (phones)
One-finger drag never hijacks page scroll. The canvas sets `touch-action: pan-y`, so the browser
owns every vertical swipe (the page scrolls; we never call `preventDefault` on a touch). A touch
that starts on the globe is classified after 8 px: it turns the globe only if it moved mostly
sideways (|dx| > 1.2·|dy|); otherwise it is ignored for the rest of the gesture. A claimed sideways
drag may also tilt. Two fingers pinch-zoom the globe (the page doesn't zoom over the canvas).
Plain mouse-wheel / trackpad scrolling over the globe always scrolls the page.
Verified with real touch gestures (CDP synthesizeScrollGesture) at 390×844:
`docs/screens/g34/touch-mobile.json` (vertical swipe on the globe: page scrolled 241 px;
sideways swipe: page didn't move, the globe turned).

### G4 UI spec (`apps/web/src/components/globe`)
- **Stage**: 520 px (480 at 768–1023 px) cropped by its bottom edge (framing radius 0.62, centre
  30% low, Dub); phones: a square with the whole disc (radius 0.44). The canvas mounts through
  `next/dynamic({ ssr: false })` once the stage is within 400 px of the viewport, fades in over
  500 ms, and never mounts without WebGL (a probe context, released at once).
- **Chips**: World / USA, top-left, mono 11 px caps, hairline; `aria-pressed` until the next drag,
  zoom or stop. Hint line bottom-left ("Drag to turn …" / "Swipe sideways …" by `pointer` media).
- **Strip**: an `<ol>` of 10 links to `#chapter-<id>` (the plain-HTML content): number, a 3 px
  #F6BC26 rail with 14 px white stations (18 px active; "now" with the 2 px red ring), the name in
  mono caps; segments after the active stop at 30% (same rule as the globe). Phones: horizontal
  scroll with snap, the active stop scrolled into view sideways only. Roving tabindex; ← → step,
  Home / End jump (in the strip); every step announces "Stop 4 of 10: Bangalore" in a polite
  live region.
- **Card**: server-rendered per chapter (`GlobeCard`): "03 / 10", the city (links to its chapter),
  years, one line, photo; `[PLACEHOLDER]` wherever content is missing. ≥ 1024 px it sits over the
  stage's top-right (272 px, photo 132 px so it ends above the World view's India stops); below,
  it follows the strip. Slides in 12 px + fades over 300 ms (`@starting-style`); instant under
  reduced motion.
- **Chapter sync**: an IntersectionObserver on the chapters with a reading line 30–35% down the
  viewport; the chapter crossing it becomes the active stop (cut if the stage is off-screen,
  flight if it's visible); the active chapter gets `data-active` (the `:target` tint). Selecting
  on the globe/strip/keys marks the chapter but doesn't scroll the page (handoff §3).
