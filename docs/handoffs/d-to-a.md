# Lane D → Lane A

## Bounds/fit: max height is now metres (and will be × verticalScale)
- **File(s):** `packages/city/src/City.tsx` (`computeBounds`), `scene/CameraRig.tsx` (fit + target)
- **Change:** `computeBounds` uses `maxY = layerGap + max(h)`. After D1, `h` is unscaled metres: max goes from 236.2 to 472.4, so `maxY` goes from 786 to 1022 at gap 550. That shifts the fit target (`maxY × 0.2`) up and slightly changes the fit zoom.
  - When A2 lands, the drawn top is `h × verticalScale`: 1,890 at vs = 4. If the fit includes it, one tower (472 m, at 57th St, outside the core box) will drive the framing.
  - Decide whether the core fit should use the drawn height, a percentile (p99 = 130.4 m), or ignore building height.
- **Why:** keeps A1's framing stable when heights and verticalScale change.
- **Blocking?** No. Data only. My d1 screenshots show the framing with metres at 1× (no verticalScale yet).
