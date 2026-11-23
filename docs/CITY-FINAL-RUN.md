# CITY-FINAL-RUN.md: city + transitions final run (P0)

Saved verbatim from Dhruv's prompt on Nov 22, 2026 (~18:20). P0: takes priority over everything else in the queue. Runs under the GO WIDE rules: gates write to `docs/gates/`, merges go to `next`, never `master`. This run SUPERSEDES earlier specs where they conflict (RIDE-RUN's T2 descend/ride camera, the Staten Island decision, any home-page scroll sections). Kept: T1 routes, T3 HUD, T4 wiring, S1/S2 dive + fold page reveal.

CITY + TRANSITIONS FINAL RUN (P0: takes priority over everything else in the queue)
Follow docs/ORCHESTRATOR.md, GO WIDE rules, at most 4 agents. Phase −1 reconcile first. This run SUPERSEDES earlier specs where they conflict, especially the RIDE-RUN descend/ride camera (T2), the Staten Island decision and any home-page scroll sections. Mark those CONFLICT → replaced, log it in decisions.md, and don't ask me. Keep T1 (routes), T3 (HUD), T4 (wiring) and S1/S2 (dive/fold page reveal).
Save this as docs/CITY-FINAL-RUN.md.

══ DECISIONS (final) ══
1. SCOPE: render Manhattan only, from the Battery to 110th St (the top of Central Park). Drop the other 4 boroughs and everything north of 110th from the rendered data. Interests (UWS) and Life (UES) stay.
   Beyond the edge (north of 110th and across both rivers): a soft, out-of-focus suggestion of more city. Dim scattered point lights and faint low silhouettes fading into haze, as a cheap point field + distance fog, not real geometry. Never interactive.
2. HOME = ONE SCREEN: the map fills the viewport and NEVER scrolls. Remove every section that sits below the hero on the home page. Sections exist only as their own routes, reached through the nav buttons, station/zone clicks or links.
3. LINES ONLY DURING A TRIP: at rest the subway layer is hidden (opacity 0). The network appears only while travelling and fades out on arrival.
4. TRAVEL = LAYER SPLIT (replaces the old descend/ride camera):
   a. SEPARATE (≈1.1 s): the city layer lifts straight up off a dark subway slab. Lift = about half the earlier layer gap (about the height of a midrise block), so the subway sits just under the streets. Both slabs get a 1px edge. The network lines fade in on the lower slab (to ~45%). Amber dashed shafts connect the origin and destination stations to the street layer. The camera eases to a side-oblique view where you can see between the layers.
   b. RIDE (1.3–2.6 s, scaled by distance): the route draws itself on the lower slab in its line colour, a lead train light runs along it, the HUD shows the next stop, and the camera tracks the train from the side. Transfers follow T1's routes.
   c. REJOIN + SWOOP (≈1.4 s): the city lowers back down while the camera follows ONE smooth curved path (a quadratic/bezier arc, no stepwise moves) down to a close oblique street-level view of the destination. The lines fade out.
   d. Hand off to the existing station dive → fold page reveal (S1/S2).
   Back = reverse: the page unfolds, then the camera pulls out to the overview (no split needed).
   Everything runs on ONE master timeline (GSAP or similar) driving the camera, the layers and the DOM. No per-frame React state.
5. CLOSE-UP QUALITY (the city must look real and smooth zoomed in):
   - Facade windows drawn in the building shader (a world-space grid on the side faces, about 35–40% lit, mostly warm with a few cool), so there's no extra geometry. Roofs a lighter grey.
   - Amber street-light points along the avenues and cross streets. Moving car lights on the avenues (white one way, red the other).
   - Distance fog into the haze colour.
   - Split the buildings into tile chunks (InstancedMesh per tile with bounds) so zoomed-in views cull most of the city. Simplify far tiles.
   - Adaptive resolution: drop the DPR slightly while the camera moves, restore it at rest.
6. LANDMARKS LIT UP, like the real skyline at night:
   - Empire State: stacked crown lights (red/white/blue default) + a white spire.
   - One WTC: a bright white spire beacon + a light facade edge.
   - 270 Park (JPMC): a bright white crown.
   - Chrysler: a gold-white chevron crown.
   Exception to the no-glow rule: a SOFT glow on these 4 crowns ONLY (a selective bloom layer or a sprite halo). Nothing else glows. Add the flag ?landmarkGlow=0 to turn it off. Log the decision.
7. LIGHT / DARK MODE:
   - Dark (default): the current night look.
   - Light: a day/dusk palette with light land, white/grey buildings, windows mostly off, the same saturated line colours, a soft blue-grey haze.
   - A toggle in the nav. The first visit follows prefers-color-scheme; the choice is remembered (try/catch around storage). Page reveal colours flip with the theme.

