// Shared section bodies. OWNED BY LANE PA. Contract (frozen): `SectionBody({ id, variant })`, one
// server component per section, a compact plain-HTML teaser of that section, built from the same
// content as the full page and linking to it (`/<id>`). Works with no WebGL and no JS (RULES 11).
//   variant "home"  → the plain-HTML section below the hero: a 12-column row (heading block 4 cols,
//                     teaser 8 cols), `id={id}` so the nav's `/#<id>` anchors land on it.
//   variant "page"  → a bordered card for use inside a page (e.g. a "next stop" teaser); carries
//                     `data-row` so the station-dive stagger includes it. No id.
//   variant "panel" → narrow (≤ 440px) single column for a side panel; fewest items. No id.
// Every variant: route bullet + h2 with the section label, the station line, a teaser, one link.
// Unknown values render [PLACEHOLDER] (RULES 1/4).
import type { ReactNode } from "react"
import { RouteBullet } from "@dhruv/ui"
import type { SectionId } from "@/lib/sections"
import { SECTIONS } from "@/lib/sections"
import { projects } from "@/content/projects"
import { experience, shortVersion } from "@/content/site"
import { aboutPage, isPlaceholder, lifePage, sayHiPage } from "@/components/pages/shared/content"
import { INK2, LABEL, LinkList, RULE, Txt } from "@/components/pages/shared/ui"

export type SectionVariant = "page" | "home" | "panel"

const LIMIT: Record<SectionVariant, number> = { home: 4, page: 3, panel: 3 }

function Lede({ value, variant }: { value: string; variant: SectionVariant }) {
  const size = variant === "panel" ? "text-[16px]" : "text-[17px] md:text-[19px]"
  return <p className={`m-0 max-w-[52ch] leading-[1.45] ${size}`}><Txt value={value} /></p>
}

/** Ruled list of up to `limit` rows: a title with a small meta line, and an optional big metric. */
function Stops({ rows }: { rows: { key: string; title: string; meta?: string; metric?: string; metricLabel?: string }[] }) {
  return (
    <ul className="m-0 list-none p-0">
      {rows.map((r) => (
        <li key={r.key} className={`flex items-baseline justify-between gap-4 border-t ${RULE} py-3 first:border-t-0 first:pt-0`}>
          <span className="min-w-0">
            <span className="block text-[16px] font-medium leading-[1.3]">{r.title}</span>
            {r.meta && <span className={`mt-0.5 block font-mono text-[12px] leading-[1.4] ${INK2}`}><Txt value={r.meta} /></span>}
          </span>
          {r.metric && (
            <span className="flex-none text-right">
              <span className="block text-[20px] font-bold leading-none tracking-[-0.02em]"><Txt value={r.metric} /></span>
              {r.metricLabel && <span className={`mt-1 block max-w-[18ch] ${LABEL} normal-case tracking-[0.02em]`}><Txt value={r.metricLabel} /></span>}
            </span>
          )}
        </li>
      ))}
    </ul>
  )
}

