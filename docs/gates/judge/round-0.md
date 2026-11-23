# JUDGE round 0: baseline (Nov 22, 2026, ~23:45)

**What was judged:** `next`'s CITY-FINAL captures (taken 20:45–21:07, *before* any R1–R4 realism work landed) in `.worktrees/dp-int/docs/gates/city-final/` (grid-dark.png, grid-light.png, trip-dark.mp4) and the full-resolution per-lane captures in `.worktrees/dp-int/docs/screens/{city-final,c2,c3,c4,c5}/`. This is a **baseline**, not a verdict on R1–R4's in-progress branches. FAILs were expected.

**References** (local-only, never committed): `docs/reference/target/` in the main checkout: night-aerial-midtown.png, night-aerial-fidi.png, day-aerial.png, platform.png.

**Side-by-sides** (local-only, git-ignored; they contain the reference photos): `docs/gates/judge/sbs/round-0/` in the dp-judge worktree:
`sbs-1-night-overview.png` · `sbs-2-night-closeup.png` · `sbs-3-day-overview.png` · `sbs-4-day-closeup.png` · `sbs-5-mid-transition.png` · `sbs-6-platform.png` · `motion-strips.png`

**Method:** a visual side-by-side, plus simple pixel statistics on matching crops of the city (luma, the share of bright pixels, warm/saturated share, and hue classes by day). For motion, per-frame luma difference (ffmpeg `signalstats` YDIF) over trip-dark.mp4, plus labelled frame strips.

## Measurements (ours vs reference)

Night: luma L in 0–1, on city-only crops.

| crop | mean L | p95 L | px L>0.5 (lit) | warm share of lit px |
|---|---|---|---|---|
| REF Midtown night | 0.16 | 0.55 | **6.3%** | 23% |
| REF FiDi night | 0.25 | 0.63 | **12.4%** | 30% |
| ours: overview, island crop | 0.16 | 0.40 | 2.6% | 12% |
| ours: Midtown close (Times Sq, zoom 5) | 0.16 | 0.31 | 1.4% | 52% |
| ours: Midtown close (ESB/Chrysler, zoom 6) | 0.14 | 0.31 | 1.6% | 54% |
| ours: FiDi close (One WTC, zoom 4) | 0.13 | 0.30 | **0.7%** | 25% |

The mean luma is the same, but the distribution is inverted. In the photos, a near-black base carries bright light points. Ours is a mid-grey field: the roof/top colours (`THEME.dark.top #3A3F47`, `roof #454B54`, `topTall #4A505A`) are the median pixel, with dim specks on top. Night water is `#050607`, identical to the page background. Night Central Park is `#151618` grey.

Day: on a Manhattan crop.

| crop | mean saturation | green px | blue/teal px (water) | warm roofs (brick/tan) |
|---|---|---|---|---|
| REF day aerial | 0.17 | 13.6% | **33.0%** | **10.7%** |
| ours: overview (light)* | 0.11 | 13.0%* | 0.8% | 0.1% |
| ours: Midtown close (light) | 0.06 | 1.3% | 2.5% | 0.0% |
| ours: FiDi close (light) | 0.05 | 0.4% | 0.1% | 0.0% |

\*The overview's "green" is the teal zone slabs and labels, not parks. Light Central Park samples `#F1F3F5`, which is exactly `THEME.light.land`. The light Hudson is `#E4E8EC`, which is the page background.

## Checklist

