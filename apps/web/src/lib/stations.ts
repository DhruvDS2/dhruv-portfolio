// Route → station meta for the page shell (docs/PAGES-RUN.md §C, docs/TRANSITIONS-RUN.md §A).
// Each section page is a subway station: the shell's sign shows the station name, the section's
// route bullet (letter + accent from the frozen ZONES contract) and a small mono line with the
// section name. OWNED BY LANE S3. Pure data + one resolver: safe in server and client code.
//
// Nested routes (e.g. /projects/[slug]) get their own station: the child's name (the project's
// name) with the parent section's bullet. Names come in through `NestedStationNames`, which the
// (sections) layout builds on the server from content/*.ts, so no content ships to the client.
import { ZONES } from "@dhruv/city/constants"
import type { SectionId } from "@dhruv/city"

export type { SectionId }

export interface RouteBulletMeta { letter: string; accent: string }

export interface StationMeta {
  /** Section the station belongs to (sets the bullet, the accent and the mono line). */
  section: SectionId
  /** Plain section name, e.g. "About". Shown in the mono line and read with the h1. */
  sectionLabel: string
  /** The big name on the sign: the section name ("About"), or a project's name on /projects/[slug].
   *  Dhruv, Nov 21 status check: page signs show the line bullet + section name only; real station
   *  names ("Times Sq") appear only in the ride HUD (see `stopName`). */
  name: string
  /** The section's real GTFS station (RIDE_STATIONS), for the ride HUD only. Never on the sign. */
  stopName?: string
  /** Optional second mono line item, e.g. "End of the line" (Say hi). */
  subtitle?: string
  /** For a nested station: the parent section's station name, e.g. "Union Sq" (HUD only, never on the sign). */
  parentName?: string
  bullets: readonly RouteBulletMeta[]
  /** Canonical route of the station, e.g. "/about" or "/projects/faxtract". */
  href: string
}

// Station names from PAGES-RUN §C. Real NYC stations near each zone anchor; no invented facts.
const STATION_NAMES: Record<SectionId, { name: string; subtitle?: string }> = {
  about: { name: "Times Sq" },
  projects: { name: "Union Sq" },
  experience: { name: "Wall St" },
  interests: { name: "79 St" },
  life: { name: "77 St" },
  "say-hi": { name: "South Ferry", subtitle: "End of the line" },
}

function station(id: SectionId): StationMeta {
  const zone = ZONES.find(z => z.id === id)
  if (!zone) throw new Error(`stations: no ZONES entry for "${id}"`)
  const { name, subtitle } = STATION_NAMES[id]
  return {
    section: id,
    sectionLabel: zone.label,
    name: zone.label,
    stopName: name,
    ...(subtitle ? { subtitle } : {}),
    bullets: [{ letter: zone.letter, accent: zone.accent }],
    href: `/${id}`,
  }
}

/** One station per section, keyed by section id (= the route segment under app/(sections)/). */
export const STATIONS: Readonly<Record<SectionId, StationMeta>> = {
  about: station("about"),
  projects: station("projects"),
  experience: station("experience"),
  interests: station("interests"),
  life: station("life"),
  "say-hi": station("say-hi"),
}

/** Nav / list order (ZONES.navOrder, About first). */
export const STATION_ORDER: readonly SectionId[] = [...ZONES]
  .sort((a, b) => a.navOrder - b.navOrder)
  .map(z => z.id)

export function isSectionId(value: string): value is SectionId {
  return Object.hasOwn(STATIONS, value)
}

/** Dev-only station for app/(sections)/dev-shell (404 in production). Shows every bullet. */
export const DEV_STATIONS: ExtraStations = {
  "dev-shell": {
    section: "about",
    sectionLabel: "Page shell",
    name: "Shell test",
    subtitle: "dev only",
    bullets: STATION_ORDER.map(id => STATIONS[id].bullets[0]).filter((b): b is RouteBulletMeta => b !== undefined),
    href: "/dev-shell",
  },
}

/** Child-segment names per section: `{ projects: { faxtract: "Faxtract", … } }`. */
export type NestedStationNames = Partial<Record<SectionId, Readonly<Record<string, string>>>>

/** Extra top-level stations by segment (the dev-only /dev-shell route). */
export type ExtraStations = Readonly<Record<string, StationMeta>>

/**
 * The station for the segments below app/(sections)/, as returned by
 * `useSelectedLayoutSegments()` (route groups and Next-internal "__…" keys are skipped):
 *   ["about"]                → Times Sq
 *   ["projects", "faxtract"] → "Faxtract" with the Projects bullet (parentName "Union Sq")
 *   ["projects", "unknown"]  → Union Sq (the section's station)
 *   anything else            → null (the shell then renders no sign)
 */
export function resolveStation(
  segments: readonly string[],
  { nested, extra }: { nested?: NestedStationNames; extra?: ExtraStations } = {},
): StationMeta | null {
  const segs = segments.filter(s => s !== "" && !s.startsWith("(") && !s.startsWith("__"))
  const [first, child] = segs
  if (first === undefined) return null
  if (extra && Object.hasOwn(extra, first)) return extra[first] ?? null
  if (!isSectionId(first)) return null
  const base = STATIONS[first]
  if (child === undefined) return base
  const names = nested?.[first]
  const childName = names && Object.hasOwn(names, child) ? names[child] : undefined
  if (!childName) return base
  return {
    section: base.section,
    sectionLabel: base.sectionLabel,
    name: childName,
    parentName: base.name,
    bullets: base.bullets,
    href: `${base.href}/${child}`,
  }
}
