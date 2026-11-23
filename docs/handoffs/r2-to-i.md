# Lane R2 (REALISM RUN: city day = "Google Earth morning") → Lane I

Branch `lane/r2-day` (from `next` @b6fab0d; `next` merged in up to 6285bcd: decisions 72–79, R4's view.ts, R3's platforms; one conflict in City.tsx imports, both kept). Brief: docs/REALISM-RUN.md (R2), decisions 65–76. Captures: `docs/screens/r2/round-1/` (the JUDGE's round-1 list). Light mode = this look; night (uDay 0) draws none of it.

**PROGRESS line:** `Nov 23 · R2 day look: NYC's 2018 6-inch true orthoimagery (data.cityofnewyork.us hxws-3mbm + the Brooklyn/Queens/Bronx shores by HTTP Range; © City of New York (OTI), CC BY 4.0) as z14–17 webp tiles (1,523, 25.2 MB) draped by day in ONE instanced draw (texture array, LOD by zoom/distance, lazy); city.bin ROOF chunk (roof colour sampled from the ortho + facade class); day PBR buildings (MeshStandardMaterial + GPU placement, projected ortho roofs, brick/stone/panel/glass facades, Poly Haven CC0 textures + HDRI, 0.2 MB); SE morning sun with view-fitted soft shadows (1 caster draw), hemisphere fill, sky gradient (a horizon dome for a perspective camera), the imagery fading into the haze (no grid plane by day). 23 draw calls at rest by day (≤ 36 in the close-ups), 60 fps desktop + 390×844; Lighthouse mobile / 94 (median of 95/94/94) in light; travel + home specs 20/20.`

## 1. Sources and licences (verified live 2026-11-22/23)
| Asset | Host | Product | Licence | Committed |
|---|---|---|---|---|
| Orthoimagery (Manhattan) | data.cityofnewyork.us (NYC Open Data; downloads 302/303-redirect to its Socrata blob store `sa-core-blob-storage-us-east-1-fedramp-prod.s3-fips.us-east-1.amazonaws.com`, the standard NYC Open Data attachment mechanism) | `hxws-3mbm` "2018 Orthoimagery Manhattan", NYC OTI: 6-inch true ortho, flown 2018-04-14 … 05-02, 4-band JP2 in EPSG:2263 (3,067,528,156-byte zip, downloaded whole, resumable) | **CC BY 4.0** (maps.nyc.gov/tiles: "Each of these map tile sets are © City of New York, licensed for reuse under the Creative Commons Attribution (CC BY 4.0)"; nyc-geo-metadata Metadata_AerialImagery.md: Use Limitations "CC BY 4.0", Access Rights "Public") | `apps/web/public/ortho/` 1,523 webp + index.json + README.md: **25.21 MB** (ASSET_BUDGET.orthoMB 30) |
| Orthoimagery (shores) | same | `q937-un2p` Brooklyn (38 tiles), `dint-nfj5` Queens (21), `wexi-2njw` Bronx (3), 2018, same product: only the JP2 members within 2.6 km of the scope, read with HTTP Range from the zips (626 MB fetched instead of 15 GB) | CC BY 4.0 (same) | (in the 25.21 MB) |
| Wall textures | polyhaven.com API + dl.polyhaven.org | `exterior_wall_cladding_02` (brick), `large_sandstone_blocks` (stone), `rectangular_facade_tiles_02` (panel): 1k diffuse JPG → 512 px webp | CC0 (polyhaven.com/license) | `apps/web/public/textures/` 69 KB |
| Environment map | same | `canary_wharf` HDRI, 1k .hdr, box-downsampled to 256 × 128 (flat RGBE) by the data step | CC0 | 128 KB |

Textures total **0.20 MB** (ASSET_BUDGET.texturesMB 12). Not used: maps.nyc.gov's XYZ photo tiles (they now serve a "Map Tile Service has moved" tile; the new home api-portal.nyc.gov needs a subscription key), NYS ITS orthos.its.ny.gov (its licence field is only an "as is" disclaimer: no use grant), ambientCG (CC0, but its downloads redirect to acg-download.struffelproductions.com, outside the allowlist), never Google/Mapbox/Bing. The Google Earth target is a look reference only (decision 75).

**FOR DHRUV / Lane I (licence, non-blocking for the branch, blocking for launch):** CC BY 4.0 needs an attribution where the imagery is shown. Suggested line for the site credits/footer (copy is content, not mine): "Aerial imagery © City of New York (OTI), 2018, CC BY 4.0." It is in `public/ortho/index.json` (`attribution`) and `public/ortho/README.md`. Decisions 66/75 say "public domain"; this is "free use with attribution", the closest the official NYC/NYS products offer.

## 2. What's in the branch
| Piece | Files | Draw calls (by day) |
|---|---|---|
| **Ortho data step** (by hand, not in `npm run data`: a 3 GB download): verify the dataset live → resumable download → JP2 decode at resolution level 2/3 (Pillow/OpenJPEG) → EPSG:2263 → Web Mercator z17 mosaic (Snyder LCC forward, bilinear) → NIR water grade (the 4th band: water absorbs near-infrared; NIR/mean(R,G) < 0.42–0.62 and brighter than the towers' shadows → × (0.70, 0.90, 1.04), dark blue-green; documented grade of real pixels) → edge feather + fade 1.5–2.5 km from the scope into the haze → z16…z14 → webp (q 62–76) + index.json bitsets. `--textures`: Poly Haven. | `scripts/data/ortho.mjs`, `scripts/data/ortho_tiles.py` | – |
| **Roofs** (in `npm run data`, build-city): ROOF chunk after META (`[r, g, b, facade]` per record, record order), sampled from the committed z17 tiles with sharp (installed with Next; see request 3.2); check-orientation 5b re-samples it byte for byte. Record order, fields and META unchanged (the file without the chunk is a byte-identical prefix). | `scripts/data/roofs.mjs`, `build-city.mjs`, `check-orientation.mjs`, `workers/parse.ts` (reads trailer chunks in order), `workers/city.worker.ts` (transfer), `loaders.ts` (`CityData.roof`, `ROOF_FACADE`) | – |
| **OrthoGround**: the tiles in ONE `THREE.DataArrayTexture` (256², sRGB, mipmapped per layer, 96 layers desktop / 56 phone, LRU) + ONE instanced quad mesh (rect from the tile's exact corners through the shared projection), `MeshStandardMaterial` + onBeforeCompile (sun, shadows, fog). LOD: orthographic → one target zoom from metres per CSS px; perspective → per tile by its distance (view.ts `metresPerCssPx`), coarse parents always under finer children (no holes while streaming). Lazy: index.json + tiles only after City mounts it (stage ≥ 1, the first time light mode shows), fetch + `createImageBitmap` off the main thread, ≤ 6 in flight, ≤ 3 uploads/frame. Night: not drawn. | `scene/day/OrthoGround.tsx`, `scene/day/view.ts` | 1 (+1 on frames where the roof projection re-renders) |
| **Textured roofs**: an unlit copy of the ground quads (layer 2) rendered top-down into a 2048² (phone 1024²) sRGB target over the view's ground box when the tiles or the view change; the day material projects it onto the roofs (true ortho: each roof's photo lies in its footprint), 70% over the ROOF colour. | `scene/day/roofProjection.ts`, OrthoGround, buildingsDay | 0 at rest |
| **Day buildings**: `createDayBuildingsMaterial(shared)` → `{ material: MeshStandardMaterial, depthMaterial: MeshDepthMaterial, load(gl), dispose() }`; onBeforeCompile = the night shader's GPU placement (aBox/aMeta, shared uVScale/uRise/uHideReplaced objects), roof = ROOF colour + projected ortho, walls by class: brick/stone/panel = Poly Haven texture grain × class tint + a box-filtered grid of punched windows (dark glass, low roughness), glass = curtain wall (blue-grey glass, metalness 0.55, spandrels, mullions) reflecting the HDRI (PMREM; specular only, the hemisphere is the diffuse fill). `dayRoofsInTileOrder(city, tiles)`; `useDayBuildings({ city, tiles, whole, parts, uniforms })` does the attach/compile/swap. | `scene/day/buildingsDay.ts` | 0 extra (same meshes) |
| **Sun / shadows / sky**: `DirectionalLight` (azimuth 125°, elevation 32°, JUDGE round 0) with PCF soft shadows (radius 2.5, 2048² / phone 1536²), shadow camera on LAYER 1 only = the buildings' one-mesh caster (whole city geometry, depth material at 2 × the real height: a 4× shadow would bury Midtown), fitted every frame to the view's ground footprint (8 rays; perspective rays clamped at 7 km) widened toward the sun by the longest shadow, centre snapped to texels, size stepped; `HemisphereLight` fill calibrated so sunlit ground = the photo's brightness (config.ts); the shadow map is redrawn only when the fit or a caster changes (`state.ts` dayShadow; `gl.shadowMap.autoUpdate = false`, nothing else casts); sky: perspective → equirect dome by elevation (zenith → bluish white → the fog's haze at the horizon), orthographic → screen gradient. Night: lights hidden (no shadow pass), background = the night colour. | `scene/day/DayLights.tsx`, `scene/day/config.ts` | 1 (shadow) + 1 (background) |
| **City.tsx**: imports; `{!day && <color …>}` and the three old lights by night only (nothing else was lit); `<DayLights …>`; `<OrthoGround />` in the street group (latched on the first day); by day the planes are the haze colour with no grid and no slab edge. | `City.tsx` | – |
| **Buildings.tsx**: 2 lines marked `// R2-LOCAL (Lane I reconciles with R1's hook)`: the import and `useDayBuildings(...)` after the component's own useFrame. | `scene/Buildings.tsx` | – |

## 3. Requests
### 3.1 R1's theme hook in Buildings.tsx (Lane I reconciles)
Replace my 2 R2-LOCAL lines with R1's hook calling the same API: by day, every drawn building mesh gets `day.material`, `receiveShadow = true`, the `aRoof` attribute (`dayRoofsInTileOrder`, subarray per tile), and the layer-1 caster (`castShadow`, `customDepthMaterial = day.depthMaterial`, `layers.set(1)`, the whole geometry); by night, R1's material. `useDayBuildings` already does all of that and restores the night material; the simplest reconcile is to keep calling it after R1's useFrame.

### 3.2 sharp as a root devDependency (package.json, Lane I)
`roofs.mjs` (build-city, check-orientation) decodes the committed webp tiles with `sharp`, which is present only as Next's optional dependency (0.35.5). Reason: deterministic webp decode in a data script; no runtime change. Add `"sharp": "0.35.5"` to the root devDependencies.

### 3.3 Fog for the perspective camera (fog.ts owner)
The day haze is THEME.light.haze through SceneFog. With decision 77's perspective camera, near/far should be distances (e.g. near ≈ 0.6 × the focus distance, far ≈ 6 × it), so the far ground fades into the haze where my sky dome meets the horizon (same colour). The dome's horizon colour is `THEME.light.haze`.

### 3.4 Landmarks by day (R1, JUDGE round 0 D2)
The landmark models keep C3's model shader; by day they should read as materials (ESB limestone ≈ #B8AE9C). The day facade classes/tints in buildingsDay.ts can be reused.

### 3.5 Vertical scale by day (FOR DHRUV)
The Google Earth target reads at real height; at `VERTICAL.scaleDefault` 4 the walls fill close-ups and hide the ground and the textured roofs. Round-1 captures include `?vs=1.5` for comparison. A per-theme or global change is a contracts decision.

## 4. Buildings (decision 67: optional drop)
Not used. 29,650 records stay (Midtown 40.748–40.768° N and FiDi south of 40.715° N already keep every footprint; elsewhere the existing ≥ 12 m rule had dropped 2,774). With a TRUE ortho under them, a dropped box leaves its roof flat in the photo next to standing neighbours, and the whole city is one draw call (+ one shadow call) at 60 fps, so the cut buys neither realism nor perf. Facade classes: brick 22,529 · stone 2,368 · panel 2,398 · glass 2,355.

## 5. Perf, captures, tests
All numbers: production build (`next build` + `next start` on :3101 under the shared lock), Playwright Chromium new-headless with ANGLE/Metal on the M2, `?theme=light`, 7 s after `__travel.ready()`; `docs/screens/r2/round-1/perf-{desktop,phone}.json`. "Phone" = a 390×844 DPR 3 viewport on the same GPU, not a real phone.

| View (light) | Draw calls desktop / phone | fps desktop / phone |
|---|---|---|
| Overview (also `?bloom=0`, `?vs=1.5`) | 23 / 23 | 60 / 60 |
| Times Sq `cam=-73.9855,40.7580,5` | 36 / 36 | 60 / 60 |
| Wall St `cam=-74.0091,40.7068,5` | 31 / 30 | 60 / 60 |
| Central Park `cam=-73.9654,40.7829,4` | 36 / 36 | 60 / 60 |
| Hudson piers `cam=-74.0110,40.7250,5` | 33 / 30 | 60 / 60 |
| Night overview (same build, toggle test) | 28 | – |

- Day costs at rest: ortho ground 1 + sky background 1; the shadow pass (1 call, the layer-1 caster) only on frames where the fit or a caster changed; the roof projection (1) only while the view/tiles change (≤ 7/s). Close-up counts are the buildings' visible tiles (C2's tiling, ≤ 16) + the rest of the scene; all < 50.
- Theme toggle (`r2-toggle`): dark → light → dark through the nav button: no console errors, the night look comes back (28 calls) and the day material/lights/ground leave nothing behind.
- **Lighthouse mobile `/`** (headless Chrome reports light, so it measures THIS look; runner docs/screens/p6/lh.mjs, Lighthouse 13.6.0, simulated 4× CPU + slow 4G): **95 / 94 / 94** (TBT 270 / 300 / 280 ms, FCP/LCP 0.9 s, CLS 0): `lh-home-{1,2,3}.json`. The first round (before the perf pass) was 73 / 80 / 84 by day vs 86–87 by night on the same build: the 1k HDRI's PMREM, the whole-array mipmap regeneration per tile upload and the per-frame shadow pass were long tasks in Lighthouse's software GL; fixed by the 256×128 HDRI, per-layer mip uploads and on-demand shadows. Nothing in the day look blocks first paint: the tiles, textures and HDRI load after the city is drawn (stage ≥ 1, then idle).
- Tests against my server: `tests/travel.spec.ts` + `tests/home.spec.ts` **20/20 passed** (twice: before and after the perf pass). `npm run check` passes; `node scripts/data/build-city.mjs` + `check-orientation.mjs` pass (5b ROOF included).
- Reduced motion: nothing in the day look animates (the shadows follow the rise, which is already instant under reduced motion). Off-screen: everything is in useFrame, so the paused canvas does no day work.

