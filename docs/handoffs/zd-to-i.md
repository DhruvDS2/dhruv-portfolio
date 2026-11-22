# zones Lane D (zone data) → I

## Add zones.mjs to `npm run data`
- **File(s):** root `package.json`
- **Change:** replace the `"data"` line with exactly:
  ```json
  "data": "node scripts/data/fetch.mjs && node scripts/data/build-city.mjs && node scripts/data/build-subway.mjs && node scripts/data/build-boroughs.mjs && node scripts/data/zones.mjs --fetch && node scripts/data/check-orientation.mjs && node scripts/data/stats.mjs",
  ```
  `zones.mjs` must run before `check-orientation.mjs`: the check now reads `zones.json` and
  `data-raw/central-park.geojson`, which `zones.mjs --fetch` downloads. `--fetch` re-checks the
  dataset fields live (inkn-q76z, enfh-gkve) and re-downloads, like `fetch.mjs` does for the rest.
- **Why:** Dhruv's lane spec says "add it to `npm run data`". package.json is frozen.
- **Blocking?** No. Without it, `node scripts/data/zones.mjs && node scripts/data/check-orientation.mjs`
  does the same by hand. The committed `apps/web/public/data/zones.json` is current.

## FYI for Lane E (zone rendering), no change requested
- `zones.json` = `ZoneRings[]`, one entry per `ZONES` id, ordered by band (north → south), west → east
  inside a band. Each ring is an **outer ring** (no holes) and is written **open** (the last point
  doesn't repeat the first). Today every zone is exactly one ring, but read `rings[]` as separate
  polygons (a future rebuild can split a zone at a pier).
- The zones follow the true coastline (gthc-hcne, Douglas–Peucker 4 m). `boroughs.json` draws the
  coast simplified at 50 m, so a tint can run up to ~50 m past or short of the dashed outline in
  places. If that shows at `?gap=0`, clip the tint to the borough ring on the GPU side, or ask
  Lane D for a 50 m coast build (one constant, `COAST_TOL`).
- Buildings an edge cuts through (land area ≥ 150 m², no side ≥ 90 %): 5, all small or low. See
  `docs/screens/zd/split-buildings.txt`: four 7–10 m buildings under the Manhattan Bridge
  approach (projects / buffer) and the 59th St pier building west of 12th Ave (84 % About).
  Assign buildings to zones by footprint centre.
- Columbus Circle's island is part of the Central Park property (NYC Parks M010), so it's in no
  zone. The Time Warner Center (BIN 1026318) is whole in About.
