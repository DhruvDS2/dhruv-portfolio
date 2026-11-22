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
#2A2F36 silhouette line, and the ten cities as ONE subway line in the About accent (#FCCC0A),
nine great-circle legs lifted in proportion to their length, white-ringed station dots with mono
numbers, names only around the active stop. Motion is only the line drawing, a hard red ring
pulse at Dallas and a subtle Heidelberg-style cursor lift; framing, flights and the strip are
G3/G4, which get clean props and an imperative handle.

## Fit check (DESIGN.md, RULES.md)
- **Color only means something.** Grayscale land and rim; the journey is the About route color
  (#FCCC0A, DESIGN.md §2 section accents; lane PA's TheLine already uses it for the same line);
  "now" is the 1 2 3 red (#EE352E), the city's "you are here" mark. Nothing else has hue.
  `accent` is a prop in case Dhruv prefers the Travel orange the Metro3D mock used (#FF6319).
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
| Stops | One instanced quad mesh: radius 5 CSS px dot (6.5 active), 2 px white ring, #050607 centre. Dallas adds a static 2 px #EE352E ring (r 9) and a pulse ring (2 px, r 9 → 20 over 2 s, ease-out, fades out) — off under reduced motion. |
| Labels | troika BatchedText (two draw calls: a 2 px hard #050607 knockout outline, no blur, then the fill), JetBrains Mono 11 px: two-digit numbers on every visible stop (#7C828C), city names (#EDEDED active, #7C828C neighbours) for the active stop and its neighbours only; greedy collision (active first, always shown with its name), right side preferred. Never drei `<Html>`. |
| Framing | Orthographic camera, globe radius = `framing.radius` × the container's shorter side (default 0.42), centre shifted by `framing.offsetY` × height (Dub-style crop: e.g. radius 0.62, offsetY 0.28). |
| Render | `frameloop="demand"`; frames are requested only while something animates (pulse, cursor trail, label fades) and the canvas is on screen (IntersectionObserver) and the tab visible. DPR [1, 2]. |

Data file: `apps/web/public/data/globe.bin`, 32,240 B raw / 15,849 B gzip. Format in
`scripts/data/globe.mjs` and `packages/globe/README.md`.
