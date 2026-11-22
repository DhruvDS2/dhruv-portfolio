# GLOBE-RUN.md: About globe v2 (replaces section D of PAGES-RUN.md)

Saved verbatim from Dhruv's prompt on Nov 21, 2026. Runs under the GO WIDE rules: gates write to `docs/gates/`, merges go to `next`, never `master` until Dhruv approves. Phase −1: reconcile `lane/g-g1-g2` against this spec; keep what fits, list CONFLICTs, don't restart.

GLOBE v2: replaces section D of PAGES-RUN. Bar: it should look like it came off details.so.
Phase −1: reconcile lane/g-g1-g2 against this spec. Keep what fits, list CONFLICTs, don't restart.

REFERENCES (details MCP → save to a "Globe" collection → write measured specs into docs/GLOBE.md; match the quality, not the visuals):
- Cloudflare "Region: Earth": details.so/inspo/cloudflare-20cde6 (dark dotted globe, pins, arcs, cards below)
- Heidelberg Materials: details.so/inspo/heidelbergmaterials-yh1qyp (particle point-cloud land, cursor reaction)
- Dub: details.so/inspo/dub-95cc6f (globe cropped by the frame, location markers, arcs)
Also run details searches for "globe", "world map", "travel timeline" and "location pins"; save the 5 best extras.

LOOK
- Land: about 40k points sampled from a real land mask (Natural Earth 110m), as instanced points in a custom shader, pixel-sharp, 1.5–2px.
  - Ocean: empty.
  - Points are #3A3F47; points near stops lighten to #5A616B.
- Rim: a 1px #2A2F36 fresnel line on the silhouette. No glow, no bloom, no atmosphere haze.
- Cursor: points within about 8° of the cursor lift 2% off the surface and brighten slightly, then ease back over 600ms (the Heidelberg feel, kept subtle).
- Framing: the globe is cropped by the bottom of its section (Dub-style) on desktop, and shown whole on mobile.
- Journey line: the 10 cities as ONE subway-style line, using the site accent.
  - Each leg is a great-circle arc lifted proportionally to its distance, drawn as a constant-width screen-space ribbon (same technique as the city's subway ribbons).
  - Stops are white-ringed station dots with numbers.
  - Dallas = "now", with a red 2px ring pulse (scale only, no glow).
- Labels: troika text with 11–12px city names, shown only for the active stop and its neighbors. Never drei <Html>.

INTERACTION
- Drag to rotate with inertia; idle auto-rotate at 2°/s, which stops on first interaction.
- Zoom: pinch, or ctrl/⌘+wheel (plain wheel scrolls the page). Clamped from whole-globe to about a city-region view.
- Two chips: "World" and "USA". USA flies to a tilted North America view where the 6 US stops are readable.
- Click a stop or a strip item:
  - fly there (1.1s, ease [.76,0,.24,1])
  - the line draws up to that stop; the legs after it dim to 30%
  - a chapter card slides in (city, years ❓, one line ❓, photo ❓)
  - the matching About chapter scrolls into sync
- Strip: under the globe, a horizontal subway strip of the 10 stops, in sync both ways. Arrow keys step through the stops.
- First view: the line draws leg by leg at 0.25s each, with a camera follow, then settles on "now". Reduced motion: fully drawn, no flights.

LANES (parallel, own worktrees)
- G1 data: scripts/globe.mjs: land mask → point positions (Float32 bin, under 300 KB gz), city coordinates, arc geometry.
- G2 render: points shader, rim, arc ribbons, station dots, pulse, cursor lift.
- G3 camera + interaction: inertia, zoom clamps, World/USA fly-tos, stop flights, auto-rotate.
- G4 UI: chapter card, strip, two-way sync with the About chapters, keyboard, aria-live for the active stop.
- Mobile (folded into G3/G4): globe whole above the swipeable strip, DPR capped at 2, 25k points.

PERF: a separate canvas, lazy-loaded on scroll, under 10 draw calls, 60fps desktop, above 45fps at 390×844, paused when off-screen.
GATE (docs/gates/, never blocking):
- the 3 reference screenshots next to ours at desktop and 390×844
- frame strips of the intro draw and of a USA fly-to

---

## Orchestrator notes (Nov 21, 2026; details in docs/gates/decisions.md)
- **Existing work (`lane/g-g1-g2`, merged in `ffd83c1`).** `@dhruv/globe` already has a 1.25° land grid (9,627 cells, `public/data/landmask.json`, from `global-land-mask`), one points cloud with facing-scaled size/alpha, and a dark disc + rim.
  - KEEP: the package scaffold and the shader/material structure.
  - CONFLICT (resolved by keeping working code as the fallback): the land source becomes ~40k points sampled from Natural Earth 110m (G1). The 1.25° grid stays until G1's bin lands, then becomes the low-power fallback.
- **The "Globe" collection can't be created.** The details MCP has no save-to-collection tool; references and measured specs go to docs/GLOBE.md and docs/INSPIRATION.md.
- **Natural Earth 110m is a new network source.** Its download host isn't in this session's allowed list (npm/pip, NYC Open Data, MTA GTFS, details MCP, localhost, plus Wikipedia/Commons for part 3). G1 may use an npm package that ships Natural Earth 110m land (npm is allowed). If none is suitable, it keeps `global-land-mask` (pip, allowed) at a finer grid and logs that.
- **Lane count.** G1–G4 run as capacity allows under the 10-agent cap. G1+G2 and G3+G4 may be paired if slots are short.
- **Nov 22 (G1 + G2 merged, `lane/g-v2-g1-g2`).** The "site accent" for the journey is About's `#F6BC26` (decision 29, GTFS palette); the "now" ring is `#D82233`. G1's script is `scripts/data/globe.mjs` (with the other data scripts). Land is a 1-bit-per-point mask over a Fibonacci lattice (`globe.bin`, 15.8 KB gzip, 39,825 points / 24,840 mobile), not a Float32 position bin. `landmask.json` stays as the `quality="low"` / failure fallback. Deviations (decision 33): land points are 1 CSS px on phones (1.5 px moiréd on the 25k lattice), and labels carry a hard 2 px dark outline (no blur) to stay legible over the line.
