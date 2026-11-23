# JUDGE round 1: platform (lane R3), Nov 23, 2026, ~00:10

**This is round 1 of 3 for R3.**

**Judged:** R3's round-1 captures in `.worktrees/dp-r3/docs/screens/r3/round-1/` (commit 976a7da, merged to `next` per decision 79):
- the resting views: About and Projects, night/day, desktop/phone
- `about-along-{night,day}` (the money-shot framing, no train)
- `about-detail-{night,day}`
- `about-board-night`
- `about-nowebgl`
- `perf.json`

I also read `docs/handoffs/r3-to-i.md`. The train is R4's, so the platform is judged without it, and what the train must add is listed below.

**Reference** (local-only, never committed): `docs/reference/target/platform.png` (West 4 St).

**Side-by-sides** (local-only, git-ignored), in `docs/gates/judge/sbs/round-1/` of the dp-judge worktree:
- `sbs-1-along.png`: the along view, night and day, vs the photo
- `sbs-2-rest-detail.png`: the resting, detail, phone and board views, plus the colour-check table
- `sbs-3-edge-gap.png`: the edge/track gap, zoomed

**Method:** a visual side-by-side, plus median colours of matched regions (ceiling, columns, bases, edge, floor, whole frame).

**Round 0's camera escalation is answered.** Decision 77: the map camera becomes a perspective aerial. Overview grades from round 1 on use perspective views.

## Verdict: platform **FAIL** (close). Round 2 is needed.

The iconography is right. Every NYC signature element is present, correctly placed and legible, and the night colour balance is already close to the photo (frame median `#615846` vs `#514533`). It does not yet *read like the photo*. It looks like a clean, evenly lit CG render: the ceiling is a black void, the fixtures are short and separate, the columns are bottle-green, the yellow edge is dull, and at rest the poster wall seems to stand on the platform edge.

## Checklist

