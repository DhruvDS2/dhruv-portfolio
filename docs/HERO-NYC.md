# Hero: layered 3D NYC

The decided direction for the site, as of Nov 20, 2026. This replaces the pixel-skyline hero and the earlier design directions.

The design mocks are in `docs/reference/canvas-designs/`:

- `Groma.dc.html` is the target look.
- `Metro3D.dc.html` has the interactions and the About globe.

Treat both as references only. They're hand-drawn on a 2D canvas, with fake geometry. Rebuild them for real; don't port them.

## The look

The look is modeled on Dhruv's groma.md code-architecture view (screenshot: `docs/reference/groma-reference.png`).

- **Background:** near-black (`#050607`). Text is in Helvetica, plus JetBrains Mono for small labels on the map.
- **Two stacked, see-through layers, each with a faint grid:**
  - **L1, underground:** the real NYC subway lines in MTA colors, with trains moving along them.
  - **L2, street level:** borough outlines and the 3D buildings.
- **Station entrances:** amber (`#E8A33D`) dashed vertical lines that connect each station on L2 down to the tracks on L1.
- **Buildings:** dark extruded blocks (top `#3A3F47`, sides `#22262B` and `#1A1D21`).
  - Real footprints and heights for Manhattan and Downtown Brooklyn.
  - Simplified, low, sparse blocks elsewhere.
- **Landmarks:** taller blocks with a small teal marker and a mono label. These are Empire State, 270 Park (JPMC), One WTC, 432 Park and Hudson Yards, and Times Square needs to read clearly.
- **Section slabs:** wide, low blocks with a teal top (`#2E6E5E`, hover `#3B8F79`). Each shows a mono label and the place name underneath.
- **Map style reference:** a dark NYC subway map (`docs/reference/dark-subway-map.png`). It uses rounded bends, bundled parallel lines with dark outlines between them, and white station dots with black outlines.

## Intro animation

1. The layers fade in.
2. The subway lines draw themselves along their routes.
3. The street-level layer separates upward.
4. The station entrances drop down.
5. The buildings rise, starting from Times Square and moving outward.
6. The labels fade in.

The whole sequence takes about 3.5 seconds.

## Sections: six Manhattan zones (zones v2, Nov 21, 2026)

The sections are zones of Manhattan, north → south. This replaces the earlier "five boroughs plus the last stop" mapping (kept below, struck, for history). Nav order is About, Projects, Experience, Interests, Life, Say hi.

| Zone | Area | Corners / notes |
|---|---|---|
| interests | Upper West Side, 59th–110th, Central Park West to the Hudson | CPW & 59th (≈ 40.7681, −73.9819), CPW & 110th (≈ 40.7990, −73.9580) |
| life | Upper East Side, 59th–96th, 5th Ave to the East River | 5th & 59th (≈ 40.7645, −73.9730), 5th & 96th (≈ 40.7865, −73.9565). Subtitle "Cooking, and everything else" |
| Central Park | divider, not a section | no tint, no hover |
| about | Midtown, 34th–59th, river to river | "You are here" pulse at Times Sq. Travel lives here (the globe of the 10 cities), not as its own zone |
| projects | 34th to Canal, river to river | east edge follows the Manhattan Bridge approach to the river. Holds the project line |
| buffer | Canal to Chambers | scenery, no zone |
| experience | south of Chambers | Chambers extended along the Brooklyn Bridge approach to the river; excludes the tip |
| say-hi | south of Battery Pl / State St | last stop, opens contact |
| scenery | above 110th and the other 4 boroughs | land, subway, sparse towers, Downtown Brooklyn and LIC skylines |

Each polygon is built past the shoreline into the water, clipped to the Manhattan boundary (NYC Open Data gthc-hcne) and checked at `?gap=0` against the building footprints. Polygons ship as `public/data/zones.json` (`[{ id, rings: [[x, z], …][] }]`, shared projection). Anchors, labels, nav order and style are the `ZONES` / `ZONE_STYLE` contract in `packages/city/src/constants.ts`.

Interactions: hovering a zone raises its teal tint (0.18 → 0.30) and boosts the window lights of the buildings inside it (× 1.4); clicking opens the section (fly-to + panel). The project line runs on L2 along Broadway from Herald Sq to Canal (Lane C, zones v2), replacing the Brooklyn category branch lines described in "Projects: built to keep growing" below.

<details><summary>Superseded: five boroughs plus the last stop</summary>

### (superseded) Sections: five boroughs plus the last stop

| Section | Place | Slab sits at |
|---|---|---|
| About | Manhattan | Times Square, with the "You are here" marker |
| Projects | Brooklyn | Downtown Brooklyn |
| Experience (work and research) | The Bronx | |
| Travel (places visited) | Queens | near JFK and LaGuardia |
| Interests | Staten Island | ferry terminal |
| Say hi (contact) | the last stop | terminal station at the end of the 7 line |

