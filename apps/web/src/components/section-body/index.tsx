// Shared section bodies. OWNED BY THE SECTION-PAGES LANE (P2). Contract (frozen): one server
// component per section, rendered three ways from the same content/*.ts data:
//   variant "page"  → /about, /projects, … (full page)
//   variant "home"  → the plain-HTML section below the hero (RULES 11)
//   variant "panel" → inside the side panel that opens from the map (Lane F)
// Until the pages lane lands, this stub renders the heading and a [PLACEHOLDER].
import type { SectionId } from "@/lib/sections"
import { SECTIONS } from "@/lib/sections"

export type SectionVariant = "page" | "home" | "panel"

export function SectionBody({ id, variant }: { id: SectionId; variant: SectionVariant }) {
  const s = SECTIONS.find(x => x.id === id)
  return (
    <section id={variant === "home" ? id : undefined} aria-labelledby={`${id}-${variant}-h`} data-variant={variant}>
      <h2 id={`${id}-${variant}-h`}>{s?.label ?? id}</h2>
      <p>[PLACEHOLDER]</p>
    </section>
  )
}
