#!/usr/bin/env node
/**
 * streets.mjs — street lights + car-light runs (city final run, decision 5; lane C2) + the night street glow
 * with a road class (REALISM RUN, lane R1) → apps/web/public/data/streets.bin (STR2, below).
 *
 *   node scripts/data/streets.mjs           # build from data-raw/ (fetches the raw file if it's missing)
 *   node scripts/data/streets.mjs --fetch   # re-download data-raw/streets.geojson first (fetch.mjs --only streets)
 *   node scripts/data/streets.mjs --check   # fail if the committed streets.bin differs from a fresh build
 *
 * Needs apps/web/public/data/bounds.json (build-boroughs.mjs writes it), so it runs after build-boroughs.
 *
 * ── Dataset (verified LIVE 2026-11-22; --fetch re-checks the fields and stops if one changed) ────────
 *   NYC Street Centerline (CSCL)  ID: inkn-q76z  name "Centerline", attribution Office of Technology and
 *     Innovation (OTI), rows updated 2026-11-21 (/api/views/inkn-q76z.json). The field meanings below are
 *     from the dataset's own data dictionary (its attachment Centerline.pdf on data.cityofnewyork.us):
 *       the_geom · multiline            road-bed centreline, lon/lat (WGS84); vertex order = digitized direction
 *       physicalid · number             stable segment id (sort key: a stable download)
 *       stname_label · text             e.g. "5 AVE", "W 43 ST"
 *       post_type · text                street type, e.g. "AVE", "ST", "DR"
 *       boroughcode · text              "1" = Manhattan
 *       status · text                   construction status: 2 = Constructed (Manhattan: 14,113 of 14,116)
 *       rw_type · number                roadway type: 1 Street, 2 Highway, 3 Bridge, 4 Tunnel, 5 Boardwalk,
 *                                       6 Path/Trail, 7 StepStreet, 8 Driveway, 9 Ramp, 10 Alley, 11 Unknown,
 *                                       12 Non-Physical Street Segment, 13 U Turn, 14 Ferry Route
 *       trafdir · text                  "Traffic Direction ... relative to the street segment's address
 *                                       range": FT = With, TF = Against, TW = Two-Way, NV = Non-Vehicular.
 *                                       Checked on the live rows (2026-11-22): every Midtown avenue is
 *                                       digitized northward, and 5 AVE / 7 AVE are TF (southbound),
 *                                       MADISON AVE / 8 AVE FT (northbound); W 43 ST (digitized westward) is FT
 *                                       (westbound), W 44 ST TF (eastbound), W 42 ST TW: so FT = traffic flows
 *                                       along the vertex order, TF = against it. Manhattan: FT 4,743,
 *                                       TF 4,122, NV 2,679, TW 2,572.
 *       number_travel_lanes · number    travel lanes (cars spread across them)
 *       streetwidth · number            "The width, in feet, of the paved area of the street" (ST_WIDTH)
 *     Download: boroughcode = '1' AND status = '2' AND rw_type IN (1, 2) (streets + highways), ordered by
 *     physicalid → data-raw/streets.geojson (one NYC Open Data request per 50,000 rows).
 *
 * ── What it builds ──────────────────────────────────────────────────────────────────────────────────
 *   1. Street lights: poles every POLE_SPACING_M along both kerbs of every street and highway segment
 *      (rw_type 1, 2), staggered (left / right alternate every half spacing), set back from the centreline
 *      by half the paved width + KERB_SETBACK_M. Real NYC poles stand ~30–45 m apart along a kerb. No pole
 *      within the half width (+ setback) of a junction's widest street (it would stand in the crossing
 *      roadway); poles closer than MIN_POLE_GAP_M to one already placed are dropped (complex junctions,
 *      divided roads). Kept only strictly inside the scope clip (bounds.json).
 *   3. Street glow (R1): every street/highway piece, clipped to the scope and simplified (GLOW_SIMPLIFY_M)
 *      into straight pieces, each with a ROAD CLASS for how bright it glows at night (scene/StreetLights.tsx
 *      StreetGlow) and its paved width:
 *        3 highway   rw_type 2 (highway), or carto_display_level 30 (FDR Dr, West St, HH Pkwy, 12 Av, …)
 *        2 avenue    post_type AVE, an ARTERIALS label (Broadway, Bowery, …), or carto_display_level 10/20
 *                    (the city's emphasised streets: Houston, Canal, 14th, 34th, 42nd, 57th/59th, 86th, …)
 *        1 major     on the truck route network (truck_route_type non-null), or paved ≥ MAJOR_WIDTH_FT
 *        0 street    everything else (the cross streets: dimmer)
 *   2. Car runs: the avenues (post_type AVE, plus ARTERIALS) with a vehicular trafdir, turned into the
 *      direction cars drive (FT as digitized, TF reversed, TW both ways, each on its own right-hand half),
 *      chained end to end per street and direction, clipped to the scope, simplified (RUN_SIMPLIFY_M) into
 *      straight runs ≥ MIN_RUN_M. The client puts sparse car lights on the runs and animates them in the
 *      shader (scene/CarLights.tsx).
 *
 * ── Output: streets.bin (STR2), little-endian, column layout (like haze.bin) ─────────────────────────
 *   0  "STR2"            4 bytes
 *   4  u32 nLights
 *   8  u32 nRuns
 *   12 u32 nGlow
 *   16 i16 lightX[nLights], i16 lightZ[nLights]       scene metres (shared projection, 1 unit = 1 m), rounded
 *      i16 ax[nRuns], az[nRuns], bx[nRuns], bz[nRuns] a run from a to b = the driving direction, metres
 *      u8  lanes[nRuns]                               travel lanes the run's cars spread over (1–6)
 *      u8  flags[nRuns]                               bit 0: two-way (cars on the right-hand half only)
 *      i16 glow[nGlow × 4]                            per piece, interleaved: ax, az, bx, bz (metres)
 *      u8  glowMeta[nGlow × 2]                        per piece: road class (0–3), paved width (m, rounded)
 *   Lights sorted by z then x, runs by street label then position, glow pieces by class then position:
 *   rebuilds are byte-identical.
 */
