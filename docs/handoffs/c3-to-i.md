# Lane C3 (city final run: landmarks lit up) → Lane I

Branch `lane/c3-landmarks` (from `next` b5bee97, merged up to `next` 6bca317: C1's crop, Lane I's postprocessing deps, C5's theme, C4's layer-split travel and its `setCityRender` hook, C2's fog/windows/tiles). Decision 6 of docs/CITY-FINAL-RUN.md ("LANDMARKS LIT UP, like the real skyline at night"), with decisions 47 / 53 / 57 (the one glow exception, bloom from postprocessing, the pre-installed package). Visual target: Mapbox Standard night's landmark close-ups (decision 56).

**PROGRESS line:** `Nov 22 · C3 landmarks lit up: ESB red/white/blue crown tiers + white spire, One WTC spire + 8 m beacon (subtle blink, off under reduced motion) + 1 px chamfer edges, 270 Park white crown band, Chrysler gold-white chevrons, all inside the existing landmark draw (0 extra draw calls, no per-frame JS); soft bloom on those 4 crowns only (postprocessing BloomEffect on an offscreen crown source with tall-building occluders, one additive draw over the frame) at +7 draw calls with a glowing crown in view (21 → 28, trip ≤ 47; 0 otherwise) and +0–0.3 ms desktop / +0.4–1.4 ms at 390×844 @2x uncapped (60 fps at vsync); ?landmarkGlow=0 = crowns lit, no bloom (+0); by day the crowns fade to 6% and the bloom is skipped.`

## 1. What each landmark shows (all in `packages/city/src/scene/landmarks/`)
Lights are declared per model in `models.ts` (`ModelSpec.lights`, types in `lights.ts`) and tied to the model's own sourced geometry: the builder tags the pieces a light covers with `m.lit(slot, …)`. The slot rides in the existing per-vertex `aStyle.y` (`part + 8 × slot`), so `loaders.ts` / `LandmarkSceneData` / the worker path are unchanged. The shader (`modelShader.ts` `crownLight()`) draws them inside the existing merged landmark draw: **0 extra draw calls, no per-frame JS**, independent of the window lights (the window fade by distance and zoom never dims a crown).

| Landmark | What's lit (decision 6's defaults) | Keyed to (models.ts, Wikipedia-sourced) |
|---|---|---|
| Empire State | red tier, white tier, blue tier, white spire; floodlit look: bottom-bright, faint piers every 4 m | red = floors 73–81, white = 82–86 (incl. the 86th-floor deck), blue = the mast's four rectangular tiers, white = the cylindrical shaft + pinnacle + antenna to 1,454 ft |
| One WTC | white spire ramping up to an 8 m full-white beacon at the 1,776 ft tip (slow subtle blink, 2.4 s, −35% at most; frozen under reduced motion); the spire's base ring; a ~1 CSS px light line on the 8 chamfered edges of the taper | spire + ring from the model's spire; the edges are the antiprism's slanted edges, 185 ft → 1,368 ft |
| 270 Park | a sharp-edged white band on the upper 55% of the top mass, brightest at the top, the fins (3 m) reading as darker lines | the fourth mass, 0.89 → 1.0 of 1,388 ft |
| Chrysler | gold-white chevrons, one per face on each of the 7 crown rings (vertical walls only; the sloped shoulders stay steel); too small to resolve → its mean coverage (no shimmer at the overview) | the 7 rings (W count) from floor 65 to the 925 ft roof |

- **Lit masts are at least 2 CSS px wide on screen** (`SPIRE_MIN_PX`, vertex shader): the 0.5–0.8 m antenna and spire tips were sub-pixel and vanished at the overview. Only the thin top of a lit mast is widened; nothing else changes shape.
- Colours (`CROWN_COLORS`): red #E23B2E, white #F4F1E8, blue #2D62E0, LED white #EEF3F8, gold-white #F7DFA6. They are rendering choices for decision 6's named colours, nothing else.
- **Light mode:** the crown lights fade to 6% (`DAY_LIGHT`) with `themeUniforms.uDay` (the shared uniform object, no re-render). **The landmark bodies follow the theme too**, with the same tokens as C2's boxes (roofs THEME.roof → topTall by height, sides sideA/sideB, dark/light mixed by uDay). The day windows come from C2's `windowDensity()`/`windowLight()`, which the models already call.
- **Fog (C2's scene fog):** the models opt in (`fog: true`, `fogUniforms()`, three's chunks), so their bodies fade like the boxes around them. **The crown lights are mixed in after the fog**: lights carry through haze, and the skyline reads at the top of the view, like the unfogged bloom.

## 2. The glow (decision 47 → 53): how it works, and why not `<SelectiveBloom>`
**Not the composer:** postprocessing's `SelectiveBloomEffect` masks its selection with the depth texture of the composer's own main render, so the `EffectComposer` must render the whole city into a linear render target. Two things break:
- Every city `ShaderMaterial` (buildings, landmarks, lines, planes, windows…) writes display-referred sRGB values straight to the canvas, while the troika labels and the entrances are colour-managed by three. Through a composer, one group comes out wrong: washed out or too dark.
- It would replace LayerRenderer's render takeover and add a full-frame copy.

