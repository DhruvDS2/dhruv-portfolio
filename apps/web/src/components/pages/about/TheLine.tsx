import { AboutGlobe } from "@/components/globe"
import { GlobeCard } from "@/components/globe/GlobeCard"
import { pageLabels } from "@/content/pages"
import type { AboutPage, Chapter } from "@/content/types"
import { INK2, LABEL, PhotoFrame, Txt } from "../shared/ui"

// "The line": the About globe on top, then one chapter per lived-in city along a vertical
// subway line (details.so: Eladio Dieste's single vertical spine with entries beside it).
// The line is the About route color (#F6BC26, DESIGN.md §2 section accent; the globe's journey
// line uses the same accent, GLOBE-RUN). Station dots: white with a dark outline (dark-subway-map
// reference). "Now" adds a flat 2px red ring, the same "you are here" mark as the map and globe
// (no pulse, no glow). Each chapter is `#chapter-<city-slug>` so the globe (and plain links)
// can scroll to it; `:target` highlights the chapter with no JS. Chapter sync (G4): the globe
// island watches these chapters (IntersectionObserver in components/globe) — the one crossing the
// reading line becomes the active stop — and marks the active one `data-active` (same tint).

// Dot centre sits 16px down each stop (rail top-[16px] / h-[16px], dot top-[8px] + 16px size).
const pad2 = (n: number) => String(n).padStart(2, "0")

function ChapterStop({ c, first, last }: { c: Chapter; first: boolean; last: boolean }) {
  const L = pageLabels.about
  return (
    <li
      id={`chapter-${c.id}`}
      data-chapter={c.id}
      aria-current={c.current ? "location" : undefined}
      className="relative grid scroll-mt-28 grid-cols-[24px_20px_minmax(0,1fr)] gap-x-3 transition-colors duration-300 target:bg-[rgb(var(--sg-line-rgb)/0.04)] data-[active]:bg-[rgb(var(--sg-line-rgb)/0.04)] motion-reduce:transition-none md:grid-cols-[32px_24px_minmax(0,1fr)_128px] md:gap-x-5"
    >
      <span aria-hidden="true" className={`${LABEL} pt-[9px] text-right`}>{pad2(c.index)}</span>

      {/* rail: the line segment through this stop, and the station dot. On phones the photo sits
          in a second grid row, so the rail spans both rows to keep the line unbroken. */}
      <span aria-hidden="true" className="relative row-span-2 md:row-span-1">
        <span
          className={`absolute left-1/2 w-[3px] -translate-x-1/2 bg-[#F6BC26] ${first ? "top-[16px]" : "top-0"} ${last ? "h-[16px]" : "bottom-0"}`}
        />
        <span
          className={`absolute left-1/2 top-[8px] size-[16px] -translate-x-1/2 rounded-full border-[3px] border-[var(--sg-bg)] bg-white ${c.current ? "shadow-[0_0_0_2px_#D82233]" : ""}`}
        />
      </span>

      <div className="min-w-0 pb-4 pt-1.5 md:pb-8">
        <h3 className="m-0 flex flex-wrap items-center gap-x-3 gap-y-1 text-[20px] font-semibold leading-[1.2] tracking-[-0.01em] md:text-[22px]">
          {c.city}
          {c.current && (
            <span className="border border-[rgb(var(--sg-line-rgb)/0.28)] px-1.5 py-0.5 font-mono text-[11px] font-medium uppercase leading-none tracking-[0.08em] text-[var(--sg-ink)]">
              {L.now}
            </span>
          )}
        </h3>
        <p className={`m-0 mt-1.5 font-mono text-[12px] tracking-[0.02em] ${INK2}`}>
          <Txt value={c.years} />
        </p>
        <p className="m-0 mt-2 max-w-[60ch] text-[16px] leading-[1.5]">
          <Txt value={c.line} />
        </p>
      </div>

      <PhotoFrame
        photo={c.photo}
        label={L.photo}
        sizes="aspect-[4/3] w-[112px] md:w-[128px]"
        className="col-start-3 mb-8 md:col-start-4 md:row-start-1 md:mb-0 md:mt-2"
      />
    </li>
  )
}

export function TheLine({ line, headingId }: { line: AboutPage["line"]; headingId: string }) {
  const nowId = line.stops.find((s) => s.now)?.id
  const n = line.chapters.length
  return (
    <>
      <div data-globe-mount className="mb-10 md:mb-12">
        <AboutGlobe
          stops={line.stops}
          activeId={nowId}
          labels={{ ...pageLabels.about.globe, now: pageLabels.about.now }}
          cards={line.stops.map((s) => {
            const c = line.chapters.find((ch) => ch.id === s.id)
            return c ? <GlobeCard key={c.id} c={c} total={line.stops.length} /> : null
          })}
        />
      </div>
      <ol aria-labelledby={headingId} className="m-0 list-none p-0">
        {line.chapters.map((c, i) => (
          <ChapterStop key={c.id} c={c} first={i === 0} last={i === n - 1} />
        ))}
      </ol>
    </>
  )
}
