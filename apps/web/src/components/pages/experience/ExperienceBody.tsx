import type { CSSProperties } from "react"
import { SECTIONS } from "@/lib/sections"
import { pageLabels } from "@/content/pages"
import { BigMetric, ContentLink, PageGrid, Ph, RowHeading } from "../projects/parts"
import type { ExperiencePage, ExperienceStop } from "@/content/types"

/**
 * /experience (Wall St): a vertical subway line, newest stop on top, in the Experience route
 * color (the A/C/E blue, DESIGN.md section accents). White station dots with a black outline
 * (dark-subway-map.png). Then "Also" and Education. Server component, no client JS.
 * Reference: Eladio Dieste timeline (thin spine, dates on the line, details.so).
 */
const ACCENT = SECTIONS.find((s) => s.id === "experience")?.accent ?? "#0062CF"
/** Vertical offset of a stop's dot: the middle of the role heading's first line. */
const DOT_Y = 15

export function ExperienceBody({ page }: { page: ExperiencePage }) {
  const h = page.headings
  const lineVars = { "--line": ACCENT, "--dot-y": `${DOT_Y}px` } as CSSProperties
  return (
    <PageGrid>
      <section data-row aria-labelledby="exp-line" className="col-span-12">
        <RowHeading id="exp-line">{h.line}</RowHeading>
        <ol className="m-0 mt-10 list-none p-0" style={lineVars}>
          {page.stops.map((s, i) => (
            <Stop key={s.id} stop={s} first={i === 0} last={i === page.stops.length - 1} labels={pageLabels.experience} />
          ))}
        </ol>
      </section>

      <section data-row aria-labelledby="exp-also" className="col-span-12">
        <RowHeading id="exp-also">{h.also}</RowHeading>
        <div className="mt-8 grid grid-cols-1 gap-x-5 gap-y-10 md:grid-cols-3">
          {page.also.map((g) => (
            <div key={g.id}>
              <h3 className="m-0 font-mono text-[12px] font-medium uppercase tracking-[0.08em] text-[var(--sg-ink-2)]">{g.label}</h3>
              <ul className="m-0 mt-4 flex list-none flex-col gap-5 p-0">
                {g.items.map((it, i) => (
                  <li key={`${it.title}-${i}`} className="border-t border-[rgb(var(--sg-line-rgb)/0.12)] pt-3">
                    <p className="m-0 text-[17px] font-bold leading-snug"><Ph text={it.title} /></p>
                    <p className="m-0 mt-1 text-[15px] leading-snug text-[var(--sg-ink)]"><Ph text={it.detail} /></p>
                    <p className="m-0 mt-2 flex flex-wrap gap-x-4 font-mono text-[12px] text-[var(--sg-ink-2)]">
                      <Ph text={it.dates} />
                      {it.link && <ContentLink link={it.link} className="text-[var(--sg-ink)] underline decoration-[rgb(var(--sg-line-rgb)/0.4)] underline-offset-4 hover:decoration-[var(--sg-ink)]" />}
                    </p>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>

      <section data-row aria-labelledby="exp-education" className="col-span-12">
        <RowHeading id="exp-education">{h.education}</RowHeading>
        <div className="mt-8 flex flex-col gap-2 md:flex-row md:items-baseline md:justify-between">
          <div>
            <h3 className="m-0 text-[28px] font-bold leading-tight tracking-[-0.02em]"><Ph text={page.education.school} /></h3>
            <p className="m-0 mt-1 text-[17px] text-[var(--sg-ink)]"><Ph text={page.education.degree} /></p>
          </div>
          <p className="m-0 flex gap-5 font-mono text-[13px] tracking-[0.04em] text-[var(--sg-ink-2)]">
            <Ph text={page.education.graduation} />
            <span>{pageLabels.experience.gpa} <Ph text={page.education.gpa} /></span>
          </p>
        </div>
      </section>
    </PageGrid>
  )
}

/** One station: dates | dot on the line | role, org, line, link | the big number. */
function Stop({ stop: s, first, last, labels }: {
  stop: ExperienceStop; first: boolean; last: boolean; labels: typeof pageLabels.experience
}) {
  const segment: CSSProperties = first && last
    ? { display: "none" }
    : { top: first ? "var(--dot-y)" : 0, ...(last ? { height: "var(--dot-y)" } : { bottom: 0 }) }
  return (
    <li id={`exp-${s.id}`} className="grid grid-cols-[28px_1fr] gap-x-3 md:grid-cols-[150px_44px_1fr] md:gap-x-4">
      <p className="m-0 hidden pt-[6px] text-right font-mono text-[12px] leading-[1.4] tracking-[0.04em] text-[var(--sg-ink-2)] md:block">
        {s.dates}
      </p>
      <div aria-hidden="true" className="relative">
        <span className="absolute left-1/2 w-[5px] -translate-x-1/2 bg-[var(--line)]" style={segment} />
        <span
          className={`absolute left-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-[var(--sg-bg)] bg-[var(--sg-ink)] ${s.current ? "h-[22px] w-[22px] outline outline-2 outline-[var(--line)]" : "h-[18px] w-[18px]"}`}
          style={{ top: "var(--dot-y)" }}
        />
      </div>
      <div className={`grid grid-cols-1 gap-x-6 gap-y-5 lg:grid-cols-[1fr_auto] ${last ? "pb-2" : "pb-14 md:pb-16"}`}>
        <div className="flex max-w-[60ch] flex-col gap-1.5">
          <p className="m-0 font-mono text-[12px] tracking-[0.04em] text-[var(--sg-ink-2)] md:hidden">{s.dates}</p>
          <h3 className="m-0 text-[24px] font-bold leading-[1.2] tracking-[-0.02em]">{s.role}</h3>
          <p className="m-0 text-[17px] text-[var(--sg-ink)]">{s.org}</p>
          {/* The h3 stays the first line on md+ so the dot (DOT_Y) lines up with it. */}
          <p className="m-0 flex flex-wrap gap-x-2 font-mono text-[11px] uppercase tracking-[0.08em] text-[var(--sg-ink-2)]">
            <span>{labels.kind[s.kind]}</span>
            {s.current && <span className="text-[var(--sg-ink)]"><span aria-hidden="true">· </span>{labels.now}</span>}
          </p>
          <p className="m-0 mt-2 text-[16px] leading-[1.55] text-[var(--sg-ink)]">{s.line}</p>
          <p className="m-0 mt-2 font-mono text-[13px]"><ContentLink link={s.link} /></p>
        </div>
        <div className="lg:min-w-[260px]">
          <BigMetric stat={s.metric} size="lg" align="right" />
        </div>
      </div>
    </li>
  )
}
