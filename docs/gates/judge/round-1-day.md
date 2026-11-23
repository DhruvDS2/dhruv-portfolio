# JUDGE round 1: day (lane R2), Nov 23, 2026

**This is round 1 of 3 for R2.**

**Judged:** R2's round-1 captures in `.worktrees/dp-r2/docs/screens/r2/round-1/` (light theme; desktop 1440×900 DPR 1, phone 390×844 DPR 3; merged to `next` at 0c770cb):
- overview, desktop and phone, plus the `?bloom=0` variants
- Times Sq, Wall St, Central Park and Hudson piers, desktop and phone
- the committed z17/z15 tiles at native resolution
- the `?vs=1.5` extras and `midtown-wide`
- perf and Lighthouse JSON

I also read `docs/handoffs/r2-to-i.md`.

**Reference** (local-only, never committed): `docs/reference/target/day-aerial.png`.

**Side-by-sides** (local-only, git-ignored), in `docs/gates/judge/sbs/round-1/` of the dp-judge worktree:
- `sbs-day-1-overview.png`
- `sbs-day-2-closeups.png`
- `sbs-day-3-vertical-scale.png`
- `sbs-day-4-shadow-bands.png`

**Scope (orchestrator's limits):**
- **(a)** The perspective oblique framing can't be captured until R4's camera merges (decision 77). The look is graded from the orthographic views and the top-down tiles, and the framing is marked pending R4, not a FAIL against R2.
- **(b)** The vertical scale is Dhruv's call, not R2's lever. One line on it is below.

## Measurements (same method and crops as round 0)

| crop | mean sat | green | blue/teal | warm roofs |
|---|---|---|---|---|
| REF Manhattan + rivers | .17 | 13.6% | 33.0% | 10.7% |
| REF Midtown crop | .15 | 6.2% | 18.6% | 17.9% |
| REF FiDi/Battery crop | .15 | 8.4% | 28.0% | 9.2% |
| round 0, ours overview (before) | .11 | 13.0%\* | 0.8% | 0.1% |
| **round 1, ours overview** | .19 | 19.2% | 31.0% | 6.1% |
| **round 1, midtown-wide** | .18 | 12.5% | 36.5% | 11.6% |
| **round 1, Times Sq** | .13 | 1.5% | 30.8%† | 20.8% |
| **round 1, Wall St** | .21 | 20.2% | 44.2% | 9.0% |
| **round 1, Central Park** | .16 | 12.3% | 27.4% | 16.5% |

\*Round 0's "green" was the teal labels. †In Times Sq, blue/teal is mostly the glass curtain walls, not water.

Every axis is now inside or near the reference's range.

The z17 tiles are a crisp 0.90 m/px true ortho. Their baked shadows point NW, which agrees with R2's sun (azimuth 125°, elevation 32°).

## Checklist

| # | item | grade | one-line reason |
|---|---|---|---|
| D1 | Reads like Google Earth from above (look) | **PASS** | Photo ground, sunlit textured massing, teal rivers with wakes and boats, and green parks. Wall St, piers, Central Park and midtown-wide all read as a Google-Earth-style aerial at a glance. |
| D1-f | Oblique perspective framing, horizon and haze | **PENDING R4** | The map camera is still orthographic, so there's no horizon, and the imagery ends in a map-space blob fade. To be graded once R4's perspective camera lands. |
| D2 | Parks, streets and water real | **PASS** | Real 2018 orthoimagery: Central Park's ball fields, paths and reservoir; piers and the Battery crisp; rivers dark teal with wakes. Minor: a straight tonal seam in the Hudson (the reference has one too). |
| D3 | Shadows | **FAIL** | The direction is right, but the casters at 2× real height throw hard, ~1 km parallel bands across the Hudson (piers, Wall St). They also double the shadows already baked into the true ortho ground. The reference's open water is clean. |
| D4 | Roof colours varied | **PASS** | Roofs are sampled and projected from the ortho: warm roofs 6–21% vs 9–18% in the reference, saturation .13–.21 vs .15–.17. Minor: the projected roofs are soft and blotchy at zoom 5. |

Not graded here:
- **Perf passes:** 23–36 draw calls by day, 60 fps desktop and phone, Lighthouse mobile 95/94/94; ortho 25.21 / 30 MB, textures 0.20 / 12 MB.
- **Landmark models** render as white needles or plastic by day (432 Park, One WTC, ESB). That's R1's day material (R2 request 3.4), so it stays open on R1.
- **Licence:** CC BY 4.0 needs the credit line R2 proposed before launch; it's flagged for Dhruv.

**Vertical scale (for Dhruv):** **1.5 reads closer to the target.** At 4, walls fill ~80% of the close-ups, hiding the streets and the roof imagery, and the supertalls become ~1.7 km needles. At 1.5, the street grid, roofs and Central Park sit in the photo's proportions (sbs-day-3).

## Fixes for R2 (priority order)

1. **D3: shadows only where the photo has none.**
   - The ortho ground already carries the real 2018 shadows from almost the same SE sun. Stop it receiving our cast shadows, or cap them at ≤ 30% strength on land and 0 on water using the NIR water mask from the data step, written into the tiles' alpha or a 1-bit mask.
   - Keep building-on-building shadows. Set the caster depth to the drawn height (`uVScale`), so the shadows on walls match the visible geometry instead of today's 2× real height on a 4× model.

   **Pass:** no cast-shadow bands on the Hudson or East River in the piers and Wall St views, and no doubled shadows in the streets.
2. **Roof crispness and the water seam (D4/D2 polish).**
   - Roofs: the roof projection (2048² over the view's ground box) smears into soft white blotches at zoom 5. Fit the projection box to the visible roofs, use 4096² on desktop, and sample z17 for close-ups.
   - Water: feather or colour-balance across the JP2 source-tile boundary that leaves a straight tonal edge in the Hudson (piers view, top left).
3. **Ready the haze and edges for the perspective camera (D1-f).**
   - Replace the map-space blob fade (1.5–2.5 km off the scope, which reads as a torn-paper vignette on the overview) with distance haze through the fog owner (request 3.3), so the imagery dissolves toward the horizon rather than at a fixed outline.
   - The reference shows NJ, Brooklyn and Queens under light haze for many km. If the perspective view exposes the 2.6 km edge, add a coarse z14/z15 outer ring within the ~4.8 MB left in `ASSET_BUDGET.orthoMB`, or make the haze opaque before the imagery runs out.

## Captures I need for round 2 (R2)

- **The round-1 set again at the same views:** overview desktop and phone, Times Sq, Wall St, Central Park, piers. Take each at vs 4 and vs 1.5 until Dhruv decides.
- **Shadow proof:** piers and Wall St at zoom 5 and at zoom 3 (more river in frame).
- **A roof close-up:** `?cam=-73.9855,40.7580,6` (Times Sq, zoom 6), to judge roof crispness.
- **Once R4's perspective camera is on `next`:**
  - the Google-Earth oblique: from over the harbour (~40.685, −74.025, ~3 km up), looking N, pitch about −30°
  - a Midtown oblique with the horizon in frame
  - one view at the default home framing

  These grade D1-f, including how the haze, sky dome and imagery edge meet.
