## Camera fit should include verticalScale
- **File(s):** `packages/city/src/City.tsx` (`computeBounds`, and the `<CityBuildings>` call)
- **Change:** pass `verticalScale` through to `<CityBuildings verticalScale={verticalScale} />`. In `computeBounds`, use `maxY: layerGap + maxH * verticalScale * UNITS_PER_METRE`; it currently uses the raw stored height.
- **Why:** `CityBuildings` now draws `aHeight × verticalScale × UNITS_PER_METRE` in the shader. The instance matrices carry no height, and height changes are a uniform write with no mesh rebuild. Without this change, the fit and target ignore the exaggeration, so tall towers can run past the top edge at vs 4–6.
- **Blocking?** no. On lane/b-b1-b2, the option captures were made by temporarily changing the CityBuildings default.

## First frames render before the camera fit
- **File(s):** `packages/city/src/scene/CameraRig.tsx`
- **Change:** run the fit in `useLayoutEffect`, or keep the scene hidden until the first fit has run.
- **Why:** when the dev server is warm, `docs/screens/b2/app-desktop-t0.5s.png` shows the buildings rendered with the unfitted camera (zoom 1, zoomed far into Midtown) before the fit runs. That's a visible flash on load.
- **Blocking?** no.
