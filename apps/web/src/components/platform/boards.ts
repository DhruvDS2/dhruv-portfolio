// What the platform overlay shows besides the page (lane R3), from public/data/platforms.json (built by
// scripts/data/platforms.mjs from GTFS + MTA's entrance list). Server-safe: the (sections) layout imports it
// and passes plain props, so no JSON fetch and no three.js reach the client for this.
import platforms from "../../../public/data/platforms.json"
import { SECTIONS, type SectionId } from "@/lib/sections"

export interface BoardRow { id: SectionId; label: string; letter: string; accent: string; href: string; minutes: number }
export interface PlatformInfo {
  /** The LED countdown board: the other sections, soonest first, with the scheduled ride time (GTFS minutes). */
  board: BoardRow[]
  /** GTFS stop name (the station sign). */
  station: string
  /** The street the real entrance stands on, MTA sign style ("Lexington Av"); null if unknown. */
  exitStreet: string | null
}

interface Raw { id: string; name: string; entrance: { street?: string | null }; next?: { to: string; minutes: number }[] }

// "LEXINGTON AVE" → "Lexington Av", "7 AVE" → "7 Av", "UNION SQ E" → "Union Sq E" (NYC Street Centerline labels).
function signStreet(label: string | null | undefined): string | null {
  if (!label) return null
  const abbr: Record<string, string> = { AVE: "Av", ST: "St", PL: "Pl", BLVD: "Blvd", SQ: "Sq", DR: "Dr" }
  return label.split(/\s+/).map(w => abbr[w] ?? (w.length === 1 || /\d/.test(w) ? w : w[0] + w.slice(1).toLowerCase())).join(" ")
}

export const PLATFORM_INFO: Readonly<Partial<Record<SectionId, PlatformInfo>>> = Object.fromEntries(
  (platforms.platforms as Raw[]).map(p => {
    const board = (p.next ?? []).flatMap(n => {
      const s = SECTIONS.find(x => x.id === n.to)
      return s ? [{ id: s.id, label: s.label, letter: s.bullet, accent: s.accent, href: s.href, minutes: n.minutes }] : []
    })
    return [p.id, { board, station: p.name, exitStreet: signStreet(p.entrance.street) }]
  }),
)
