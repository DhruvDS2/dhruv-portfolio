import Link from "next/link"
import type { ReactNode } from "react"
import { pageLabels } from "@/content/pages"
import type { CaseStudy, StopRef } from "@/content/types"
import { BigMetric, ChipList, ContentLink, LineTag, MediaFrame, PageGrid, Ph } from "./parts"

/**
 * /projects/[slug]: sign (the project's name, S3 shell) → hero video → problem → approach → results (metric cards) → stack →
 * links → next/prev "next stop" (PAGES-RUN §C). Server component, no client JS except a demo
 * video when one exists. Layout reference: Roboto Studio case study (numbered 1:3 rows,
 * centered next-project block), details.so, logged in docs/INSPIRATION.md.
 */
export function CaseStudyBody({ cs }: { cs: CaseStudy }) {
  const p = cs.project
  const h = cs.headings
  const L = pageLabels.projects
  // At either end of the project line the empty slot links back to /projects.
  const end = { label: L.endOfLine, name: L.allProjects }
  return (
    <PageGrid>
      {/* The project's name is the station sign's h1 (S3 shell, NESTED names), so the page opens
          on the line tag + one-liner, not a second copy of the name. */}
      <header data-row className="col-span-12 flex flex-col gap-5 lg:col-span-10">
        <LineTag category={cs.category} extra={[p.year]} />
        <p className="m-0 max-w-[60ch] text-[20px] leading-[1.4] text-[var(--sg-ink)] md:text-[24px]">{p.tagline}</p>
        {p.route && (
          <p className="m-0 flex items-center gap-3 font-mono text-[12px] font-medium tracking-[0.08em]">
            {p.route[0]}
            <span aria-hidden="true" className="h-0 w-16 border-t border-dashed border-[var(--sg-ink-2)]" />
            {p.route[1]}
          </p>
        )}
        <dl className="m-0 flex flex-wrap gap-x-8 gap-y-2 font-mono text-[12px] uppercase tracking-[0.08em]">
          <div className="flex gap-2">
            <dt className="text-[var(--sg-ink-2)]">{h.date}</dt>
            <dd className="m-0 text-[var(--sg-ink)]"><Ph text={cs.date} /></dd>
          </div>
          <div className="flex gap-2">
            <dt className="text-[var(--sg-ink-2)]">{h.status}</dt>
            <dd className="m-0 text-[var(--sg-ink)]">{L.status[p.status]}</dd>
          </div>
        </dl>
        {cs.context.length > 0 && (
          <div className="max-w-[68ch] border-l border-[rgb(var(--sg-line-rgb)/0.18)] pl-4">
            <p className="m-0 font-mono text-[11px] uppercase tracking-[0.1em] text-[var(--sg-ink-2)]">{h.context}</p>
            {cs.context.map((t, i) => <p key={i} className="m-0 mt-2 text-[16px] leading-[1.55] text-[var(--sg-ink)]">{t}</p>)}
          </div>
        )}
      </header>

      <div data-row className="col-span-12">
        <MediaFrame media={cs.hero} ratio="16/9" label={L.demo} />
      </div>

      <NumberedRow n={1} id="cs-problem" title={h.problem}><Prose paras={cs.problem} /></NumberedRow>
      <NumberedRow n={2} id="cs-approach" title={h.approach}><Prose paras={cs.approach} /></NumberedRow>
      <NumberedRow n={3} id="cs-results" title={h.results}>
        {/* 1px hairlines between cards come from the gap over a light background; an odd last
            card spans both columns so no empty grey cell shows. */}
        <ul className="m-0 grid list-none grid-cols-1 gap-px border border-[rgb(var(--sg-line-rgb)/0.16)] bg-[rgb(var(--sg-line-rgb)/0.16)] p-0 sm:grid-cols-2">
          {cs.metrics.map((s, i) => (
            <li key={`${s.value}-${i}`} className="break-words bg-[var(--sg-bg)] p-5 sm:last:odd:col-span-2 md:p-6">
              <BigMetric stat={s} size="md" />
            </li>
          ))}
        </ul>
        <div className="mt-8"><Prose paras={cs.results} /></div>
      </NumberedRow>
      <NumberedRow n={4} id="cs-stack" title={h.stack}><ChipList items={cs.stack} /></NumberedRow>
      <NumberedRow n={5} id="cs-links" title={h.links}>
        <ul className="m-0 flex list-none flex-wrap gap-x-6 gap-y-2 p-0 text-[17px]">
          {cs.links.map((l, i) => <li key={`${l.href}-${i}`}><ContentLink link={l} /></li>)}
        </ul>
      </NumberedRow>

      <nav data-row aria-label={`${h.prev} / ${h.next}`} className="col-span-12 grid grid-cols-1 gap-4 sm:grid-cols-2">
        <StopLink stop={cs.prev} label={h.prev} dir="prev" end={end} />
        <StopLink stop={cs.next} label={h.next} dir="next" end={end} />
      </nav>
    </PageGrid>
  )
}

function NumberedRow({ n, id, title, children }: { n: number; id: string; title: string; children: ReactNode }) {
  return (
    <section data-row aria-labelledby={id} className="col-span-12 grid grid-cols-12 gap-x-5 gap-y-4 border-t border-[rgb(var(--sg-line-rgb)/0.18)] pt-5">
      <div className="col-span-12 md:col-span-3">
        <p aria-hidden="true" className="m-0 font-mono text-[12px] text-[var(--sg-ink-2)]">{String(n).padStart(2, "0")}</p>
        <h2 id={id} className="m-0 mt-1 text-[22px] font-bold leading-tight tracking-[-0.015em]">{title}</h2>
      </div>
      <div className="col-span-12 md:col-span-9">{children}</div>
    </section>
  )
}

function Prose({ paras }: { paras: string[] }) {
  return (
    <div className="flex max-w-[68ch] flex-col gap-4">
      {paras.map((t, i) => <p key={i} className="m-0 text-[17px] leading-[1.6] text-[var(--sg-ink)]"><Ph text={t} /></p>)}
    </div>
  )
}

/**
 * "Next stop" signage: a black panel under a thin white rule (the nav band's rule, DESIGN.md §4).
 * Prev/next follow projects.ts order; past either end it reads "End of the line" → /projects.
 */
function StopLink({ stop, label, dir, end }: {
  stop: StopRef | null; label: string; dir: "prev" | "next"; end: { label: string; name: string }
}) {
  const right = dir === "next"
  const href = stop ? `/projects/${stop.slug}` : "/projects"
  return (
    <Link
      href={href}
      rel={stop ? dir : undefined}
      className={`group/stop flex flex-col gap-2 border-t-[1.5px] border-[var(--sg-ink)] pt-3 pb-2 text-inherit no-underline outline-offset-4 focus-visible:outline-2 focus-visible:outline-[var(--sg-ink)] ${right ? "sm:items-end sm:text-right" : ""}`}
    >
      <span className="font-mono text-[12px] uppercase tracking-[0.08em] text-[var(--sg-ink-2)]">
        {!right && <span aria-hidden="true">← </span>}{stop ? label : end.label}{right && <span aria-hidden="true"> →</span>}
      </span>
      <span className="text-[24px] font-bold leading-tight tracking-[-0.02em] underline decoration-transparent decoration-2 underline-offset-[6px] group-hover/stop:decoration-[var(--sg-ink-2)] md:text-[28px]">
        {stop ? stop.name : end.name}
      </span>
    </Link>
  )
}
