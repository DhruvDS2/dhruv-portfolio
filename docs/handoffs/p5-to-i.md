# v1 part 5 → I (integrator)

Part 2's hook is already wired on `v1/p5-labels` (rebased onto `v1/city` 0ae6e65):
`Buildings.tsx` fills `aOuter` from `city.borough` (code ≠ 1 → 255) and
`shaders/buildings.ts` dims outer faces by 10% (`OUTER_DIM`, tops and sides; window lights keep
their brightness at half density). Requests for files part 5 doesn't own:

## troika-three-text as a declared peer
- **File(s):** `packages/city/package.json`
- **Change:** add `"troika-three-text": ">=0.50"` to `peerDependencies`.
- **Why:** `scene/LandmarkLabels.tsx` imports `BatchedText` from it directly (one draw call for
  every label). It is already installed as drei's dependency (0.52.5, hoisted, same module drei's
  `<Text>` uses), so nothing new ships; today it's an undeclared import. Types are in
  `scene/labels/troika.d.ts`.
- **Blocking?** no.

## Map label names and tiers in LandmarkDef (optional)
- **File(s):** `packages/city/src/types.ts`, `src/data/landmarks.ts` (part 3)
- **Change:** optional `label?: string` (short map name) and `labelTier?: 1 | 2` on LandmarkDef.
- **Why:** they live in `scene/labels/config.ts` (`LANDMARK_LABELS`) for now. Note 270 Park is
  tier 1 in LANDMARKS but tier 2 in Dhruv's label brief; the label config wins.
- **Blocking?** no.

## Planes now cover the scenery (decision for Lane A)
- **File(s):** `packages/city/src/City.tsx` (`computeBounds` → `planeRect`, `islandPoints`)
- **Change:** none made. The planes and the zoom-out floor are sized from every building, so they
  now reach Riverdale, Coney Island and eastern Queens. In the default view the plane's south-west
  edge left the frame, and the L2 veil now also dims the Brooklyn/Queens subway (it used to sit
  bright beyond the plane edge). `fitZoom` is unchanged (the fit uses the core only). If Dhruv
  wants the old extents, size the planes from borough 1 plus the skyline boxes.
- **Blocking?** no.

## Projects slab among the Downtown Brooklyn towers
- `SectionSlabs` (left alone, per the zones decision): the Projects slab at 40.6925, −73.9875 now
  stands among towers ≥ 20 m and is mostly hidden in the FiDi 2.5× close-up. The zones run should
  account for the skyline there.
