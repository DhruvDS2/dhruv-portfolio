# Lane T1 (ride routes) → Lane I (integrator)

Branch `lane/t1-routes` (from `next` @cd6bb9b). Never merged by T1.

## What landed
- `scripts/data/travel.mjs` + helpers `scripts/data/travel/{gtfs,geo,svg}.mjs`. **Path note:** RIDE-RUN.md says `scripts/travel.mjs`; it lives next to the other data scripts instead (`scripts/data/`), and uses the same projection.mjs.
- `apps/web/public/data/travel.json` (`TravelData`): 6 stations, 30 ordered pairs, 72 legs, 796 points. **25,746 B raw, 2,761 B gzip.** Coordinates, stationM and lengthM are rounded to 0.1 m.
- `docs/screens/t1/paths.svg` (all 30 paths overlaid + a from × to matrix over boroughs.json) and `docs/screens/t1/summary.txt` (the table, service selection, mirror analysis, penalty sensitivity, check results).
- Run: `node scripts/data/travel.mjs` from the repo root (offline, about 0.7 s, byte-identical output on rerun). It exits non-zero if a check fails, before writing anything.
- It reads `RIDE` and `RIDE_STATIONS` straight from `packages/city/src/constants.ts` (Node ≥ 22.18 strips TS types natively; on older Node it falls back to evaluating the two object literals). Change a constant and rerun: no copy to keep in sync.

## Method (details in the script header)
- **Service:** `calendar.txt` has a single Mon–Fri service_id, `Weekday`. Trips on it whose first departure is 10:00–14:59 (2,050 trips). A pattern is (route_id, direction_id, parent-stop sequence), kept if it has ≥ 5 trips in the window. That keeps 60 patterns and drops 8 one-offs (12 trips: 7X ×2, short-turn 4/5/D/F/L). Ride edges join consecutive stops of the kept patterns.
- **Graph:** Dijkstra over (parent stop, route, boarded). A ride edge costs 1 stop; a transfer costs `RIDE.transferPenaltyStops` (2). That covers a route change inside one parent station, or a walk between two parent stations in transfers.txt (150 directed pairs). A trip boards at one of the origin's `RIDE_STATIONS` stops and arrives **by train** at one of the destination's. Equal costs break on fewer transfers, then fewer metres.
- **Geometry:** each leg follows its pattern's most-used `shape_id`. Stops are placed on the shape in order: the nearest point on the polyline, via a monotonic DP along the shape. MTA shapes can have vertices up to 5 km apart, but in this feed every used stop sits exactly on a shape vertex (offset 0.0 m). Each stop-to-stop piece is cut, simplified to `RIDE.simplifyM` (3 m) with the stops kept as vertices, and projected with projection.mjs. `stationM`/`lengthM` are haversine metres on the unsimplified, unprojected cut. Colours come from subway.json.
- **B→A is computed on its own,** not reversed: service is directional (separate N/S shapes). Result: all 15 pairs come out as exact mirrors (same stops, same routes), but each direction's `points` follow its own track.

## Results
- **Shortest:** about ↔ projects, N, 2,131.6 m. **Longest:** life ↔ say-hi, 6 > Q > 2 > 1, 10,769.1 m. Use these as the min and max for RIDE's duration scaling.
- **Interests → Life:** 1 (79 St → 72 St) > 2 (72 St → Times Sq) > Q (Times Sq → 57 St-7 Av → Lexington Av/63 St, across town under 63 St) > walk to 59 St > 6 (→ 68 St → 77 St). 3 transfers, 6 stops, 7,594.7 m. Life → Interests is the mirror. All transfers are in transfers.txt or inside one station.
- Checks pass: 30 pairs non-empty; every leg end ≤ 30 m from its stop (actually 0.0 m); stationM starts at 0, increases, and ends at lengthM; path lengthM = sum of legs; every transfer is real; interests ↔ life has a leg moving ≥ 1 km across town.

## Changes for Lane I

### 1. Add travel.mjs to `npm run data` (blocking for "add to npm run data"; not blocking for T2–T4)
- **File:** root `package.json`
- **Change:** replace the `"data"` line with:
  ```json
  "data": "node scripts/data/fetch.mjs && node scripts/data/build-city.mjs && node scripts/data/build-subway.mjs && node scripts/data/travel.mjs && node scripts/data/build-boroughs.mjs && node scripts/data/check-orientation.mjs && node scripts/data/stats.mjs",
  ```
  (This is the cd6bb9b line with `node scripts/data/travel.mjs` inserted after build-subway.mjs. If the SI lane has changed the line since then, insert at the same spot.)
- **Why:** RIDE-RUN T1 says so. travel.mjs reads subway.json for colours, so it must run after build-subway. It also reads boroughs.json, but only for the QA SVG, so running before build-boroughs is harmless.

