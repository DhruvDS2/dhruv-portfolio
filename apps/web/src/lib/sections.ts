// App-side section list (nav, HTML sections, pages), derived from the zones v2 contract so the
// map, nav and pages never disagree. Order = ZONES.navOrder (About first).
import { ZONES } from "@dhruv/city/constants"
import type { SectionId } from "@dhruv/city"

export type { SectionId }

/** `href` is the section PAGE (`/about`, …; decision #8: pages replace panels). Sections exist only
 *  as these routes: the home page is the map alone (city final run, decision 2; no index below it). */
export interface SectionLink { id: SectionId; label: string; sub: string; bullet: string; accent: string; href: string }

export const SECTIONS: readonly SectionLink[] = [...ZONES]
  .sort((a, b) => a.navOrder - b.navOrder)
  .map(z => ({ id: z.id, label: z.label, sub: z.subtitle, bullet: z.letter, accent: z.accent, href: `/${z.id}` }))

/** The section a pathname belongs to: "/about" → about, "/projects/faxtract" → projects, else null. */
export function sectionForPath(pathname: string | null): SectionId | null {
  const first = (pathname ?? "").split("/")[1] ?? ""
  return SECTIONS.find(s => s.id === first)?.id ?? null
}
