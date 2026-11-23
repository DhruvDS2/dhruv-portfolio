# REALISM-RUN.md: realism run (P0)

Saved verbatim from Dhruv's prompt on Nov 22, 2026 (~21:28). Runs under the GO WIDE rules (gates write to `docs/gates/`, merges go to `next`, never `master`). "Done" is decided by the JUDGE lane, not by the builder.

REALISM RUN (P0). Follow docs/ORCHESTRATOR.md, GO WIDE rules, max 4 agents. Phase −1 reconcile first. Save as docs/REALISM-RUN.md.
The quality bar: at a glance, our captures must read like the photos in docs/reference/target/ (night aerials, day Google-Earth aerial, platform). "Done" is decided by the JUDGE lane, not by the builder.

══ RULE CHANGES (log them in decisions.md) ══
- Night mode may use bloom (postprocessing, threshold-based): lit windows, street lights, avenues, landmark crowns/facades, the train. Subtle, with no haze over the whole frame. Day mode: no bloom.
- Real PBR materials + CC0 textures (Poly Haven / ambientCG) and public-domain NYC/NYS orthoimagery, downloaded once at build time, compressed (KTX2/webp), into public/. Network allowlist adds polyhaven.com, ambientcg.com and the official NYC/NYS orthoimagery host for this run only.
- Fewer buildings is fine (drop the smallest ~40% outside Midtown/FiDi) if it buys realism or perf.

══ FIXES FROM THE CURRENT BUILD (Dhruv's review of the 21:26 screenshot) ══
- Overall night is too dim: raise lit-window density and brightness (Midtown/FiDi 55–70% lit), with warm/cool variation.
- Avenues and major streets must GLOW amber like the reference aerials (from NYC street centerlines, LION/CSCL via NYC Open Data). Dimmer cross streets. Moving car lights.
- One WTC: replace the long vertical streak with a lit tower (bright facade edges) + a spire beacon.
- Empire State: a floodlit facade + the tri-colour crown + spire.
- Add the lit Chrysler crown and the 270 Park crown (currently missing). 432 Park and One Vanderbilt get subtle top lights.
- Central Park and other parks: green (dark green at night with path lights, real green by day).
- Water: dark with soft city-light reflections at night (not pure black), blue-grey by day.

══ NAVIGATION MODEL (replaces the layer-split ride; keep C4 code dormant behind a flag) ══
- Map → section: click a station or zone → the camera dives to that street entrance → continues DOWN the stairs → onto that section's platform (one continuous move), then the page content appears on the platform.
- Section → section: a train pulls into the platform (decelerates over ~1.9s), its doors open, and the next station's platform grows out of the doorway (clip-path from the door rect, ~0.75s). The station sign changes to the destination.
- Exit sign = back to the map: the camera goes up the stairs and pulls out to the overview.
- Home stays one screen, no scroll.

══ LANES ══
R1 CITY NIGHT (target: the night aerials)
- Emissive window atlas per facade type + bloom.
- Glowing avenues from the street centerlines, car lights.
- All the landmark fixes above.
- Green parks with tree canopies, water reflections.
R2 CITY DAY = "GOOGLE EARTH MORNING" (target: the day aerial)
- Drape the real orthoimagery on the ground (tiled, LOD by zoom), so parks, streets, piers and water look real from above.
- Sample each building's ROOF colour from the orthoimagery at its centroid. Facades: PBR materials by type (glass towers blue-grey reflective, masonry beige/brown).
- A morning sun directional light with shadows (shadow map fitted to the view), a sky gradient + light atmospheric haze.
- Light mode = this morning look.
R3 PLATFORM SCENE (target: the platform photo), a real 3D scene under each section's station, in the same world:
- PBR subway tile walls, a mosaic band + name tablet, the black station sign with real line bullets + name, green steel columns with yellow/black bases, fluorescent strips, a yellow tactile edge, a track bed with rails/ties/third rail.
- Content as posters on the far wall: DOM aligned over the wall region (never drei <Html>).
- An amber LED countdown board listing the other sections as next trains = the navigation.
- The stairs connect to the street entrance above.
- Day mode: brighter station lighting; night: warmer, dimmer.
R4 TRAIN + TRANSITIONS
- A low-poly NYC subway car (stainless body, door pairs, windows, front sign with line bullet + destination, lit interior).
- The arrival deceleration, doors opening, the clip-path into the next platform, the dive-down-the-stairs camera, the Exit camera.
- One master timeline; 60fps desktop, ≥ 45 mobile.
JUDGE (separate agent; never edits code)
- Compares each capture side by side with docs/reference/target/ on a checklist:
  - night: windows dense and glowing? avenues glowing amber? all 6 landmarks lit and obvious from the overview? parks green? water reflective?
  - day: reads like Google Earth from above? parks/streets/water real? shadows? roof colours varied?
  - platform: reads as an NYC platform at first glance?
  - motion: any stutter or jumpy camera in the frame strips?
- Pass/fail per item with a one-line reason. FAIL sends it back to the lane with specific fixes. Max 3 rounds per lane, then escalate to Dhruv with the side-by-sides.

══ GATE (docs/gates/) ══
- A side-by-side grid of ours vs the reference: night overview, night close-up, day overview, day close-up, platform, mid-transition.
- MP4s: home → About platform → train to Projects → Exit (night), and the same in day.
- Perf numbers + Lighthouse mobile.
- The JUDGE's final checklist. Nothing counts as done without the JUDGE's pass.

---

## Orchestrator notes (Nov 22, 2026; Phase −1: docs/gates/phase-minus-1-realism.md; decisions #65–72)
- **docs/reference/target/ does not exist yet** (not on any branch or checkout). Builders start from the written targets; the JUDGE starts once Dhruv adds the photos.
- **Slots:** R1, R2, R3, R4 now; the JUDGE takes the first free slot after the photos land and the first captures exist.
- **Ownership (to avoid two lanes rewriting one shader):** buildings get a day/night material split. R1 owns the night material + Buildings.tsx + the bloom; R2 owns a separate day PBR material module that Buildings.tsx swaps in by theme, the orthoimagery ground, the sun/sky, and the city.bin data changes (building drop, roof colours). R1 owns streets.mjs (avenue glow), parks + water at night, all landmarks. R3 owns packages/city/src/platform/* + platforms.json + the platform DOM (posters, LED board). R4 owns packages/city/src/train/*, apps/web/src/lib/travel.ts and the camera moves; C4's split stays behind `?travel=split`.
