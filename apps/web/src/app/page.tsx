import type { CSSProperties } from "react"
// The frozen contract file, imported directly: "@dhruv/city" only exports its index, which re-exports
// the client <City> and made three.js (~247 KB gz) eager on "/". Switch to "@dhruv/city/constants"
// once Lane I adds that subpath export (docs/handoffs/f-to-i.md).
import { FRAMING, LAYERS, VERTICAL } from "../../../../packages/city/src/constants"
import { Nav } from "@/components/Nav"
import { CityHero } from "@/components/hero/CityHero"
import { HeroCopy } from "@/components/hero/HeroCopy"

// F1 hero composition (CITY-BUILD.md §3): the canvas fills the first viewport; the copy column
// and its fade sit over the left of it (desktop) or the top FRAMING.mobileCopyFrac (mobile).
export default function Home() {
  const heroVars = { "--copy-frac": FRAMING.mobileCopyFrac } as CSSProperties
  return (
    <main id="top">
      <Nav />
      <section className="relative h-svh w-full overflow-hidden" style={heroVars}>
        <CityHero layerGap={LAYERS.gapDefault} verticalScale={VERTICAL.scaleDefault} />
        <div className="sg-hero-fade z-[1]" aria-hidden="true" />
        <HeroCopy />
      </section>
    </main>
  )
}
