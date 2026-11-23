import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { projects } from "@/content/projects"
import { StationSign } from "@/components/station-sign"
import { STATIONS, STATION_ORDER, resolveStation } from "@/lib/stations"

// DEV-ONLY proof route for the page shell (Lane S3). 404 in production. Not a real page: the
// section pages belong to lanes PA/PB. Rows below exercise the shell: the grid default and
// overrides, every station sign (as h3 previews), a nested project station, and enough
// height to scroll. The fixed grid behind is a stand-in for Lane F's persistent canvas, so the
// band reads as a window in screenshots; the real canvas replaces it.
const isProd = process.env.NODE_ENV === "production"

// No dev title in the production 404.
export function generateMetadata(): Metadata {
  return isProd ? {} : { title: "Shell test (dev)", robots: { index: false, follow: false } }
}

const cell = "border border-[var(--sg-chip-line)] p-4 font-mono text-[12px] uppercase tracking-[0.08em] text-[var(--sg-ink-2)]"
const label = "m-0 mb-5 font-mono text-[12px] font-medium uppercase tracking-[0.08em] text-[var(--sg-ink-2)]"

export default function DevShellPage() {
  if (isProd) notFound()

  const longest = [...projects].sort((a, b) => b.name.length - a.name.length)[0]
  const nestedExample = longest
    ? resolveStation(["projects", longest.slug], { nested: { projects: { [longest.slug]: longest.name } } })
    : null

  return (
    <>
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 -z-10 bg-[linear-gradient(rgb(var(--sg-line-rgb)/0.05)_1px,transparent_1px),linear-gradient(90deg,rgb(var(--sg-line-rgb)/0.05)_1px,transparent_1px)] bg-[size:48px_48px]"
      >
        <p className="absolute inset-x-0 top-[calc(var(--band-h-phone)/2)] m-0 -translate-y-1/2 text-center font-mono text-[11px] uppercase tracking-[0.08em] text-[var(--sg-ink-2)] md:top-[calc(var(--band-h)/2)]">
          canvas stand-in (dev) · the map shows here
        </p>
      </div>

      <section aria-labelledby="dev-intro" className="md:col-span-8">
        <h2 id="dev-intro" className="m-0 text-[28px] font-bold leading-tight tracking-[-0.02em] md:text-[34px]">
          The shell around every section page
        </h2>
        <p className="mb-0 mt-4 max-w-[62ch] text-[17px] leading-[1.55] text-[var(--sg-ink)]">
          A transparent band at the top shows the live map. Below it, a solid panel with a 3px white
          rule holds the station sign, then the page in a 12-column grid at most 1100px wide, then the
          footer. The panel scrolls with the page.
        </p>
      </section>

      <p className={`${cell} md:col-span-8`}>row · md:col-span-8</p>
      <p className={`${cell} md:col-span-4`}>row · md:col-span-4</p>
      <p className={`${cell} md:col-span-6`}>row · md:col-span-6</p>
      <p className={`${cell} md:col-span-6`}>row · md:col-span-6</p>
      <p className={`${cell} md:col-span-4`}>row · md:col-span-4</p>
      <p className={`${cell} md:col-span-4`}>row · md:col-span-4</p>
      <p className={`${cell} md:col-span-4`}>row · md:col-span-4</p>
      <p className={cell}>row · default (full width)</p>

      <section aria-labelledby="dev-signs">
        <h2 id="dev-signs" className={label}>Every station sign (previews as h3)</h2>
        <div className="grid gap-12">
          {STATION_ORDER.map(id => <StationSign key={id} station={STATIONS[id]} as="h3" />)}
          {nestedExample && <StationSign station={nestedExample} as="h3" />}
        </div>
      </section>

      <section aria-labelledby="dev-scroll" className="md:col-span-8 md:col-start-3">
        <h2 id="dev-scroll" className={label}>Scroll check</h2>
        {[
          "The band scrolls away with the page; nothing is sticky and nothing captures the wheel.",
          "After a client-side navigation, focus moves to the sign's h1 so screen readers start at the station name.",
          "On a first load (a deep link) focus stays where the browser puts it, and a #hash still scrolls to its target.",
          "When a station transition runs, the timeline fires station:fold-end and focus moves then.",
        ].map(t => (
          <p key={t} className="mb-0 mt-4 text-[17px] leading-[1.55] text-[var(--sg-ink)] first-of-type:mt-0">{t}</p>
        ))}
      </section>
    </>
  )
}
