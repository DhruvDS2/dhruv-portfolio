# Phase −1 reconcile: CITY + TRANSITIONS FINAL RUN (Nov 22, 2026 18:17, orchestrator)

Against `next` after merging P6 (staged mounts, per-station "You are here", Lane E follow-ups) and P3's WIP (a11y fixes, bullet-ink rule, focus timer, test specs, verify.mjs). Statuses: KEEP, PARTIAL (finish what's missing), CONFLICT → replaced (this run wins; decisions #46–52), TODO.

| Item | Status | Evidence / action |
|---|---|---|
| T1 routes (travel.json, penalty 3) | KEEP | all 6 stations are inside the new scope (Battery → 110th) |
| T2 descend/ride camera, RidePose, RideLayer's L1/L2 crossfade | CONFLICT → replaced | C4's SEPARATE → RIDE → REJOIN/SWOOP (TripPose, setTripPose) |
| T3 HUD, T4 travelTo master timeline, S1 dive, S2/S3 fold page reveal | KEEP | C4 swaps the ride segments inside T4's timeline; the dive hand-off starts from C4's close oblique view |
| Lines + trains + entrances visible at rest | CONFLICT → replaced | decision 3: opacity 0 at rest, network only during a trip (C4); entrances become amber shafts during a trip |
| Persistent 550-unit layer gap | CONFLICT → replaced | at rest the city sits on the subway slab; it lifts `TRAVEL.liftFrac × gapDefault` only during SEPARATE (C4) |
| Outer boroughs (part 5), Staten Island lane SI, north of 110th | CONFLICT → replaced | C1 crops city.bin / subway / boroughs to SCOPE; haze point field beyond the edge |
| Home index below the hero (Lane F HomeSections) | CONFLICT → replaced | decision 2: one screen, no scroll (C5); sections only as routes |
| RULES "no glow" | CONFLICT → exception | soft glow on 4 crowns only, `?landmarkGlow=0` (C3) |
| Part 2 window lights (4–12% lit, pixel-snapped) | PARTIAL | decision 5: world-space facade grid, ~35–40% lit, roofs lighter (C2) |
| Part 3 iconic models | KEEP + extend | C3 lights the crowns/spires |
| Part 6 perf (CTY3, workers, staged mounts) | KEEP | C2 adds tiles + far LOD + adaptive DPR, fog, street/car lights; first job: find why Lighthouse fell to 84 / 72 |
| Zones (Lane E): tints, label slabs, focus, window boost | KEEP | slabs sit on the city layer and lift with it (C4) |
| Project line, landmark labels, "You are here" | KEEP | on the city layer |
| Dark-only identity (DESIGN.md) | CONFLICT → replaced | decision 7: dark default + light mode, nav toggle (C5); THEME tokens frozen |
| Globe, pages, SEO, fallback, deploy prep | KEEP | page reveal colours flip with the theme (C5) |
| P3 tests + verify, a11y report | PARTIAL, paused | resumes as the QA lane after the city lanes merge (home/nav/travel tests change) |