import { readFile, writeFile, mkdir } from "fs/promises"
import { existsSync } from "fs"
import { gzipSync } from "zlib"
import path from "path"
import { pathToFileURL } from "url"
import { project } from "./projection.mjs"
import { verifyFields, getJson, pointInRing, CENTERLINE_ID } from "./zones.mjs"

const ROOT = new URL("../../", import.meta.url).pathname
export const STREETS_RAW = path.join(ROOT, "data-raw/streets.geojson")
const BOUNDS = path.join(ROOT, "apps/web/public/data/bounds.json")
export const STREETS_OUT = path.join(ROOT, "apps/web/public/data/streets.bin")

export const STREETS_FIELDS = {
  the_geom: "multiline", physicalid: "number", stname_label: "text", post_type: "text", boroughcode: "text",
  status: "text", rw_type: "number", trafdir: "text", number_travel_lanes: "number", streetwidth: "number",
  truck_route_type: "text", carto_display_level: "text", // R1: the road class
}
const FT_M = 0.3048

// Tuning (lane C2). Metres.
const POLE_SPACING_M = 36        // along one kerb; the two kerbs are staggered by half of it
const KERB_SETBACK_M = 1.5       // behind the kerb line
const DEFAULT_WIDTH_FT = 34      // paved width when streetwidth is missing (the Manhattan street median, logged)
const MIN_POLE_GAP_M = 9
const JUNCTION_PAD_M = 2
// Avenue-like arterials whose post_type isn't AVE (labels checked against the download, logged below).
const ARTERIALS = new Set(["BROADWAY", "AVE OF THE AMERICAS", "W BROADWAY", "BOWERY", "AVE A", "AVE B", "AVE C", "AVE D",
  "CENTRAL PARK W", "FRANKLIN D ROOSEVELT DR", "WEST ST", "HENRY HUDSON PKWY"])
const RUN_SIMPLIFY_M = 3
// Street glow (R1 tuning).
const GLOW_SIMPLIFY_M = 1.5
const MIN_GLOW_M = 3
const MAJOR_WIDTH_FT = 50 // paved width (the 100 ft crosstown streets are paved ~60–70 ft; ordinary ones 30–34)
const MIN_RUN_M = 40
const CHAIN_SNAP_M = 1.5

const r0 = (v) => Math.round(v)

