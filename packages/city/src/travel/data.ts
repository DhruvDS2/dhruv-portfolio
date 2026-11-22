// Ride data (lane T2, docs/RIDE-RUN.md): travel.json loading and getTravelPath. Pure, no three.js
// (packages/city/src/travel/selfcheck.mjs runs this file under plain Node).
//
//   travel.json   T1's precomputed trips (scripts/data/travel.mjs): 6 RideStations and all 30
//                 ordered section pairs, legs cut from the real GTFS track. Loaded once per URL.
//   project:<slug> "projects, then along the project line" (RIDE-RUN): travel.json ends at
//                 14 St-Union Sq, so the last leg is appended here, along the SAME Broadway path and
//                 station layout the project line draws (projectLine/path.ts: broadwayPath +
//                 layoutStations), from Union Sq's point on the line to the project's station.
import type { ProjectStation, SectionId, SubwayData, TravelData, TravelLeg, TravelPath, TravelTarget } from "../types"
import { COLORS } from "../constants"
import { broadwayPath, layoutStations, type LinePath } from "../projectLine/path"

export const TRAVEL_URL = "/data/travel.json"

/** routeId of the appended project-line leg. Not a GTFS route: the HUD shows the project line here. */
export const PROJECT_LEG_ROUTE = "project"
/** The project leg's colour: the project line's own teal (projectLine/line.ts LINE_STYLE.color). */
export const PROJECT_LEG_COLOR = COLORS.marker

/** Shortest and longest of the 30 section pairs (metres): the ends of the ride-duration scale. */
export interface TravelRange { minM: number; maxM: number }
export interface TravelIndex {
  data: TravelData
  range: TravelRange
  /** "from>to" → path. */
  pairs: ReadonlyMap<string, TravelPath>
}

const SECTION_IDS: readonly SectionId[] = ["about", "projects", "experience", "interests", "life", "say-hi"]
export const isSectionId = (v: unknown): v is SectionId => typeof v === "string" && (SECTION_IDS as readonly string[]).includes(v)

export function travelRange(data: TravelData): TravelRange {
  let minM = Infinity, maxM = -Infinity
  for (const p of data.paths) {
    if (p.lengthM < minM) minM = p.lengthM
    if (p.lengthM > maxM) maxM = p.lengthM
  }
  return Number.isFinite(minM) ? { minM, maxM } : { minM: 0, maxM: 0 }
}

/** Light shape check: a malformed file is a load failure, never a half-working ride. */
function validTravel(d: unknown): d is TravelData {
  const t = d as TravelData
  if (!t || !Array.isArray(t.stations) || !Array.isArray(t.paths) || !t.paths.length) return false
  return t.paths.every(p => isSectionId(p.from) && isSectionId(p.to) && Array.isArray(p.legs) && p.legs.length > 0 &&
    p.legs.every(l => typeof l.routeId === "string" && Array.isArray(l.points) && l.points.length >= 2 &&
      Array.isArray(l.stationM) && l.stationM.length === l.stationNames.length && l.lengthM > 0))
}

export function indexTravel(data: TravelData): TravelIndex {
  const pairs = new Map<string, TravelPath>()
  for (const p of data.paths) pairs.set(`${p.from}>${p.to}`, p)
  return { data, range: travelRange(data), pairs }
}

const cache = new Map<string, Promise<TravelIndex | null>>()
/** travel.json → TravelIndex, cached per URL (City and the app share one fetch). null on any failure. */
export function loadTravel(url: string = TRAVEL_URL): Promise<TravelIndex | null> {
  let p = cache.get(url)
  if (!p) {
    p = fetch(url)
      .then(r => (r.ok ? r.json() : null))
      .then((d: unknown) => (validTravel(d) ? indexTravel(d) : null))
      .catch(() => null)
    p.then(v => { if (!v) cache.delete(url) }) // a failed load may be retried
    cache.set(url, p)
  }
  return p
}

/** "about" → { section: "about", slug: null }; "project:faxtract" → { section: "projects", slug: "faxtract" }. */
export function parseTarget(target: TravelTarget): { section: SectionId; slug: string | null } | null {
  if (target.startsWith("project:")) {
    const slug = target.slice("project:".length)
    return slug ? { section: "projects", slug } : null
  }
  return isSectionId(target) ? { section: target, slug: null } : null
}

// ── project-line leg ────────────────────────────────────────────────────────

/** Arc length (m) of the point of `line` nearest to (x, z). */
function nearestS(line: LinePath, x: number, z: number): number {
  let best = Infinity, bestS = 0
  for (let i = 0; i < line.x.length - 1; i++) {
    const ax = line.x[i], az = line.z[i], dx = line.x[i + 1] - ax, dz = line.z[i + 1] - az
    const L2 = dx * dx + dz * dz
    const t = L2 > 0 ? Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / L2)) : 0
    const d = Math.hypot(ax + t * dx - x, az + t * dz - z)
    if (d < best) { best = d; bestS = line.s[i] + t * Math.sqrt(L2) }
  }
  return bestS
}