How the interactions work:

- Hovering a slab lifts it up.
- Clicking a slab flies the camera to it, and the section panel slides in on the left.
- "Back to the map" returns to the full view.
- Mouse movement orbits the camera slightly.
- The nav bullets (A, P, E, T, I, S) match the sections and work the same as clicking a slab.


</details>

## Projects: built to keep growing

Each project category maps to a subway line running through Brooklyn. The lines branch from fixed starting points in Downtown Brooklyn — no hand-placed geometry.

| Category | Lines | Color |
|---|---|---|
| agents | 4 / 5 / 6 | green |
| ml-research | B / D / F / M | orange |
| infra | A / C / E | blue |
| product | N / Q / R / W | yellow |
| graphics | G | light green |
| hackathon | 7 | purple |

Each project is a station on its category's line, ordered by `date` (oldest first, newest at the end of the branch). Station positions are computed from the fixed starting point plus the station index along that line — a new project extends its line outward; no existing station moves.

Featured projects (maximum 3–4 at any time) also get a **big teal slab** in the Brooklyn layer, the same visual treatment as the section slabs. The rest are **station dots** with a hover label showing the project name and tagline.

A mono label over Downtown Brooklyn reads: `Projects · N stations`, where N is computed at build time from `projects.ts`.

**Projects panel** (opens when the camera flies to Brooklyn):
- Featured cards at the top (name, tagline, stats, stack chips, links, demo media)
- An "and the rest" grid below, filterable by category
- Category filters use the route-bullet style (colored circle + letter/number)

**Acceptance test:** add 30 fake projects across all categories (5 per category for 6 categories) and confirm labels don't overlap when nothing is hovered. Then remove the fakes.

**Rules:**
- Station order is determined solely by `date`. Projects with no `date` float to the bottom of their line.
- Never hand-place stations. The layout algorithm owns positions.
- If you change a station's line assignment (category), all subsequent stations on that line shift. Document the change in PROGRESS.md.

## About: the globe

The globe is a 3D dotted globe of land masses. The dots sit on a 1.25° grid, which is fine enough to zoom in.

It shows the cities Dhruv has lived in, in this order:

1. Ahmedabad
2. Toronto
3. Mumbai
4. Bangalore
5. San Jose
6. Charlotte
7. Orlando
8. St. Louis
9. Austin
10. Dallas (now)

Behavior:

- Each move draws in order as an orange (`#FF6319`) great-circle arc.
- The camera follows each leg. It zooms out for long flights and in for short hops, then settles on the USA, with all the US cities labeled.
- Users can drag to spin (with inertia), scroll, pinch or double-click to zoom, and click a city to fly to it.
- Buttons: World, USA, India, +, −.
- Dallas has a pulsing red "now" marker.
- Below the globe is a numbered list of all 10 cities.

## Hero copy

- **Badge:** ⚠ UNDER CONSTRUCTION, in the MTA notice style: yellow `#FCCC0A` with black text.
- **Name:** Dhruv Sharma
- **Roles:** Engineer → Researcher → Curious, casually
- **Intro:** "Hey, I'm Dhruv. I work at the intersection of ML research, RL environments and applied AI."
- **Small line:** CS at UT Dallas, May 2027

## Tech

- **Three.js**, through react-three-fiber and drei, inside the existing Next.js app.
- **Rendering:**
  - Buildings use instanced or merged meshes.
  - Subway lines are flat ribbons or tube geometry with rounded joins.
  - Lighting: one directional light with soft shadows, plus ambient light.
- **Camera:** an orthographic or low-FOV perspective camera at an isometric angle. Use GSAP or drei `CameraControls` for the fly-to.
- **Performance:**
  - Preprocess the data at build time into compact files under `public/data/`.
  - Target 60fps on a MacBook Air.
  - Fall back to a static rendered image on low-power devices and when `prefers-reduced-motion` is set.

## Data sources

Download these once and preprocess them with a script in `scripts/`.

| What | Source | Notes |
|---|---|---|
| Building footprints and heights | NYC Open Data, "Building Footprints" | Use the roof-height field. Keep Manhattan below about 59th St and Downtown Brooklyn at full detail; decimate the rest. |
| Subway routes and stations | MTA GTFS static feed (`shapes.txt`, `stops.txt`, `routes.txt`) | Route colors come from `routes.txt`. |
| Borough outlines | NYC Open Data, "Borough Boundaries" | Simplify the shapes. |
| Globe land mask | Natural Earth land polygons, or the `global-land-mask` Python package | Generate a 1.25° grid, the same approach as the mock. |

Verify the dataset names and fields when you download them. Don't hardcode guesses.

## Rules

Follow `RULES.md`. In particular:

- Never invent metrics or personal details. Use `[PLACEHOLDER]` instead.
- No Texas A&M anywhere on the site.
- No puns in the copy.
