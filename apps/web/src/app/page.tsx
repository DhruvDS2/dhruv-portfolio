import type { CSSProperties } from "react"
import type { Metadata } from "next"
// Constants-only subpath: importing the "@dhruv/city" index would pull the client <City> and
// three.js (~247 KB gz) into the eager JS for "/" (docs/handoffs/f-to-i.md).
import { FRAMING } from "@dhruv/city/constants"
import { HeroCopy } from "@/components/hero/HeroCopy"
import { HomeSections } from "@/components/home/HomeSections"
import { PersonJsonLd } from "@/components/seo/PersonJsonLd"
import { HOME_METADATA } from "@/lib/seo"

// Title, description, canonical, Open Graph and the X card for "/" (lib/seo.ts, lane FB).
export const metadata: Metadata = HOME_METADATA

// "/" (zones v2 Lane F). The map itself is the persistent <CityStage> in the root layout; this
// page lays the hero copy and its fade over the first viewport (F1 composition), then the
// plain-HTML section index. The hero is click-through (pointer-events none) so the map under it
// stays interactive; only the index below takes pointer events.
export default function Home() {
  const heroVars = { "--copy-frac": FRAMING.mobileCopyFrac } as CSSProperties
  return (
    <main id="top" className="pointer-events-none">
      <section className="relative h-svh w-full overflow-hidden" style={heroVars}>
        <div className="sg-hero-fade" aria-hidden="true" />
        <HeroCopy />
      </section>
      <HomeSections />
      <PersonJsonLd />
    </main>
  )
}