export async function fetchStreets() {
  await verifyFields(CENTERLINE_ID, STREETS_FIELDS)
  const features = []
  for (let offset = 0; ; offset += 50000) {
    const q = new URLSearchParams({
      $select: Object.keys(STREETS_FIELDS).join(", "),
      $where: "boroughcode = '1' AND status = '2' AND rw_type IN (1, 2)",
      $order: "physicalid, :id",
      $limit: "50000",
      $offset: String(offset),
    })
    const page = await getJson(`https://data.cityofnewyork.us/resource/${CENTERLINE_ID}.geojson?${q}`)
    if (!Array.isArray(page.features)) throw new Error("no centerline features array")
    features.push(...page.features)
    if (page.features.length < 50000) break
  }
  if (!features.length) throw new Error("no centerline features")
  await mkdir(path.dirname(STREETS_RAW), { recursive: true })
  // `fields` stamps which columns were downloaded, so a build from an older raw file fails clearly.
  await writeFile(STREETS_RAW, JSON.stringify({ type: "FeatureCollection", fields: Object.keys(STREETS_FIELDS), features }))
  console.log(`  saved ${features.length} centerline segments → ${path.relative(ROOT, STREETS_RAW)}`)
}

// ── geometry helpers ─────────────────────────────────────────────────────────────────────────────
const lenOf = (pl) => { let s = 0; for (let i = 1; i < pl.length; i++) s += Math.hypot(pl[i][0] - pl[i - 1][0], pl[i][1] - pl[i - 1][1]); return s }
function simplify(pl, tol) { // Douglas–Peucker, keeps both ends
  if (pl.length < 3) return pl.slice()
  const keep = new Uint8Array(pl.length); keep[0] = keep[pl.length - 1] = 1
  const stack = [[0, pl.length - 1]]
  while (stack.length) {
    const [a, b] = stack.pop()
    const [ax, az] = pl[a], [bx, bz] = pl[b]
    const dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz) || 1e-9
    let best = -1, far = tol
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs((pl[i][0] - ax) * dz - (pl[i][1] - az) * dx) / l
      if (d > far) { far = d; best = i }
    }
    if (best >= 0) { keep[best] = 1; stack.push([a, best], [best, b]) }
  }
  return pl.filter((_, i) => keep[i])
}
// Splits a polyline into the pieces inside the clip (densified to ≤ 5 m, so the cut is within 5 m of the edge).
function clipPolyline(pl, inside) {
  const dense = []
  for (let i = 0; i < pl.length; i++) {
    if (i === 0) { dense.push(pl[0]); continue }
    const [ax, az] = pl[i - 1], [bx, bz] = pl[i]
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 5))
    for (let k = 1; k <= n; k++) dense.push([ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n])
  }
  const out = []
  let cur = []
  for (const p of dense) {
    if (inside(p[0], p[1])) cur.push(p)
    else { if (cur.length > 1) out.push(cur); cur = [] }
  }
  if (cur.length > 1) out.push(cur)
  return out
}

