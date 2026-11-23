import type { Metadata } from "next"
import { HeroCopy } from "@/components/hero/HeroCopy"
import { PersonJsonLd } from "@/components/seo/PersonJsonLd"
import { HOME_METADATA } from "@/lib/seo"

// Title, description, canonical, Open Graph and the X card for "/" (lib/seo.ts, lane FB).
export const metadata: Metadata = HOME_METADATA

// "/" is ONE screen (city final run, decision 2, lane C5): the map fills the viewport and the
// document never scrolls. The map itself is the persistent <CityStage> in the root layout; this page
// lays only the hero copy and its fade over it. There is nothing below the hero: every section is
// its own route, reached from the nav, the phone sheet, a zone or station on the map, or a link.
// Without WebGL the poster takes the map's place; without JS the nav and the sheet are plain links.
// `data-home` locks the document to the viewport (globals.css: no scroll, no rubber-band).
// The hero is click-through (pointer-events none) so the map under it stays interactive.
export default function Home() {
  return (
    <main id="top" data-home="" className="pointer-events-none">
      <section className="relative h-svh w-full overflow-hidden">
        <div className="sg-hero-fade" aria-hidden="true" />
        <HeroCopy />
      </section>
      <PersonJsonLd />
    </main>
  )
}
