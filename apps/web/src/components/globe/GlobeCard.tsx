import { pageLabels } from "@/content/pages"
import type { Chapter } from "@/content/types"
import { INK2, LABEL, PhotoFrame, Txt } from "../pages/shared/ui"

// The chapter card for the globe's active stop (G4). A server component: TheLine renders one per
// chapter and hands them to <AboutGlobe cards>, so no content ships in the client island. Same
// fields as the chapter itself (city, years, one line, photo); unknown values render
// [PLACEHOLDER] through Txt / PhotoFrame, never invented text. The city links to its chapter.
// Grayscale + hairline (DESIGN.md §2), solid background over the globe, no shadow or glow.

const pad2 = (n: number) => String(n).padStart(2, "0")

export function GlobeCard({ c, total }: { c: Chapter; total: number }) {
  const L = pageLabels.about
  return (
    <div className="border border-[rgb(var(--sg-line-rgb)/0.16)] bg-[var(--sg-bg)] p-4 md:p-5">
      <p className={`${LABEL} m-0 flex items-center gap-2`}>
        <span aria-hidden="true">{pad2(c.index)} / {pad2(total)}</span>
        {c.current && (
          <span className="border border-[rgb(var(--sg-line-rgb)/0.28)] px-1.5 py-0.5 leading-none text-[var(--sg-ink)]">
            {L.now}
          </span>
        )}
      </p>
      <p className="m-0 mt-3 text-[22px] font-semibold leading-[1.15] tracking-[-0.01em]">
        <a
          href={`#chapter-${c.id}`}
          data-chapter-link={c.id}
          className="text-[var(--sg-ink)] no-underline decoration-1 underline-offset-[5px] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sg-ink)]"
        >
          {c.city}
        </a>
      </p>
      <p className={`m-0 mt-1.5 font-mono text-[12px] tracking-[0.02em] ${INK2}`}>
        <Txt value={c.years} />
      </p>
      <p className="m-0 mt-2 text-[15px] leading-[1.45]">
        <Txt value={c.line} />
      </p>
      {/* Over the globe (≥1024 px) the photo stays small so the card ends above the World view's
          India stops (they sit ~375 px down the stage, under the card's right column). */}
      <PhotoFrame photo={c.photo} label={L.photo} sizes="aspect-[4/3]" className="mt-4 max-w-[220px] lg:max-w-[132px]" />
    </div>
  )
}