export async function buildStreets({ log = console.log } = {}) {
  if (!existsSync(STREETS_RAW)) throw new Error(`${path.relative(ROOT, STREETS_RAW)} missing: run node scripts/data/streets.mjs --fetch`)
  if (!existsSync(BOUNDS)) throw new Error(`${path.relative(ROOT, BOUNDS)} missing: run build-boroughs.mjs first`)
  const rawFile = JSON.parse(await readFile(STREETS_RAW, "utf8"))
  const missingFields = Object.keys(STREETS_FIELDS).filter(f => !(rawFile.fields ?? []).includes(f))
  if (missingFields.length) throw new Error(`${path.relative(ROOT, STREETS_RAW)} predates the road class (no ${missingFields.join(", ")}): run node scripts/data/streets.mjs --fetch`)
  const raw = rawFile.features
  const { clip, bbox } = JSON.parse(await readFile(BOUNDS, "utf8"))
  const inside = (x, z) => x > bbox.minX && x < bbox.maxX && z > bbox.minZ && z < bbox.maxZ && pointInRing(x, z, clip)

  // Segments, projected. Sorted by physicalid (then the raw order) for determinism.
  const segs = []
  const widths = []
  for (const f of raw) {
    const p = f.properties
    if (p.boroughcode !== "1" || p.status !== "2" || !f.geometry) continue
    const rw = Number(p.rw_type)
    if (rw !== 1 && rw !== 2) continue
    const lines = f.geometry.type === "MultiLineString" ? f.geometry.coordinates : [f.geometry.coordinates]
    const wFt = Number(p.streetwidth)
    if (wFt > 0) widths.push(wFt)
    for (const line of lines) {
      const pl = line.map(([lon, lat]) => project(lon, lat))
      if (pl.length < 2 || lenOf(pl) < 0.5) continue
      segs.push({ id: Number(p.physicalid), label: p.stname_label ?? "", post: p.post_type ?? "", rw, dir: p.trafdir ?? "NV",
        lanes: Number(p.number_travel_lanes) || 0, widthM: wFt > 0 ? wFt * FT_M : DEFAULT_WIDTH_FT * FT_M, pl,
        truck: p.truck_route_type ?? null, carto: p.carto_display_level ?? null, wideFt: wFt })
    }
  }
  segs.sort((a, b) => a.id - b.id || a.pl[0][0] - b.pl[0][0] || a.pl[0][1] - b.pl[0][1])
  widths.sort((a, b) => a - b)
  log(`  ${raw.length} raw segments → ${segs.length} street/highway pieces; paved width median ${widths[widths.length >> 1]} ft (missing → ${DEFAULT_WIDTH_FT} ft)`)

  // ── 1. street lights ──
  const nodeKey = ([x, z]) => `${Math.round(x / CHAIN_SNAP_M)},${Math.round(z / CHAIN_SNAP_M)}`
  const nodeHalfW = new Map() // widest half paved width meeting at each segment end
  for (const s of segs) for (const end of [s.pl[0], s.pl[s.pl.length - 1]]) {
    const k = nodeKey(end)
    nodeHalfW.set(k, Math.max(nodeHalfW.get(k) ?? 0, s.widthM / 2))
  }
  const grid = new Map() // 9 m buckets for the min-gap test
  const cell = (x, z) => `${Math.floor(x / MIN_POLE_GAP_M)},${Math.floor(z / MIN_POLE_GAP_M)}`
  const near = (x, z) => {
    const cx = Math.floor(x / MIN_POLE_GAP_M), cz = Math.floor(z / MIN_POLE_GAP_M)
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const [px, pz] of grid.get(`${cx + i},${cz + j}`) ?? [])
      if (Math.hypot(px - x, pz - z) < MIN_POLE_GAP_M) return true
    return false
  }
  const lights = []
  let skippedJunction = 0, skippedGap = 0, skippedOut = 0
  for (const s of segs) {
    const L = lenOf(s.pl)
    const off = s.widthM / 2 + KERB_SETBACK_M
    const keepA = (nodeHalfW.get(nodeKey(s.pl[0])) ?? 0) + JUNCTION_PAD_M
    const keepB = (nodeHalfW.get(nodeKey(s.pl[s.pl.length - 1])) ?? 0) + JUNCTION_PAD_M
    const step = POLE_SPACING_M / 2
    // Poles at step/2, 3·step/2, …: none at a node; alternate sides (left, right, left, …).
    let seg = 1, segStart = 0
    for (let d = step / 2, k = 0; d < L; d += step, k++) {
      if (d < keepA || d > L - keepB) { skippedJunction++; continue }
      while (seg < s.pl.length - 1 && segStart + Math.hypot(s.pl[seg][0] - s.pl[seg - 1][0], s.pl[seg][1] - s.pl[seg - 1][1]) < d) {
        segStart += Math.hypot(s.pl[seg][0] - s.pl[seg - 1][0], s.pl[seg][1] - s.pl[seg - 1][1]); seg++
      }
      const [ax, az] = s.pl[seg - 1], [bx, bz] = s.pl[seg]
      const l = Math.hypot(bx - ax, bz - az) || 1e-9
      const t = Math.min(1, (d - segStart) / l)
      const nx = -(bz - az) / l, nz = (bx - ax) / l, side = k % 2 ? 1 : -1
      const x = ax + (bx - ax) * t + nx * off * side, z = az + (bz - az) * t + nz * off * side
      if (!inside(x, z)) { skippedOut++; continue }
      if (near(x, z)) { skippedGap++; continue }
      const c = cell(x, z)
      if (!grid.has(c)) grid.set(c, [])
      grid.get(c).push([x, z])
      lights.push([r0(x), r0(z)])
    }
  }
  lights.sort((a, b) => a[1] - b[1] || a[0] - b[0])
  log(`  street lights: ${lights.length} poles (${POLE_SPACING_M} m per kerb, staggered); skipped ${skippedJunction} at junctions, ${skippedGap} too close to another, ${skippedOut} outside the scope`)

  // ── 2. car runs ──
  const avenue = (s) => s.dir !== "NV" && (s.post === "AVE" || ARTERIALS.has(s.label))
  const labels = new Map()
  for (const s of segs) if (avenue(s)) labels.set(s.label, (labels.get(s.label) ?? 0) + 1)
  // Directed pieces: [label, half (two-way), lanes, polyline in the driving direction]
  const directed = []
  for (const s of segs) {
    if (!avenue(s)) continue
    const fwd = s.pl, back = s.pl.slice().reverse()
    const lanes = Math.max(1, Math.min(6, s.lanes || (s.dir === "TW" ? 2 : 3)))
    if (s.dir === "FT") directed.push({ label: s.label, half: 0, lanes, pl: fwd })
    else if (s.dir === "TF") directed.push({ label: s.label, half: 0, lanes, pl: back })
    else if (s.dir === "TW") {
      const per = Math.max(1, Math.round(lanes / 2))
      directed.push({ label: s.label, half: 1, lanes: per, pl: fwd }, { label: s.label, half: 1, lanes: per, pl: back })
    }
  }
  // Chain pieces of the same street + kind end → start.
  const chains = []
  const groups = new Map()
  for (const d of directed) { const g = `${d.label}|${d.half}`; if (!groups.has(g)) groups.set(g, []); groups.get(g).push(d) }
  for (const [g, list] of [...groups].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
    const byStart = new Map()
    for (const d of list) { const k = nodeKey(d.pl[0]); if (!byStart.has(k)) byStart.set(k, []); byStart.get(k).push(d) }
    const endKeys = new Set(list.map(d => nodeKey(d.pl[d.pl.length - 1])))
    const used = new Set()
    // Start chains at pieces nothing leads into, then pick up any loops left over.
    const starts = [...list.filter(d => !endKeys.has(nodeKey(d.pl[0]))), ...list]
    for (const first of starts) {
      if (used.has(first)) continue
      const pl = first.pl.slice(), lanes = [first.lanes]
      used.add(first)
      for (;;) {
        const next = (byStart.get(nodeKey(pl[pl.length - 1])) ?? []).find(d => !used.has(d))
        if (!next) break
        used.add(next); lanes.push(next.lanes)
        pl.push(...next.pl.slice(1))
      }
      lanes.sort((a, b) => a - b)
      chains.push({ label: g.split("|")[0], half: first.half, lanes: lanes[lanes.length >> 1], pl })
    }
  }
  const runs = []
  let chainM = 0
  for (const c of chains) {
    for (const piece of clipPolyline(c.pl, inside)) {
      const sp = simplify(piece, RUN_SIMPLIFY_M)
      for (let i = 1; i < sp.length; i++) {
        const [ax, az] = sp[i - 1], [bx, bz] = sp[i]
        const l = Math.hypot(bx - ax, bz - az)
        if (l < MIN_RUN_M) continue
        chainM += l
        runs.push({ label: c.label, a: [r0(ax), r0(az)], b: [r0(bx), r0(bz)], lanes: c.lanes, half: c.half })
      }
    }
  }
  runs.sort((p, q) => (p.label < q.label ? -1 : p.label > q.label ? 1 : 0) || p.half - q.half || p.a[1] - q.a[1] || p.a[0] - q.a[0] || p.b[1] - q.b[1] || p.b[0] - q.b[0])
  const runLabels = new Set(runs.map(r => r.label))
  log(`  car runs: ${runs.length} straight runs, ${(chainM / 1000).toFixed(1)} km of driving direction, on ${runLabels.size} avenues/arterials (${[...runLabels].slice(0, 12).join(", ")}, …)`)
  const missing = [...ARTERIALS].filter(l => !labels.has(l))
  if (missing.length) log(`  (arterial labels with no vehicular segment in the download: ${missing.join(", ")})`)

  // ── 3. street glow (R1) ──
  const roadClass = (s) => {
    if (s.rw === 2 || s.carto === "30") return 3
    if (s.post === "AVE" || ARTERIALS.has(s.label) || s.carto === "10" || s.carto === "20") return 2
    if (s.truck !== null || s.wideFt >= MAJOR_WIDTH_FT) return 1
    return 0
  }
  const glow = []
  const classCount = [0, 0, 0, 0], classKm = [0, 0, 0, 0]
  for (const s of segs) {
    const cls = roadClass(s)
    const w = Math.max(1, Math.min(255, Math.round(s.widthM)))
    for (const piece of clipPolyline(s.pl, inside)) {
      const sp = simplify(piece, GLOW_SIMPLIFY_M)
      for (let i = 1; i < sp.length; i++) {
        const a = [r0(sp[i - 1][0]), r0(sp[i - 1][1])], b = [r0(sp[i][0]), r0(sp[i][1])]
        const l = Math.hypot(b[0] - a[0], b[1] - a[1])
        if (l < MIN_GLOW_M) continue
        glow.push({ cls, w, a, b })
        classCount[cls]++; classKm[cls] += l / 1000
      }
    }
  }
  glow.sort((p, q) => p.cls - q.cls || p.a[1] - q.a[1] || p.a[0] - q.a[0] || p.b[1] - q.b[1] || p.b[0] - q.b[0] || p.w - q.w)
  log(`  street glow: ${glow.length} pieces; by class (street, major, avenue, highway): ${classCount.join(" / ")} pieces, ${classKm.map(k => k.toFixed(1)).join(" / ")} km`)

  // ── pack ──
  const n = lights.length, m = runs.length, g = glow.length
  const buf = Buffer.alloc(16 + 4 * n + 8 * m + 2 * m + 8 * g + 2 * g)
  buf.write("STR2", 0, "ascii")
  buf.writeUInt32LE(n, 4); buf.writeUInt32LE(m, 8); buf.writeUInt32LE(g, 12)
  let o = 16
  for (const [x] of lights) { buf.writeInt16LE(x, o); o += 2 }
  for (const [, z] of lights) { buf.writeInt16LE(z, o); o += 2 }
  for (const k of [["a", 0], ["a", 1], ["b", 0], ["b", 1]]) for (const r of runs) { buf.writeInt16LE(r[k[0]][k[1]], o); o += 2 }
  for (const r of runs) buf.writeUInt8(r.lanes, o++)
  for (const r of runs) buf.writeUInt8(r.half ? 1 : 0, o++)
  if (o % 2) throw new Error("STR2: glow section misaligned")
  for (const p of glow) for (const v of [p.a[0], p.a[1], p.b[0], p.b[1]]) { buf.writeInt16LE(v, o); o += 2 }
  for (const p of glow) { buf.writeUInt8(p.cls, o++); buf.writeUInt8(p.w, o++) }
  if (o !== buf.length) throw new Error("STR2 size mismatch")

  // Checks: every light inside the scope, every run end inside, the coordinates fit int16, the size.
  for (const [x, z] of lights) if (!inside(x, z) && !inside(x + 0.5, z) && !inside(x - 0.5, z)) throw new Error(`light outside the scope at ${x}, ${z}`)
  for (const r of runs) for (const [x, z] of [r.a, r.b]) if (Math.abs(x) > 32767 || Math.abs(z) > 32767) throw new Error("run outside int16")
  const gz = gzipSync(buf).length
  if (gz > 300 * 1024) throw new Error(`streets.bin is ${(gz / 1024).toFixed(0)} KB gzip (> 300 KB)`)
  return { buf, gz, lights: n, runs: m, glow: g }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  try {
    if (process.argv.includes("--fetch") || !existsSync(STREETS_RAW)) { console.log("Fetching the street centerline (NYC Open Data inkn-q76z)"); await fetchStreets() }
    const { buf, gz, lights, runs, glow } = await buildStreets()
    const rel = path.relative(ROOT, STREETS_OUT)
    if (process.argv.includes("--check")) {
      const old = existsSync(STREETS_OUT) ? await readFile(STREETS_OUT) : null
      if (!old || !old.equals(buf)) { console.error(`${rel} is stale: run node scripts/data/streets.mjs`); process.exit(1) }
      console.log(`✓ ${rel} matches a fresh build (${lights} lights, ${runs} runs, ${glow} glow pieces)`)
    } else {
      await mkdir(path.dirname(STREETS_OUT), { recursive: true })
      await writeFile(STREETS_OUT, buf)
      console.log(`Wrote ${rel}: ${lights} lights, ${runs} runs, ${glow} glow pieces, ${(buf.length / 1024).toFixed(1)} KB raw / ${(gz / 1024).toFixed(1)} KB gzip`)
    }
  } catch (e) { console.error(`streets.mjs failed: ${e.message}`); process.exit(1) }
}