## 6. JUDGE round 1 (R2): the captures it asked for
`docs/screens/r2/round-1/` (desktop 1440×900 DPR 1, phone 390×844 DPR 3, colorScheme light, lossless PNG):
- R1 item 1 in light: `overview-desktop.png`, `overview-phone.png`, `overview-bloom0-desktop.png`, `overview-bloom0-phone.png` (bloom is night-only, so these match).
- R1 item 2: `timessq-desktop.png`, `timessq-phone.png`, `wallst-desktop.png`, `wallst-phone.png`.
- R1 item 4: `centralpark-desktop.png`, `centralpark-phone.png`, `piers-desktop.png`, `piers-phone.png`.
- R2 item 2 (Google-Earth-like perspective oblique): not possible on this branch: R4 owns the perspective camera (decision 77). The day code is camera-agnostic (view.ts `viewCamera`/`pxPerUnitAt`; per-tile LOD by distance; ray-clamped shadow fit; a horizon sky dome when the camera is perspective), so the shot can come from R4's branch once both merge.
- R2 item 3 (near top-down, ortho resolution): the map camera can't look straight down, so these are the committed tiles themselves at native resolution: `topdown-centralpark-z17-desktop.png`, `topdown-hudson-lincolnsq-z17-desktop.png` (z17, 0.90 m/px), `topdown-scope-z15-desktop.png` (z15, 3.6 m/px; Midtown, the East River, Roosevelt Island, LIC).
- R2 item 4: ortho 25.21 MB / ASSET_BUDGET.orthoMB 30; textures 0.20 MB / texturesMB 12 (R3's platform textures share the folder and the budget: 2.7 MB together before my HDRI shrink).
- Extra for Dhruv: `overview-vs1.5-desktop.png`, `timessq-vs1.5-desktop.png` (request 3.5), `midtown-wide-desktop.png`.
- No review flag hides labels/slabs on this branch, so there is no "clean" variant.