| # | sub-item | grade | one-line reason |
|---|---|---|---|
| P1.1 | Recognisable as an NYC platform at first glance | **PASS** | Green columns with yellow/black bases, a black sign with route bullets, a red EXIT, a mosaic band and tablet, tile, the yellow edge and an amber board are all readable in every framing. |
| P1.2 | Reads like the photo (the run's bar) | **FAIL** | Evenly lit CG look; P1.3–P1.5, P1.7, P1.8 and P1.10 below are the gap. |
| P1.3 | Ceiling and beams | **FAIL** | Neutral black between beams (`#12100C`) vs warm brown (`#2D210E`, sat .68). The beams read as black silhouettes, and the day ceiling is also black. |
| P1.4 | Fluorescent strips | **FAIL** | Short separate fixtures (~2 m each, gaps 2–3× their length) in two rows, vs the photo's continuous run along the platform edge. |
| P1.5 | Light and falloff | **FAIL** | PMREM-only, uniform light: nothing is brighter under the strips, nothing darker between them, the floor has no sheen, and there are no contact shadows at column feet or wall joins. |
| P1.6 | Columns: form, bases, ID plates | **PASS** | Placement and rhythm are right. The base yellow `#966B0D` matches `#875A03`, with a black foot and an ID plate. |
| P1.7 | Column paint | **FAIL** | `#122818` (hue 137°, sat .56) vs the photo's weathered olive-grey `#323E2F` (hue 104°, sat .24): too dark, saturated and blue-green. |
| P1.8 | Yellow tactile edge | **FAIL** | Width and position are right, but the colour is `#8F6731` (V 143) vs `#D6A13F` (V 214): about a third too dark and brown. By day it desaturates to beige. |
| P1.9 | Track bed | **PASS** | Rails, ties, ballast and the third rail are present (detail view). |
| P1.10 | Track gap at rest and along | **FAIL** | In the resting and along views, the far wall's tile runs straight down to the yellow line. No pit, rail or dark band shows, so the wall reads as standing on the edge. |
| P1.11 | Station sign | **PASS** | Black, white sans name, real bullets (1 2 3 / 4 5 6), hung from the ceiling like the photo. |
| P1.12 | EXIT sign | **PASS** | Arrow, red EXIT and the street name, the same composition as the photo. |
| P1.13 | Tile wall, mosaic band and name tablet | **PASS** | The tile scale, mosaic band and framed tablet read as authentic. |
| P1.14 | Posters (content on the far wall) | **PASS** | The DOM sits on the wall in perspective, framed, legible and interactive. |
| P1.15 | LED countdown board | **PASS** | Amber mono on black, with bullets, section names and minutes. |
| P1.16 | Framing (the along / money shot) | **PASS** | Eye height, the vanishing point and the column recession match the photo. |
| P1.17 | Day vs night | **PASS** | Night is warmer and dimmer (sat .26), day brighter and cooler (sat .04). The ceiling caveat is in P1.3. |
| P1.18 | Phone | **PASS** | Square-on, the sign full width, and the EXIT, board and poster legible. The top ~20% is the black ceiling void, which P1.3 fixes. |
| P1.19 | Stairs to the street entrance | **not captured** | Ungraded. Needed in round 2. |
| P1.20 | No-WebGL fallback (RULES 4) | **PASS** | /about renders fully as a plain page. |
| P1.21 | Perf | **PASS** | 9 draw calls and 60 fps desktop + phone (headless, Metal GPU). A real phone hasn't been measured. |

## Fixes for R3 (priority order)

1. **Ceiling and light (P1.3, P1.4, P1.5; this also lifts P1.8).**
   - **Ceiling and beams:** use a warm brown-grey albedo (painted steel and concrete, about `#4A3B28`). Target the rendered between-beam median at about `#2A2012`–`#33281A` at night (L 0.12–0.18, hue 30–40°, sat ≥ 0.5). Beam undersides near a tube should be visibly lit.
   - **Strip runs:** continuous rows of 4 ft tubes (1.22 m, gaps ≤ 0.15 m). One row directly above the yellow edge and one over the back half of the platform. Emissive L ≥ 0.95, with the housing visible.
   - **Falloff:** add analytic line-light terms from those rows to the station material (0 extra draw calls). The edge and the floor under the strips should come out ~1.3–1.5× brighter than between the rows.
   - **Floor and AO:** floor roughness ~0.55, so a soft streak shows under the run. Baked vertex AO at wall/floor joins, column feet and beam/ceiling joins.
   - **Day:** the ceiling must follow `uDay` too; it is black in both themes today.
2. **Make the track gap read at rest (P1.10).**
   - The far (track) wall below platform level should be dark soot concrete (`#1C1813`–`#241E17`), with the tile starting ≥ 0.3 m above platform level, as in real stations.
   - Show the platform edge's vertical face as a dark lip.
   - Tilt the resting camera ~3–4° down, or raise the eye to ~1.7 m, so the far rail and a strip of ballast show. A specular glint on the rail helps.

   **Target:** a continuous dark band ≥ 12 px tall between the yellow edge and the tile in the 1440×900 rest view, and a visible rail in the along view.
3. **Colour corrections (P1.7, P1.8).**
   - **Column paint:** weathered olive-grey green, albedo about `#3A4A3C`, so the rendered median lands near `#323E2F` (hue 100–115°, sat ≤ 0.3).
   - **Edge strip:** safety-yellow albedo about `#E8B800`, with a raised-dot tactile normal map. Rendered median at night about `#D0A040` (V ≥ 200). By day it keeps its saturation instead of going beige.

Nice to have, not blocking: I-beam column profiles with flanges and rivets, grime decals near the floor, and a softer fade at the bottom of the poster.

## What the train must add (R4, graded under motion/R4 when captured)

- **Fill the track side of the money shot**, ~35–40% of the frame as in the photo. The body is smooth stainless with a warm reflection of the station light (rendered about L 0.55–0.7). Rounded windows with gold/brown gaskets, door pairs with windows, a car number, and an amber/LED route-and-destination sign at the window with the line bullet.
- **Open door pairs** show a lit interior: cool-white light, blue/grey bench seats, stainless grab poles, and the far-side doors.
- **The car sill** sits at platform level ~0.1 m beyond the yellow edge; in the photo the edge meets the sill. A train in the station also hides P1.10 in the along view, but the resting view without a train still needs fix 2.
- **At night**, the interior light and headlights get the subtle bloom (decision 65).

## Captures I need for round 2 (R3)

- **The round-1 set again at the same camera poses**, so I can diff them: 8 resting views, along ×2, detail ×2, board, no-WebGL, plus perf.json.
- **The along view at night with bloom on and with `?bloom=0`.** The tubes are now bloom candidates.
- **A ceiling shot:** from the resting eye point, pitched ~30° up, night + day, to judge the strip runs and the ceiling colour.
- **The stairs (P1.19):** the stair foot seen from the platform; mid-flight looking down; and the stair top at the street entrance looking down. Night, desktop.
- **If R4's train is on `next` by then:** the money shot with the train in and doors open, night + day, for the train notes above.