/** Point on `line` at arc length s (clamped). */
function pointOn(line: LinePath, s: number): [number, number] {
  const n = line.s.length
  const d = Math.min(line.length, Math.max(0, s))
  let i = 0
  while (i < n - 2 && line.s[i + 1] < d) i++
  const seg = line.s[i + 1] - line.s[i]
  const t = seg > 0 ? (d - line.s[i]) / seg : 0
  return [line.x[i] + t * (line.x[i + 1] - line.x[i]), line.z[i] + t * (line.z[i + 1] - line.z[i])]
}

const round1 = (v: number) => Math.round(v * 10) / 10

/**
 * The leg from the line's point nearest (x, z) (the end of the Union Sq trip) to `slug`'s station,
 * along the project line, in travel order. Planar metres (the projection is metric; ≤ 0.11% off the
 * haversine T1 uses). null if the slug has no station.
 */
export function projectLeg(line: LinePath, projects: readonly ProjectStation[], slug: string, from: readonly [number, number], fromName: string): TravelLeg | null {
  const st = layoutStations(projects, line).find(s => s.slug === slug)
  if (!st) return null
  const s0 = nearestS(line, from[0], from[1]), s1 = st.s
  const points: [number, number][] = [pointOn(line, s0)]
  if (s1 >= s0) { for (let i = 0; i < line.s.length; i++) if (line.s[i] > s0 && line.s[i] < s1) points.push([line.x[i], line.z[i]]) }
  else { for (let i = line.s.length - 1; i >= 0; i--) if (line.s[i] < s0 && line.s[i] > s1) points.push([line.x[i], line.z[i]]) }
  points.push(pointOn(line, s1))
  const lengthM = Math.max(0.1, round1(Math.abs(s1 - s0)))
  return {
    routeId: PROJECT_LEG_ROUTE,
    color: PROJECT_LEG_COLOR,
    stationNames: [fromName, st.name],
    stationM: [0, lengthM],
    points: points.map(([x, z]) => [round1(x), round1(z)]),
    lengthM,
  }
}

export interface TravelContext {
  subway?: SubwayData | null
  projects?: readonly ProjectStation[] | null
}

// Project paths are rebuilt only when the inputs change, so a caller gets the SAME object for the
// same trip (T2's ride geometry is cached per path object).
const lineCache = new WeakMap<SubwayData, LinePath | null>()
const projectPaths = new WeakMap<TravelIndex, { subway: SubwayData; projects: readonly ProjectStation[]; paths: Map<string, TravelPath | null> }>()

/**
 * The trip from section `from` to `to` (TravelTarget). Section → section: travel.json as is.
 * "project:<slug>": the trip to "projects" (none if already there) + the project-line leg.
 * null when there is no trip (same section, unknown target, data not loaded, slug not on the line).
 */
export function getTravelPath(index: TravelIndex | null, from: SectionId, to: TravelTarget, ctx: TravelContext = {}): TravelPath | null {
  if (!index) return null
  const t = parseTarget(to)
  if (!t || !isSectionId(from)) return null
  if (!t.slug) return t.section === from ? null : index.pairs.get(`${from}>${t.section}`) ?? null

  const { subway, projects } = ctx
  if (!subway || !projects?.length) return null
  let memo = projectPaths.get(index)
  if (!memo || memo.subway !== subway || memo.projects !== projects) {
    memo = { subway, projects, paths: new Map() }
    projectPaths.set(index, memo)
  }
  const key = `${from}>${t.slug}`
  if (memo.paths.has(key)) return memo.paths.get(key) ?? null

  let line = lineCache.get(subway)
  if (line === undefined) { line = broadwayPath(subway); lineCache.set(subway, line) }
  let out: TravelPath | null = null
  if (line) {
    const base = from === "projects" ? null : index.pairs.get(`${from}>projects`) ?? null
    const station = index.data.stations.find(s => s.id === "projects")
    const end = base ? base.legs[base.legs.length - 1].points.at(-1)! : station ? [station.x, station.z] as const : null
    const endName = base ? base.legs[base.legs.length - 1].stationNames.at(-1)! : station?.name ?? "14 St-Union Sq"
    const leg = end ? projectLeg(line, projects, t.slug, end, endName) : null
    if (leg && (base || from === "projects")) {
      const legs = [...(base?.legs ?? []), leg]
      out = { from, to: "projects", legs, lengthM: round1((base?.lengthM ?? 0) + leg.lengthM) }
    }
  }
  memo.paths.set(key, out)
  return out
}
