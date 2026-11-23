# Lane C1 (city final run: scope + data) → Lane I

Branch `lane/c1-scope-data` (from `next` @b5bee97). Decision 1 of docs/CITY-FINAL-RUN.md: render Manhattan only, the Battery → 110th St; beyond the edge a dim, out-of-focus haze of more city, never interactive.

**PROGRESS line:** `Nov 22 · C1 scope + data: Manhattan Battery → 110th St only (bounds.json, 628-vertex clip from gthc-hcne ∩ the inkn-q76z 110th St centerline); city.bin 43,391 → 29,650 (0.77 MB gz), subway 29 → 25 routes / 496 → 116 stations, boroughs = the clip; haze.bin 5,898 real out-of-scope footprints (53 KB gz) drawn by scene/Haze.tsx in 2 draw calls; zones/travel/globe byte-identical; check-orientation scope checks pass.`

## 1. What changed (all real data, nothing invented)
| File | Before | After |
|---|---|---|
| `bounds.json` (new, ScopeBounds) | n/a | clip = gthc-hcne Manhattan **main island** (4 m coast, the zones' coast) minus the half-plane north of the 110th St centerline; 628 vertices, 37.71 km², 10.1 KB. `north` = [40.8058, −73.9711] (Hudson) → [40.7912, −73.9358] (East River) |
| `city.bin` (CTY3, format unchanged) | 43,391 records (Manhattan 40,149 + Bronx 884, Brooklyn 1,479, Queens 839, SI 40), 1.39 MB raw / 1.12 MB gzip | **29,650** (all Manhattan, box centre strictly inside the clip), **0.95 MB raw / 0.77 MB gzip**. Same order; fields 0–5 and 7 bit-identical to the old records (checked: an ordered subsequence); `delay` re-normalised to the new farthest record; META recomputed (p90 50.86 m, grid −28.01°, gridAngleAll = gridAngleManhattan) |
| `subway.json` | 29 routes, 261 shapes, 10,033 vertices, 496 stations, 434 KB | **25 routes** (G, FS, H, SI dropped: nothing in scope), 111 pieces, 1,612 vertices, **116 stations**, 72.6 KB. Colours unchanged. Shapes are simplified exactly as before, then clipped, so every in-scope vertex is the old one; a line that leaves ends at its exact crossing (132 edge vertices); pieces < 30 m (pier-tip slivers at the Battery, R) dropped; identical pieces merged |
| `boroughs.json` | 5 boroughs, 50 m rings, 111 KB | **1 borough** (id "1", Manhattan), its one ring = the clip, 10.1 KB |
| `haze.bin` (new, HAZ1) | n/a | **5,898 points**, 69.1 KB raw / **53.4 KB gzip**: Manhattan north of 110th + the other islands 3,883, Brooklyn 1,109, Bronx 485, Queens 413, Staten Island 8 |
| `zones.json`, `travel.json`, `globe.bin` | | **byte-identical** (md5 7f8c9fd5…, 372db65c…, 3ca889df… before and after the full offline pipeline) |

Pipeline: `scripts/data/bounds.mjs` (new; `buildScope()` is called by build-city, build-subway, build-boroughs and check-orientation, so the step order doesn't matter), `scripts/data/haze.mjs` (new; written by build-city.mjs, which parses every footprint anyway). **No package.json change needed:** fetch.mjs's default sources now include `scope` (the 110th St streets) and `haze`; build-boroughs.mjs also writes bounds.json; build-city.mjs also writes haze.bin. Rebuilds are deterministic (two runs, identical md5s).

## 2. The 110th St line (NYC Street Centerline inkn-q76z)
- zones-streets.geojson has only CATHEDRAL PKWY of 110th, so the scope fetches its own file, `data-raw/scope-streets.geojson` (boroughcode '1' AND stname_label IN ('CATHEDRAL PKWY', 'CENTRAL PARK N', 'E 110 ST'): 8 + 5 + 10 = 23 segments, fields re-verified live 2026-11-22, rows updated 2026-11-21). One NYC Open Data request; nothing else hit the network.
- Same method as the zones (zones.mjs streetLine/halfPlane, now exported; zones.json unchanged): street-graph path from Riverside Dr (zones.mjs's own n110 hint) to E 110th's east end at the FDR; Frederick Douglass and Duke Ellington circles joined straight; straight on into both rivers. check-orientation proves the zones' Cathedral Pkwy edge lies on this line (0.0 cm) and every zone is ≥ 99.9% inside the clip.
- **FOR DHRUV (non-blocking): the 110th St stations sit on the line.** Strict inside: the 1's Cathedral Pkwy (118, 26 m south) is kept; the B/C's Cathedral Pkwy (A17, **1 m** north), the 2/3's 110 St (227, 107 m north) and the 6's 110 St (623, 26 m north) are dropped, and those lines end at the edge. A 150 m tolerance for the north edge's stations is a one-line change in build-subway.mjs if he wants them.

## 3. Other decisions (safe defaults, GO WIDE)
1. **Main island only.** Roosevelt, Governors, Randalls/Wards, Liberty, Ellis and U Thant islands are Manhattan (borough 1) but outside the single-ring clip (ScopeBounds.clip is one ring). Their buildings are haze; the F's Roosevelt Island station and the tram are gone.
2. **Pier tips.** 3 Manhattan footprints south of 110th have their centre ≤ 26 m off the 4 m coast (Midtown Hudson piers). They're in neither city.bin nor the haze (no ghost box at the city's own edge). The next off-island footprint is 237 m out (Roosevelt Island).
3. **The outer-borough download stays, as the haze source.** The brief said to remove the outer/SI fetch AND to build the haze from buildings-outer heights; a fresh `npm run data` needs the file for the second, so fetch.mjs keeps the query (renamed `haze`, string-identical to part 5 + lane SI's, so the file and haze.bin rebuild identically) and **`scripts/data/outer.mjs` is deleted** (its constants moved into fetch.mjs). city.bin no longer reads it for buildings.
4. **Nothing across the Hudson.** New Jersey isn't in NYC Open Data, so the haze is north of 110th and across the East / Harlem rivers only. FOR DHRUV: Jersey City / Hoboken would need a new (non-NYC) source.
5. `docs/screens/t1/paths.svg` is redrawn by travel.mjs from boroughs.json (a QA drawing). I restored the committed one; the next `npm run data` will redraw it with the scope outline only.

## 4. Haze.tsx (`packages/city/src/scene/Haze.tsx`)
- Three.js primitives with a small ShaderMaterial each (Dhruv's "proven libraries" note): one `InstancedMesh` of unit boxes (the real footprint, height capped at 20 m × verticalScale, flat faces, alpha 0.14 at the edge; the first capture's 36 m / 0.21 stacked into a dark wall north of 110th) and one `Points` (square, integer device px = round(1.5 × dpr), no falloff, warm/cool window colours from WINDOWS, alpha ≤ SCOPE.haze.maxOpacity 0.35 × brightness). Both fade with the precomputed edge distance (smoothstep 0 → 5 km) into THEME.haze, so it reads right before C2's fog; both have `fog: true` + three's fog chunks, so C2's scene fog also applies (check the tuning then: if C2's far fog hides the haze completely, raise its far or exclude `name === "haze"`).
- **2 draw calls**, raycast no-op, depthWrite off, frustum culling off, no per-frame work (uniforms only). Theme: `themeUniforms.uDay` (shared object): by day 15% of the lights at × 0.6, silhouettes in THEME.light. Mounted with ONE line in City.tsx on the street layer (`{stage >= 1 && <Haze verticalScale={vs} />}`) + its import; nothing else in City.tsx changed. The planes follow the scope by themselves (landRect from boroughs.json + 15%).
- SCOPE.haze stays { points: 6000, maxOpacity: 0.35 } (no constant change). Request (optional, next contracts pass): `SCOPE.hazeUrl` or `CityProps.data.haze`; today Haze.tsx derives `/data/haze.bin` from SCOPE.boundsUrl.

## 5. For the other lanes
- **C2 (tiles):** chunk the cropped city.bin; every record is Manhattan now, so `outerMask`/`aOuter` and `WINDOWS.outerDensity` are dead code (always 0). bounds.json's bbox is the tile extent.
- **C4:** the subway slab can use `bounds.json` (clip/bbox) for its size and edge; every travel.json leg point is inside the clip (802/802).
- **City.tsx comments** in `landRect` still describe five boroughs and Staten Island (left as is: City.tsx is shared).
- `CITY-BUILD.md` §2.4 has the scope, bounds.json, haze.bin and the real subway/boroughs shapes; D2 is marked superseded.

## 6. Verify
- `node scripts/data/build-city.mjs && build-subway && travel && build-boroughs && zones && check-orientation && globe && stats` (offline; data-raw present): all pass. check-orientation now asserts: bounds.json valid + fresh, boroughs.json = the clip, 29,650/29,650 building centres strictly inside, 116/116 stations strictly inside, 1,612 route vertices inside or on the edge, nothing north of 110th, all 11 RIDE_STATIONS stops present, travel.json 802/802 points inside, haze.bin (≤ 6,000 points, < 100 KB gz, all outside the clip, sorted, edge distances exact), META bit-exact, the zones checks, zones inside the scope.
- `npm run check`: passes.
- Captures: see §7.

## 7. Captures (`docs/screens/c1/`; production build, `next start` on :3141 under the shared lock, held 18:51–18:55)
- `grid.png`: default view, desktop 1440×900 + mobile 390×844 at t = 0.5 / 2 / 5 s. **25 draw calls desktop and mobile (Haze = 2 of them), 60 fps both**, first draw 435 / 451 ms, no page errors. city.bin 0.95 MB raw / 0.77 MB gzip.
- `variants.png` + `variant-*.png` (t = 5 s): `cam=-73.975,40.765,0.5` the whole scope with the haze around it (Harlem above the edge, Roosevelt Island, LIC, Downtown Brooklyn); `cam=-73.957,40.799,2` toward the 110th St edge (land and buildings stop at the line; Harlem is faint silhouettes + dim lights in rows along its avenues); `cam=-73.99,40.705,2` and `cam=-73.955,40.75,2` across the East River (Downtown Brooklyn, LIC/Roosevelt Island as faint low shapes).
- `scope.png` / `scope.svg`: a flat QA map of bounds.json (110th St edge in teal), the clipped subway.json and every haze point (opacity ≈ its edge fade).
- Not captured: light theme (nothing sets uDay = 1 until C5's toggle lands; Haze reads it already).