| # | item | grade | one-line reason |
|---|---|---|---|
| N1 | Night: windows dense and glowing | **FAIL** | Lit pixels are 0.7–2.6% vs 6–12% in the photos (p95 0.30–0.40 vs 0.55–0.63). Windows are 1 px dim specks on mid-grey roofs, so it reads as a grey map with noise rather than glowing towers. |
| N2 | Night: avenues glowing amber | **FAIL** | There are no avenue lines at any zoom. Street lights are scattered 1 px dots, and nothing forms the amber canyons that fan north in the FiDi photo. |
| N3 | Night: all 6 landmarks lit and obvious from the overview | **FAIL** | 1 of 6 reads at the overview: One WTC, and only as the long vertical streak Dhruv asked to remove. ESB is faint and covered by the About slab. Chrysler, 270 Park, 432 Park and One Vanderbilt are invisible (labels only). See the table below. |
| N4 | Night: parks green | **FAIL** | Central Park is `#151618` grey, the same as the land: no green and no path lights. |
| N5 | Night: water reflective | **FAIL** | The Hudson and East River are `#050607`, identical to the background. There are no reflections, and the piers are unlit grey slabs. |
| D1 | Day: reads like Google Earth from above | **FAIL** | It reads as a pale CAD massing model: white boxes on a grey grid plane with no imagery, sky or haze. The reference is a photo-textured oblique. |
| D2 | Day: parks, streets and water real | **FAIL** | Parks, streets and water are all one flat pale grey (park `#F1F3F5` = land; water = page bg). Blue/teal is 0.1–2.5% vs 33% in the reference. |
| D3 | Day: shadows | **FAIL** | There is no sun direction and no cast shadows. Walls differ only by the fixed `sideA`/`sideB` tones. |
| D4 | Day: roof colours varied | **FAIL** | Roofs are uniform white/grey: 0% warm roofs vs 10.7%, and mean saturation 0.05–0.11 vs 0.17. Landmarks render as near-black silhouettes. |
| P1 | Platform: reads as an NYC platform at first glance | **FAIL** | Not built yet: no platform scene exists on `next`. |
| M1 | Motion: no stutter or jumpy camera in the frame strips | **FAIL** | No frozen frames mid-motion, but the camera is stop-start. About→Experience nearly stops 5 times in 6.6 s, once at every segment join. Going back, the home hero copy pops in over the "Experience" slab in a single frame (16.64→16.68 s). Note: this is C4's split model, which is now dormant. |

### N3 detail: landmarks

| landmark | at the overview (1440×900) | at zoom 4–6 |
|---|---|---|
| Empire State | faint; the About zone slab sits on the crown | a red/white/blue colour bar plus a 1 px spire seen from above; it reads as a coloured rectangle, not a floodlit tower |
| One WTC | visible, but as a ~350 px white vertical streak | a streak plus a tiny beacon; no lit tower body or facade edges |
| Chrysler | invisible | a faint beige smear (~10×30 px at zoom 6) |
| 270 Park | invisible (label only) | an overexposed white square; bloom clips into the Life label |
| 432 Park | invisible | no top light visible |
| One Vanderbilt | invisible | no top light visible |

### Cross-cutting: composition (not on the checklist, but it caps every "at a glance" item)

