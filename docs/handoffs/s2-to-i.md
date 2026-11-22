# S2 → I (station dive page layer, 2026-11-21)

## 1. Add `setDivePose` to the frozen `CityApi` (ONE timeline drives the camera)
- **File(s):** `packages/city/src/types.ts`
- **Change:**
  ```ts
  export interface DivePose { dive: number; band: number } // 0..1 each, already eased by the timeline
  export interface CityApi {
    // …existing…
    /** Called every frame by the station timeline. Map pose → camera transform, then invalidate(). No tween of its own. */
    setDivePose(id: SectionId, pose: Readonly<DivePose>): void
  }
  ```
- **Why:** TRANSITIONS-RUN asks for one GSAP timeline that drives both the r3f camera and the DOM. With only `frameBand(): Promise`, the camera would run its own tween beside the DOM's, and the two could drift. Under this contract the timeline sets `{ dive, band }` in the same setter that writes the clip-path, and `frameBand` only records the band rect.
- **Blocking?** No. `@dhruv/ui` defines `StationCamera = Pick<CityApi, "getLabelRect" | "frameBand" | "setRenderRegion"> & { setDivePose }` and `DivePose` (packages/ui/src/transition/types.ts). Once this lands, `StationCamera` can become `Pick<CityApi, … | "setDivePose">`.

## 2. Clarify `getLabelRect(id)` while a page is open
- **File(s):** `packages/city/src/types.ts` (doc comment only)
- **Change:** "While dived or folded, returns the slab's rect in the **map** pose (the UNDIVE target)." Alternatively add `getLabelRect(id, opts?: { pose?: "map" | "current" })`.
- **Why:** UNDIVE shrinks back onto the slab where it will be once the camera is back at the map. After a deep link there is no cached rect from a dive, and the current-pose rect is wrong (the camera is dollied in).
- **Blocking?** No. S4 caches the rect at DIVE time; the builder falls back to `getLabelRect`, then to a 20px centred rect. The stub has `mapRect(id)` to show the behaviour.

## 3. Optional `TRANSITION` fields (only if Dhruv wants to tune them on their own)
- **File(s):** `packages/city/src/constants.ts`
- **Change:** `tintFrom: 0.95, tintTo: 0.25, clipRadiusPx: 4, rowDuration: 0.4, rowsAt: 0.5`
- **Why:** The spec gives these numbers in prose, but `TRANSITION` doesn't carry them. Today they live in `STATION_STYLE` (packages/ui/src/transition/style.ts). The row timing there is derived from `TRANSITION.fold`: rows start halfway through FOLD and each takes the other half (0.4 s).
- **Blocking?** No.

## 4. `@dhruv/ui` package.json: declare what the transition module imports
- **File(s):** `packages/ui/package.json` (Lane F's file, frozen as a package.json)
- **Change:** add `"./transition": "./src/transition/index.ts"` to `exports`, `"sideEffects": ["*.css"]`, and `"peerDependencies": { "gsap": ">=3.12", "@dhruv/city": "*" }` beside react.
- **Why:** `packages/ui/src/transition/*` imports `@dhruv/city/constants` (runtime) and gsap **types** (the builder takes the gsap instance as `options.gsap`). Both resolve today through the workspace's hoisted `node_modules`. Without `"sideEffects": false` on `@dhruv/ui`, a static gsap import in the package put ≈27 KB gz on every page using the barrel (`/`: 214.3 vs 187.0 KB gz), hence the injected instance. Adding `"sideEffects": ["*.css"]` and the subpath export would let S3/S4 import `@dhruv/ui/transition` without the legacy barrel, and would drop the remaining +4.2 KB from pages that don't transition.
- **Blocking?** No.