function teaser(id: SectionId, variant: SectionVariant): ReactNode {
  const n = LIMIT[variant]
  switch (id) {
    case "about": {
      const sv = aboutPage.shortVersion
      return (
        <>
          <Lede value={sv.intro} variant={variant} />
          {variant !== "panel" && (
            <ol aria-label={aboutPage.headings.line} className={`m-0 mt-5 flex list-none flex-wrap gap-y-1 p-0 font-mono text-[12px] leading-[1.5] tracking-[0.02em] ${INK2}`}>
              {aboutPage.line.chapters.map((c, i) => (
                <li key={c.id} className={c.current ? "text-[var(--sg-ink)]" : undefined}>
                  {i > 0 && <span aria-hidden="true" className="px-1.5">→</span>}
                  {c.city}
                </li>
              ))}
            </ol>
          )}
        </>
      )
    }
    case "projects": {
      const rows = projects
        .filter((p) => p.stats[0] && !isPlaceholder(p.stats[0].value))
        .slice(0, n)
        .map((p) => ({ key: p.slug, title: p.name, meta: variant === "home" ? p.tagline : undefined, metric: p.stats[0]?.value, metricLabel: p.stats[0]?.label }))
      return <Stops rows={rows} />
    }
    case "experience": {
      const rows = [...experience]
        .sort((a, b) => Number(Boolean(b.current)) - Number(Boolean(a.current)))
        .slice(0, n)
        .map((e) => ({ key: `${e.org}-${e.role}`, title: `${e.role} · ${e.org}`, meta: `${e.start} – ${e.end}`, metric: e.metric, metricLabel: e.metricLabel }))
      return <Stops rows={rows} />
    }
    case "interests":
      return (
        <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
          {shortVersion.offClock.map((t) => (
            <li key={t} className={`border ${RULE} px-3 py-1.5 font-mono text-[12px] uppercase tracking-[0.06em]`}>{t}</li>
          ))}
        </ul>
      )
    case "life":
      return <Lede value={lifePage.cooking.intro} variant={variant} />
    case "say-hi":
      return (
        <>
          <Lede value={sayHiPage.lookingFor} variant={variant} />
          <div className="mt-4">
            <LinkList links={variant === "panel" ? sayHiPage.links.slice(0, n) : sayHiPage.links} />
          </div>
        </>
      )
  }
}

export function SectionBody({ id, variant }: { id: SectionId; variant: SectionVariant }) {
  const s = SECTIONS.find((x) => x.id === id)
  const label = s?.label ?? id
  const hid = `${id}-${variant}-h`
  const head = (
    <header className={variant === "home" ? "col-span-12 mb-6 md:col-span-4 md:mb-0" : "mb-5"}>
      <div className="flex items-center gap-3">
        {s && <RouteBullet letter={s.bullet} color={s.accent} size={variant === "panel" ? 24 : 28} />}
        <h2 id={hid} className={`m-0 font-medium leading-[1.15] tracking-[-0.01em] ${variant === "panel" ? "text-[20px]" : "text-[22px] md:text-[26px]"}`}>
          {label}
        </h2>
      </div>
      {s?.sub && <p className={`${LABEL} m-0 mt-2.5`}>{s.sub}</p>}
    </header>
  )
  const body = (
    <div className={variant === "home" ? "col-span-12 min-w-0 md:col-span-8" : "min-w-0"}>
      {teaser(id, variant)}
      <p className="m-0 mt-6">
        <a
          href={`/${id}`}
          className="group inline-flex min-h-11 items-center gap-2 font-mono text-[13px] uppercase tracking-[0.06em] text-[var(--sg-ink)] underline decoration-[rgba(255,255,255,0.28)] underline-offset-[6px] hover:decoration-[var(--sg-ink)] md:min-h-0"
        >
          {label} page
          <span aria-hidden="true" className={`${INK2} group-hover:text-[var(--sg-ink)]`}>→</span>
        </a>
      </p>
    </div>
  )

  if (variant === "home") {
    return (
      <section
        id={id}
        aria-labelledby={hid}
        data-variant="home"
        className={`mx-auto grid w-full max-w-[1100px] scroll-mt-20 grid-cols-12 gap-x-6 border-t ${RULE} px-4 pb-14 pt-6 text-[var(--sg-ink)] sm:px-6 md:pb-20`}
      >
        {head}
        {body}
      </section>
    )
  }
  if (variant === "page") {
    return (
      <section aria-labelledby={hid} data-variant="page" data-row={`teaser-${id}`} className={`border ${RULE} p-5 text-[var(--sg-ink)] md:p-6`}>
        {head}
        {body}
      </section>
    )
  }
  return (
    <section aria-labelledby={hid} data-variant="panel" className="w-full max-w-[440px] text-[var(--sg-ink)]">
      {head}
      {body}
    </section>
  )
}