**What ships (`CrownGlow.tsx`, a lazy chunk):** the bloom is postprocessing's `BloomEffect` (the mipmap-blur bloom that SelectiveBloomEffect extends; luminance pass off), fed by a selection drawn by C3. All of it goes through **C4's frame hook** `setCityRender(scene, fn)` (travel/TripLayer.tsx). CityRenderer calls the hook once per frame instead of `gl.render(scene, camera)`, inside the page band's scissor while a page is open. The hook does three things:
1. **Offscreen, at half resolution, into a target with its own depth**, draw layer `GLOW_LAYER` (13). It's ONE mesh, so ONE draw:
   - the landmark geometry again with the glow-source shader: crown light × its glow share, `LANDMARK_GLOW` models only, everything else black so the models occlude;
   - black boxes for every city.bin roof ≥ 200 m (`occluders.ts`; the same boxes and rise as CityBuildings, written in the landmark vertex layout). The camera always looks down, so only buildings taller than the lowest glowing light (Chrysler's crown base, ~235 m) can hide a crown.

   Lit masts are drawn 2× wider there so the spires don't drop out at half resolution. Then `bloom.update()` with 3 mip levels. A render target uses its own scissor, so the band's doesn't apply here.
2. **The city's frame:** `gl.render(scene, camera)`, exactly what CityRenderer would have drawn.
3. **ONE additive full-screen draw** of the bloom: × intensity, kept to 30% over the lit crown itself so its colours stay readable, × 1.8 at the overview easing to × 1 by zoom 3. It's inside the band's scissor when a page is open.

So the canvas is never copied or re-opened mid-frame. **v1 (dropped)** copied the MSAA canvas twice per frame for a depth mask and measured +1.6–3.6 ms uncapped, all render-pass load/stores.

Steps 1 and 3 are skipped (zero cost):
- while no glowing crown is in view (frustum test of 4 boxes);
- by day (uDay ≥ 0.995).

The glow meshes are children of the landmark mesh, so they ride the street layer's lift during a trip.

**Nothing else glows:** the source holds only the 4 crowns' lights. One WTC's edges have glow 0; One Vanderbilt, 432 Park and Flatiron are black.

**The flag:** `?landmarkGlow=0` (also `false`/`off`/`no`), read once on mount: the crowns stay lit, and neither the glow meshes nor CrownGlow (nor the postprocessing chunk) mount. Cost +0.

**Cost** (production build on `next` 6bca317, M2 / ANGLE Metal, headless Chromium):
- **Draw calls:** at rest 21 → **28** (+7: source 1, bloom mips 3 down + 2 up, composite 1) with a glowing crown in view. 21 with `?landmarkGlow=0`, by day, or with no glowing crown in view. Close-ups 38–42. **About → Experience trip: 28–47 desktop, 26–39 phone (< 50).**
- **Frame time:** uncapped frame rate (`--disable-gpu-vsync --disable-frame-rate-limit`, reduced motion, median over 4 s, 2 runs each), `docs/screens/c3/cost.json`. The dropped versions were measured the same way before C2's merge; v1 is in `cost-v1.json`.

  | | glow on (ms) | `?landmarkGlow=0` (ms) | **Δ shipped** | Δ v2 (full-res source, 12 calls) | Δ v1 (canvas copies) |
  |---|---|---|---|---|---|
  | desktop 1440×900, overview | 2.7 / 2.8 | 2.6 / 2.9 | **+0.1 / −0.1** | +0.1 / +1.0 | +1.6 / +3.3 |
  | desktop, ESB close-up | 2.8 / 3.9 | 2.6 / 3.6 | **+0.2 / +0.3** | +0.2 / +1.1 | +1.3 / +2.1 |
  | 390×844 @2x, overview | 5.3 / 4.9 | 4.9 / 3.5 | **+0.4 / +1.4** | +1.6 / +1.7 | +3.4 / +3.6 |
  | 390×844 @2x, ESB close-up | 5.5 / 4.8 | 4.7 / 3.7 | **+0.8 / +1.1** | +1.7 / +1.3 | +4.1 / +3.4 |
- **At vsync:** 60 fps in every capture, desktop and 390×844 (perf.json, mobile/probe-mobile.json). The trip runs at 60 fps desktop and 60–61 fps phone (trip/perf.json).
- On phones it's about at the original brief's 1 ms bar; on desktop it's well under.

## 3. What C4 / CityRenderer must keep
- **The hook contract:** `scene.userData.cityRender`, set with `setCityRender`, is called once per frame in place of `gl.render(scene, camera)`, after the camera, the trip lift and the rise have been updated (priority ≤ 0), with the band's scissor already set on the canvas. CrownGlow is the only user. If another lane needs the hook, chain it: don't overwrite it.
- **The landmark models stay inside the L2 group.** The glow children (layer 13) inherit its lift.
- **Camera layer 13 is reserved** for the glow source. CrownGlow sets the mask for its offscreen draw and restores it.
- `gl.info.autoReset` stays off with one reset per frame (CityRenderer does that), so `?perf` counts the glow's draws.
- Budget: +7 draw calls on frames with a glowing crown in view (source 1, bloom mips 3 down + 2 up, composite 1), 0 otherwise. With C2's ≤ 41 during a trip that's ≤ 48; measured max 47.

## 4. Captures (`docs/screens/c3/`)
All from the production build (`next start`) under the shared lock, dark unless noted:
- **`crowns-desktop.png`** (the sheet to look at): overview + each of the 4 landmarks, crops of 1440×900. Columns: night glow on | `?landmarkGlow=0` | `?theme=light`.
- **`crowns-mobile.png`**: the same at 390×844 @2x (files in `mobile/`, numbers in `mobile/probe-mobile.json`: 28–42 calls with glow, 21–35 without, 60 fps, 0 errors).
- **Close-up URLs:** `?cam=-73.9856,40.7483,5,340` (ESB), `?cam=-74.0133,40.7131,4,420` (One WTC), `?cam=-73.9760,40.7560,6,390` (270 Park), `?cam=-73.9753,40.7517,6,265` (Chrysler).
- **`grid.png` / `app-*.png` / `perf.json`:** the harness default view, desktop + mobile at t = 0.5 / 2 / 5 s, vs preview.html and groma-reference.png. 28 calls, 60 fps, first draw 403 / 392 ms, no page errors.
- **`variants.png` / `variant-*.png`:** each close-up with glow, `?landmarkGlow=0` and `?theme=light`, plus the overview without glow and in light mode. 0 errors.
- **`trip/strip-about-experience-{desktop,phone}.png`** (+ `trips.json`, `perf.json`): C4's strips tool, run pinned to dark. Its own copy has no colour-scheme pin and comes out light in headless Chromium. In the side view the four crowns glow and ride the lifted street layer.
- **Light mode** (C5's `?theme=light`): crowns at 6%, no bloom, the landmark bodies in the same day tones as C2's boxes, so they blend in.
- **Reduced motion:** not captured separately. By construction, the beacon blink reads `uWinTime`, which LandmarkModels holds at 0 under reduced motion, and the bloom has no animation.
- **vs the Mapbox Standard night target** (dp-mb `mb-times.png` / `mb-wall.png`): Mapbox lights whole landmark facades with vertical light stripes fading downward. Ours lights only the crowns and spires the brief names, with the floodlit tiers, fins and chevrons as the stripe detail and a soft bloom on top. The Chrysler crown and the white spires read closest to it.

## 5. Decisions taken without asking (GO WIDE; for decisions.md)
1. **Bloom without the EffectComposer** (section 2): postprocessing's BloomEffect + MipmapBlurPass on a C3-drawn selection, not `<EffectComposer><SelectiveBloom/>`, because of the colour pipeline and LayerRenderer. `@react-three/postprocessing` is unused (it can stay installed or be dropped).
2. **The glow's occlusion is approximate on purpose:** the landmark models plus every roof ≥ 200 m, not the full city depth. A building lower than a crown can't stand in front of it while the camera looks down. If C4's side camera ever looks up (pitch ≥ 0), revisit.
3. **The bloom draws over in-canvas UI** (zone panels, landmark labels) near a crown, like any screen-space bloom. At the default desktop overview the About zone panel covers the ESB crown (Lane E's placement), so the ESB's glow shows around the panel's top edge. Fix options for the labels' owners: draw labels after priority 2, or move the panel.
4. **The One WTC label marker sits on the beacon** (its anchor is the 1,776 ft tip), so at some zooms the teal marker covers the beacon. For the labels' owner.
5. **Lit masts get a 2 CSS px minimum screen width** (a render LOD, not a geometry claim).
6. **Light-mode captures use C5's `?theme=light`** (now on `next`). C3's own dev-only theme param was dropped at the merge.
7. **ESB tier mapping:** "red/white/blue tiers" = 73–81 red, 82–86 white, the mast's tiers blue, with the shaft and antenna as the "white spire". This follows the brief's documented default; no other scheme is modelled.

## 6. Files
- `scene/landmarks/lights.ts` (new: light types, colours, packing, GLOW tuning, flag reader, `GLOW_LAYER`, `GLOW_OCCLUDER_M`, `SPIRE_MIN_PX`)
- `scene/landmarks/CrownGlow.tsx` (new, lazy)
- `scene/landmarks/occluders.ts` (new)
- `models.ts` (lights + tagging; same geometry and triangle counts)
- `mesh.ts` (`lit()`, `PART_STRIDE`, antiprism slots, chamfer half-widths stored negative)
- `sites.ts` (packs the slot)
- `modelShader.ts` (`crownLight()`, theme mix, glow-source variant, min mast width)
- `LandmarkModels.tsx` (theme uniforms, glow meshes and boxes, flag)

No edits outside `scene/landmarks/**` and these docs. No City.tsx line was needed (everything mounts inside LandmarkModels, and the bloom goes through C4's hook), and constants.ts / types.ts / package.json are untouched.

## 7. Verify
`npm run check` passes (merged with `next` 6bca317). `?landmarkGlow=0` → 21 draw calls at rest (= `next`'s baseline); with glow, 28; in a trip ≤ 47.