══ PHASE 0: CONTRACTS ══
- BOUNDS (Battery → 110th)
- TRAVEL constants: separate 1.1, rideMin 1.3, rideMax 2.6, rejoin 1.4, liftHeight, networkOpacity 0.45, sideCamOffset, closeCamOffset
- THEME tokens (dark/light)
- LANDMARK_GLOW flag
- CityApi.travelTo unchanged
Commit, then freeze.

══ LANES (parallel) ══
- C1 Scope + data: crop the data pipeline to BOUNDS, remove the other boroughs' data, build the haze point field. Update check-orientation to match. Do it first; it's quick, and others can stub until it lands.
- C2 Close-up look + perf: the facade window shader, street lights, car lights, fog, tile chunking + far LOD, adaptive DPR.
- C3 Landmarks: lit crowns, spires, the selective glow, the flag.
- C4 Travel choreography: separate → ride → rejoin/swoop on the master timeline; slabs + edges, shafts, route draw on the lower slab, train light, side camera, the hand-off to the dive. Replaces the T2 camera.
- C5 Home + theme: the one-screen home (no scroll), lines hidden at rest, the light/dark toggle and palettes.

══ QA GATE (docs/gates/, never blocking) ══
- Screenshots, dark and light: overview; close-up street view at About and Experience; the split mid-ride (side view); the swoop; the page reveal; mobile 390×844.
- One MP4: home → About → Experience → back, in dark mode.
- Perf: 60fps desktop during travel, above 45fps mobile; Lighthouse mobile ≥ 85 on / (report before and after).
- Confirm the home page can't scroll (document height = viewport).

---

## Orchestrator notes (Nov 22, 2026; Phase −1 in docs/gates/phase-minus-1-city-final.md, decisions #46–52)
- **Paused for this run:** P6 (perf follow-ups; its staged mounts / per-station "You are here" / zoomfps probe are on `lane/p6-perf-safety` for C2 to reuse) and P3 (a11y + tests; resumes as the QA lane after the city lanes merge, since home/nav/travel behaviour changes).
- **Lane order (4 slots):** C1, C3, C4, C5 start now; C2 starts when C1 lands (tiles chunk the cropped data).
- **Ownership:** C1 = scripts/data/*, public/data/*, scene/Haze.tsx, the Boroughs/plane bounds; C2 = Buildings + shaders/*, street + car lights, fog chunk, tiles/LOD, adaptive DPR; C3 = scene/landmarks/*, crowns + glow; C4 = travel/*, CameraRig, SubwayLines/subwayStyle/Trains/Entrances, GridPlane (slabs + edges + lift), apps/web/src/lib/travel.ts; C5 = theme.ts, the app (page.tsx, layout, Nav toggle, globals/ui palettes, page-reveal colours). City.tsx: each lane adds only its own mount/prop lines; Lane I resolves conflicts at merge.
- **"Lines hidden at rest" is implemented by C4** (it owns the subway layer); C5 verifies it on the home page.

## Dhruv's follow-ups (Nov 22, saved verbatim)
> Prefer proven libraries over custom code: GSAP (timeline), postprocessing SelectiveBloom (landmark crowns only), drei/three-stdlib (instancing, LOD, PerformanceMonitor for adaptive DPR), troika-three-text. Don't hand-roll what these already do.

> SEQUENCING for CITY-FINAL-RUN: start only C1 (scope + data) and C5 (home + theme) now. HOLD C2, C3, C4 until I pick a direction after the comparison below.
>
> COMPARISON LANE "MB" (time-boxed: 45 min hard stop, isolated worktree .worktrees/dp-mb, branch spike/mapbox, NEVER merge into next):
> - Security exception for this lane only: network access to api.mapbox.com and *.tiles.mapbox.com. Read the token from apps/web/.env.local (NEXT_PUBLIC_MAPBOX_TOKEN). Never print or commit it.
> - Build a standalone page /dev/mapbox using mapbox-gl v3 with the Standard style, lightPreset "night", the camera framed on Manhattan below 110th.
> - Recreate the About → Experience trip as closely as Mapbox allows: flyTo from Times Sq to Wall St; the route drawn as a line layer (or a Three.js custom layer) in the 1/2/3 colour with a moving train dot; the next-stop HUD reused from T3.
> - Try the layer-split idea and report honestly whether it's possible (it probably isn't with Mapbox buildings).
> - Deliver docs/gates/mapbox-comparison.md with: side-by-side screenshots (ours vs Mapbox): overview, close-up at Times Sq, close-up at Wall St, mid-trip; one MP4 of each trip; fps on both; a short pros/cons table: look, our ability to restyle, layer split, perf, cost/attribution, work left to finish.
> - Then stop. No other lane touches dp-mb.

Orchestrator: C1 + C5 running; C3 and C4 (started minutes earlier) told to commit WIP and hold; C2 not started; MB running in dp-mb (decisions 52–55).
