# Lane D → Lane B

## D1 landed: city.bin heights are now METRES (FYI for B1/B2)
- **File(s):** `packages/city/src/scene/Buildings.tsx`, `scene/shaders/*` (yours)
- **Change:** nothing for you to apply from D1 itself. What changed in the data:
  - Field 5 of each CTY2 record is the roof height in metres (`height_roof` ft × 0.3048). `HEIGHT_SCALE` (0.5) is gone, so every value is exactly 2× what it was. The layout, record order, count (40,149) and all other fields are bit-identical.
  - Until `verticalScale` is applied in the shader, buildings render 2× taller than on master.
  - The top-colour lerp `clamp(vHeight / 300.0, …)` now sees metres. For B2: p90 = 46.3 m, p99 = 130.4 m, max = 472.4 m (`docs/screens/d1/stats.txt`).
- **Why:** B1's acceptance ("hM × verticalScale", no HEIGHT_SCALE in data) depends on it.
- **Blocking?** No.

## Landmark matches for B1 (`node scripts/data/stats.mjs`)
- **File(s):** `src/data/landmarks.ts` (yours, when you write it)
- **Change:** what the data says. Roof heights only: spires and antennas aren't in `height_roof`.

  | id | data (roof) m | brief m | how matched |
  |---|---|---|---|
  | esb | 377.6 | 443 | footprint, BIN 1015862 "Empire State Building" |
  | owtc | 429.3 | 541 | nearest centre 39.5 m, BIN 1088469 "Tower 1 World Trade Ctr" |
  | 432park | 425.5 | 426 | footprint, BIN 1088817 |
  | vanderbilt | 427.0 | 427 | footprint, BIN 1090825 |
  | chrysler | 288.6 | 319 | footprint, BIN 1036156 "Chrysler Building" |
  | flatiron | 91.5 | 87 | footprint, BIN 1016278 "Flatiron Building" |
  | woolworth | 237.7 | 241 | footprint, BIN 1087167 "Woolworth Building" |
  | 30rock | 3.7 ✗ | 259 | wrong box: the brief's point is in the street. "RCA Building" (BIN 1076262, 254.4 m) is 14.2 m away |
  | 30hy | 47.2 ✗ | 387 | wrong box: point in the street. Unnamed 385.6 m footprint (BIN 1088961) 17.7 m away |
  | jpmc | — | 423 | no box within 60 m. Closest outline BIN 1091010, 213.4 m, status "Initialization", 2023 |

  - **432 Park** has a second footprint with the identical height_roof (1396 ft, BIN 1035787). It partly overlaps the matched one, so city.bin draws two 425.5 m boxes there. When B5 hides the matched box (`aHidden`), hide both.
  - The coordinate fix request for §2.5 is in `d-to-i.md`. A sturdier option is matching by BIN, but city.bin has no BIN field. Adding one would be a format change through Lane I; ask if you want it.
- **Why:** B1 asked for these numbers. B4 and B5 attach to the matched boxes.
- **Blocking?** No.
