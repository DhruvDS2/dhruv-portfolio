## Publish the fit zoom on the camera (for the subway's √zoom width)
- **File(s):** `packages/city/src/scene/CameraRig.tsx`
- **Change:** right after `fitZoom.current = Math.min(...)` in the framing effect, add
  `camera.userData.fitZoom = fitZoom.current`
- **Why:** `SubwayLines` sizes ribbons as 3.5px × √(zoom / default zoom). It already
  reads `camera.userData.fitZoom` when present. Until then it falls back to grabbing
  `camera.zoom` on its first frame and on every `city:viewstate` event with
  `atDefault: true`. That works, but it depends on event timing.
- **Blocking?** no. The fallback is in place and was verified in `docs/screens/c-phase1/`.

## Intro hook: entrances "drop"
- **File(s):** `packages/city/src/City.tsx` (when the Phase 2 intro timeline exists)
- **Change:** pass `<Entrances stations layerGap progress={p} />` with `p` going 0 → 1
  over `INTRO.entrancesMs`. The lines draw downward from L2, and the caps appear once
  `p > 0`. Under reduced motion, omit the prop (it defaults to 1).
- **Why:** this is CITY-BUILD C4's intro "drop". The hook is ready, and there's no
  change to the current signature.
- **Blocking?** no (Phase 2).

## FYI (no change requested): L2 towers hide most of the Manhattan subway
- At gap 550 with the 40k buildings, the L1 ribbons under Midtown and Downtown show
  only through street gaps at the default view and at 6×. Brooklyn and Queens read
  fully. Compare `variant-subwayZoom=6-desktop-t5s.png` (real) with
  `variant-subwayZoom=6_subwayXray=1-desktop-t5s.png` (dev x-ray) in
  `docs/screens/c-phase1/`. preview.html has sparse blocks, so its lines read through.
  This could be a Gate 1 question: gap, building alpha or verticalScale.