### 2. PROGRESS.md line (paste under today's heading)
```
- **T1 ride routes:** `scripts/data/travel.mjs` → `public/data/travel.json` (30 section pairs, 72 legs, 25.7 KB / 2.8 KB gzip). GTFS weekday 10:00–15:00 patterns (≥ 5 trips), Dijkstra over (stop, route) with a 2-stop transfer penalty, legs cut from the real shapes.txt track and simplified to 3 m, stationM/lengthM in haversine metres. Interests → Life = 1 > 2 > Q > 6 across town under 63 St (3 real transfers). Shortest about ↔ projects 2.13 km (N), longest life ↔ say-hi 10.77 km. QA: `docs/screens/t1/paths.svg`, `summary.txt`.
```
TASKS.md has no ride entry to tick. Add one if you want the T1–T4 lanes tracked there.

### 3. Optional: `RIDE.transferPenaltyStops` 2 → 3 (not blocking; Dhruv's call)
- **File:** `packages/city/src/constants.ts`
- **Change:** `transferPenaltyStops: 3`, then rerun `node scripts/data/travel.mjs`.
- **Why:** at 2, the one-stop express hop wins. about ↔ interests rides the 2 to 72 St and changes to the 1, instead of taking the 1 straight through. At 3, six pairs get simpler: about ↔ interests becomes the 1 alone; interests ↔ life becomes 1 > Q > 6 (2 transfers instead of 3, still across town); interests ↔ projects becomes 1 > N. At 4, ten pairs change (also life ↔ projects on the 6 alone, projects ↔ say-hi as L > 1). See summary.txt "Transfer-penalty sensitivity". travel.json currently uses the frozen 2.

## Contract notes (no type change needed now; none blocking)
1. **Walk transfers leave a gap between legs.** When a transfer walks between parent stations, leg k ends at one platform and leg k+1 starts at the next: Times Sq 127 ↔ R16 ≈ 93 m, Lexington Av/63 St ↔ 59 St 282 m, Fulton St 4/5 ↔ 2/3 270 m, 14 St ↔ 6 Av 293 m. In-station changes have a 0 m gap. **T2:** bridge the gap during the 150 ms transfer pause (straight tween or cut). Don't assume `legs[k].points.at(-1) === legs[k+1].points[0]`.
2. **One `RideStation.stopId` per section, but complexes board at different stops per trip.** about uses 127 on 6 of its 10 trips and R16 on 4; projects uses 635 ×4, R20 ×4 and L03 ×2. RideStation records the most-used stop (ties go to RIDE_STATIONS order). **T2:** descend at `legs[0].points[0]` (the real boarding platform), not at RideStation x/z (up to ≈ 130 m apart in a complex: Union Sq 635 ↔ R20). If the entrance pulse or HUD ever needs exact stop IDs, an additive `TravelLeg.stopIds: string[]` (parallel to stationNames) would close it. T1 can emit it in minutes.
3. **stationM is haversine metres; `points` are planar scene metres.** The planar polyline length is ≤ 0.11% longer than lengthM (K = 111320 vs the haversine radius). Map a stop to the polyline by fraction: `stationM[i] / lengthM` × the planar length of points. Error otherwise ≤ 3 m. Every stop is a vertex of `points`.
4. **"Projects, then along the project line"** is not in travel.json: paths end at 14 St-Union Sq. The project line runs on L2 along Broadway (Lane C), which isn't a GTFS route, so `getTravelPath(from, "project:<slug>")` must append that segment itself (types.ts already says so).
5. **Experience → Say hi rides north to go south:** the 2 from Wall St up to Chambers St, then the 1 down to South Ferry (2,893 m for a ≈ 650 m gap). That's the real network: only the 1 serves South Ferry (142), and Wall St 2/3 has no transfer to it short of Chambers. RIDE_STATIONS is frozen, so I left it. Flag it for Dhruv if the U-turn reads oddly in the ride.
6. One leg = one `routeId`. Where two routes share the stop sequence (e.g. 2/3 express Times Sq → 72 St), the leg names one of them (here 2), deterministically. If the HUD wants "2 3" bullets, an additive `TravelLeg.altRouteIds?: string[]` would carry it. Not needed for v1.

## Verification
- `node scripts/data/travel.mjs`: all checks pass (the output is summary.txt).
- `npm run check` in `.worktrees/dp-t1` (own `npm ci`): typecheck + `next build` pass (exit 0). travel.json isn't imported by any TS yet; T2/T4 fetch it at runtime.
- The QA drawing was checked as a raster through macOS Quick Look (`qlmanage -t`). Headless Chromium screenshots hang in the lane sandbox, so no dev server was used.
