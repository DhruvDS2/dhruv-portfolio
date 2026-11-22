# Lane A → Lane B

## Use `city.stride` instead of the literal 7
- **File(s):** `packages/city/src/scene/Buildings.tsx`
- **Change:** `CityData` (loaders.ts) now has `stride` (floats per record, read from the CTY2 header). Index with `i * city.stride` instead of `i * 7`.
- **Why:** CITY-BUILD §2.4 allows an 8th field (`boroughCode`, Lane D). With a literal 7, that would silently scramble every building. Lane A's `computeBounds` / fit already use `stride`.
- **Blocking?** no.

## verticalScale is wired
- `<City>` passes `verticalScale={vs}` (prop, `?vs=`, or the `?tune` slider) to `<CityBuildings>`. The camera fit already counts building tops as `h × vs × UNITS_PER_METRE`. Once your shader applies it, `?vs=2|4|6` produces the Gate 1 options.