`CAMERA` is an **orthographic** camera at pitch −34°, yaw −32° (packages/city/src/constants.ts:27; CameraRig.tsx). All four references are **perspective** obliques with a horizon, sky, foreshortening and haze. Even with perfect materials, an ortho view with no horizon will not read "like the photo" at a glance. On top of that, the zone slabs and labels cover about 15% of the island and sit on the ESB crown and the One WTC beacon (decision 64's open item). **For the orchestrator to relay to Dhruv now, not after round 3:** (a) keep ortho and judge the home overview on lighting and materials only, or (b) let R4 give the overview, or at least a review view, a perspective aerial camera with a horizon. Either way, round 1 needs a dev-only perspective review camera so I can compare matched framings (capture list below). `?cam=` currently takes only `lon,lat,zoom[,heightM]`: no pitch, yaw or FOV.

## Fixes by lane (top 3, in priority order)

### R1: city night (N1–N5)
1. **Fix the contrast before adding brightness.** Night roofs and tops go near-black: `top`/`roof`/`topTall` from `#3A3F47`/`#454B54`/`#4A505A` to about `#0E1114`–`#15181C` (L ≤ 0.06); keep the side faces dark. Then make the windows carry the frame:
   - Make sure `NIGHT.windowsLitCore 0.62` / `windowsLitElse 0.42` actually reach the overview. The captures still show C2's 38%, halved at the overview (decision 62), so drop that halving in Midtown/FiDi.
   - Lit windows at L 0.6–0.9, with the brightest ~15% above `BLOOM.threshold 0.8`.
   - Window cells ≥ 2 px at zoom 5, not 1 px specks.
   - Colour mix: about 70% neutral/cool white (4000–5500 K) and 30% warm (2700–3000 K). Ours is currently 52–54% warm in Midtown, vs 23–30% in the photos.

   **Round-1 targets:** lit px (L>0.5) ≥ 6% on the Midtown close-up, ≥ 10% on FiDi, ≥ 3% on the overview island crop; p95 ≥ 0.5.
2. **Six landmarks, each obvious at the overview** (≥ 3 px of lit crown, not covered by a slab or label; move the About slab/label offset or z-order off the ESB crown and the One WTC marker off the beacon):
   - **One WTC:** delete the full-height streak. Build a lit tapering tower: cool-white facade at ~L 0.5, 1–2 px brighter chamfer edges, a 2 px spire and a coloured beacon (the photo shows a blue/white/red spire).
   - **ESB:** light the vertical faces of the upper setbacks (floodlit warm white/gold) plus the tri-colour crown band and the white spire, so it reads as a tower and not a capped rectangle from above.
   - **Chrysler:** chevrons at L ≥ 0.85 warm white, ≥ 6 px tall at the overview.
   - **270 Park:** a crown band, not a solid white roof; cap the intensity so it doesn't clip, and stop the bloom washing over the Life label.
   - **432 Park and One Vanderbilt:** a subtle 1–2 px white top ring.
3. **Avenues, parks and water:**
   - **Avenues:** 1st–12th Aves, Broadway, Park/Lex/Madison, plus the major crosstowns (14th, 23rd, 34th, 42nd, 57th, Houston, Canal, Chambers). Draw them as continuous amber emissive lines (about `#FFB347`–`#FFC46B`), ≥ 2 px at the overview and ≥ 3 px at zoom 5, bright enough to cross the bloom threshold. Other cross streets at ~35%. Car lights as moving red/white points along the avenues (traffic direction is already in streets.bin).
   - **Parks:** Central Park, the Battery and Hudson River Park get a dark-green ground (`#0F2A18`–`#163A22`) with sparse warm path lights.
   - **Water:** dark blue-grey (`#0A1018`–`#0E1620`, distinct from the bg), with soft vertical reflection streaks under bright shore buildings and lit pier outlines.

### R2: city day (D1–D4)
1. **Ground imagery.** Drape the NYC/NYS orthoimagery (decision 66). Water must read dark blue-green/teal (the reference crop is 33% blue/teal; ours is 0.1–2.5%). Parks must be green (reference 13.6%; ours ≈ 0% outside the labels). Fade out the reference grid plane in day mode; it reads as CAD.
2. **Roofs and facades.**
   - **Roofs:** sample roof colours from the ortho at each centroid. Target ≥ 8% warm (brick/tan) roof pixels on the Midtown crop and mean saturation ≥ 0.14.
   - **Facades by type:** masonry tan/brown/brick (about `#8A7560`, `#A08770`, `#7A5A48`); glass towers blue-grey (about `#6F8494`) with a sky reflection.
   - **Landmarks:** give them day materials instead of near-black silhouettes (ESB limestone, about `#B8AE9C`).
3. **Sun, shadows and atmosphere.** Morning sun from the SE (azimuth ~120°, elevation 25–35°), with a shadow map fitted to the view. Shaded faces at ~50% of lit faces, and shadows cast onto the streets. Blue-grey aerial-perspective haze with distance. A sky gradient, which needs the perspective review camera (see Composition).

### R3: platform (P1), built from the photo
1. **Shell and light (the "first glance" read).** A low, dark ceiling (`PLATFORM.ceilingM` 3.6) with exposed beams in dark brown-grey (L < 0.15). Continuous cool-white fluorescent strips along the length. A mid-grey concrete floor and tile walls at L 0.3–0.5. At night, warmer and dimmer; by day, brighter.
2. **Signature elements, all legible at 1440×900:**
   - green steel I-beam columns with the yellow/black base band (~0.6 m)
   - the yellow tactile edge (`PLATFORM.tactileEdgeM` 0.6)
   - a black station sign with a white Helvetica name and real line bullets
   - a red EXIT sign with an up arrow (this is the back-to-map control)
   - column ID plates
   - the PBR tile wall with the mosaic band and name tablet
3. **Framing like the photo.** Eye height ~1.6 m, looking down the platform at ~30° to the track so the train and columns recede to a vanishing point. Content posters on the far wall (DOM, aligned). The stainless car (R4) at the edge with open door pairs and a lit interior (white light, blue seats) visible through the doors.

### R4: train and transitions (M1)
1. **Velocity continuity across segments.** Today every segment eases in and out on its own. The speed drops to 5–20% of its neighbours at 7.84, 8.92, 10.84, 12.20 and 13.16 s (unfold→separate→ride→rejoin→dive→fold). In the new master timeline (dive → stairs; arrive → doors → doorClip; exit stairs → pullOut):
   - Ease in only the first segment and ease out only the last.
   - Match the tangent at every join: one arc-length-parametrised curve, or segments that overlap by 0.15–0.25 s.

   **Pass criterion:** no mid-trip frame below 35% of its ±0.2 s neighbourhood speed, except the train's intended stop.
2. **No pops on the way back.** At 16.64→16.68 s the home hero copy appears in one frame over the "Experience" slab while the camera is still at street zoom (overlapping text until about 17.0 s). Fade the hero copy in over ≥ 0.3 s after the pull-out passes 50%. Also, the camera stops at 17.52 s and then drifts again until about 17.76 s: zero the parallax/lerp velocity (`CAMERA.lerp`) at the end of the trip.
3. **The dive must read as street → stairs → platform.** Today the frame turns ~70–80% teal while the camera flies through the zone slab with giant "About"/"Experience" text (4.0–4.6 s and 12.8–13.2 s). Hide or fade the slabs and labels during the dive and stairs. Build the stainless car: corrugated stainless body, door pairs, windows, a front sign with a line bullet, and a lit interior.

## Captures I need for round 1

**Rules for every capture:**
- Desktop is 1440×900 at DPR 1. Phone is 390×844 at DPR 3 where marked.
- Pin `colorScheme`. Wait 7 s after `__travel.ready()`. Lossless PNG.
- Take each view once as the user sees it, and once with labels and slabs hidden if a review flag exists.
- Write the captures under the lane's `docs/screens/<lane>/round-1/` and send me the paths plus the commit.

**R1 (night, dark):**
1. Home overview, desktop + phone, with bloom on and with `?bloom=0`.
2. `?cam=-73.9855,40.7580,5` (Times Sq) and `?cam=-74.0091,40.7068,5` (Wall St): the gate views.
3. Landmarks at zoom 6, with bloom on and with `?bloom=0`:
   - ESB `-73.9856,40.7483`
   - Chrysler `-73.9753,40.7517`
   - 270 Park `-73.9760,40.7560`
   - 432 Park `-73.9719,40.7616`
   - One Vanderbilt `-73.9787,40.7530`
   - One WTC `-74.0133,40.7131,4,420`
4. Central Park `?cam=-73.9654,40.7829,4` and the Hudson piers `?cam=-74.0110,40.7250,5`.
5. If a perspective review camera exists:
   - **Midtown:** from over Hudson Yards (~40.750, −74.010, ~450 m up), looking ENE, pitch about −15°, horizon in frame.
   - **FiDi:** from over the Hudson SW of the Battery (~40.700, −74.030, ~600 m up), looking NE, pitch about −40°.
6. Draw calls and fps at the overview.

**R2 (day, `?theme=light`):**
1. R1's items 1, 2 and 4, in light.
2. A Google-Earth-like oblique if a review camera exists: from over the harbour (~40.685, −74.025, ~3 km up), looking N, pitch about −30°.
3. A near top-down view of Central Park plus the Hudson shore (judges ortho resolution).
4. Committed asset sizes against `ASSET_BUDGET`.

**R3 (platform):**
1. About and Projects platforms, at rest, night + day, desktop + phone (8 shots).
2. The money shot: one platform with the train in, doors fully open, framed like the photo.
3. A close-up of the sign, a column base and the tactile edge in one frame.
4. The LED countdown board.
5. The section's no-WebGL fallback (rule 4).

**R4 (motion):**
1. MP4s of home → About platform → train to Projects → Exit, night and day, desktop. Use 60 fps if the recorder allows; Playwright `recordVideo` is a variable-rate screencast at 25 fps, so it can hide or fake stutter.
2. Deterministic seek strips: 12 equal steps per segment (dive, stairs, arrive, doors, doorClip, exit stairs, pullOut) via `__travel.seek`.
3. A per-frame log for each trip: rAF delta plus the camera position. I want p50/p95/p99 frame time, the longest frame and long tasks, plus the camera speed curve, to verify continuity numerically. Desktop and phone.
4. Three stills: the train at 50% of decel, doors 100% open, doorClip at 50%.
