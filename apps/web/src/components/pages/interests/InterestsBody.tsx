import type { CSSProperties } from "react"
import { RouteBullet } from "@dhruv/ui"
import { SECTIONS } from "@/lib/sections"
import { isPlaceholder, pageLabels } from "@/content/pages"
import { MediaFrame, PageGrid, Ph, RowHeading } from "../projects/parts"
import type { InterestTile, InterestsPage, NycSpot } from "@/content/types"

/**
 * /interests (79 St): four tiles, then "My NYC line", a strip map of favorite spots drawn in
 * the Interests route color (the 1/2/3 red, DESIGN.md section accents). Each stop with known
 * coordinates links into the 3D map with `/?cam=<lon>,<lat>,<zoom>` (packages/city
 * useDevParams); without coordinates it stays "[PLACEHOLDER]" with no link.
 * Server component, no client JS. Horizontal strip on md+, vertical on phones.
 */
const SECTION = SECTIONS.find((s) => s.id === "interests")
const ACCENT = SECTION?.accent ?? "#D82233"
const BULLET = SECTION?.bullet ?? "I"
/** Map zoom for a spot deep link (`?cam` clamps to 0.25–6; 3 = the harness's close-up). */
const CAM_ZOOM = 3

export function InterestsBody({ page }: { page: InterestsPage }) {
  const h = page.headings
  const line = page.nycLine
  return (
    <PageGrid>
      <section data-row aria-labelledby="int-tiles" className="col-span-12">
        <RowHeading id="int-tiles">{h.tiles}</RowHeading>
        <ul className="m-0 mt-8 grid list-none grid-cols-1 gap-5 p-0 md:grid-cols-2">
          {page.tiles.map((t, i) => <Tile key={t.id} tile={t} n={i + 1} />)}
        </ul>
      </section>

      <section data-row aria-labelledby="int-line" className="col-span-12" style={{ "--line": ACCENT } as CSSProperties}>
        <RowHeading id="int-line">
          <span className="inline-flex items-center gap-3">
            <RouteBullet letter={BULLET} color={ACCENT} size={30} />
            {h.nycLine}
          </span>
        </RowHeading>
        <p className="m-0 mt-4 max-w-[60ch] text-[17px] leading-[1.55]"><Ph text={line.intro} /></p>
        <ol
          className="m-0 mt-10 grid list-none grid-cols-1 p-0 md:[grid-template-columns:repeat(var(--stops),minmax(0,1fr))]"
          style={{ "--stops": line.stops.length } as CSSProperties}
        >
          {line.stops.map((s, i) => (
            <Spot key={s.id} spot={s} first={i === 0} last={i === line.stops.length - 1} />
          ))}
        </ol>
      </section>
    </PageGrid>
  )
}

function Tile({ tile: t, n }: { tile: InterestTile; n: number }) {
  const id = `int-${t.id}`
  return (
    <li className="flex flex-col gap-4 border border-[rgb(var(--sg-line-rgb)/0.16)] bg-[rgb(var(--sg-line-rgb)/0.015)] p-4 md:p-5">
      <MediaFrame media={t.photo} ratio="16/9" label={pageLabels.interests.photo} />
      <div>
        <p aria-hidden="true" className="m-0 font-mono text-[12px] text-[var(--sg-ink-2)]">{String(n).padStart(2, "0")}</p>
        <h3 id={id} className="m-0 mt-1 text-[24px] font-bold leading-tight tracking-[-0.02em]">{t.title}</h3>
      </div>
      <p className="m-0 text-[16px] leading-[1.55]"><Ph text={t.summary} /></p>
      {t.facts.length > 0 && (
        <dl className="m-0 grid grid-cols-2 gap-x-4 gap-y-3 border-t border-[rgb(var(--sg-line-rgb)/0.12)] pt-3">
          {t.facts.map((f) => (
            <div key={f.label}>
              <dt className="font-mono text-[11px] uppercase tracking-[0.08em] text-[var(--sg-ink-2)]">{f.label}</dt>
              <dd className="m-0 mt-1 text-[15px]"><Ph text={f.value} /></dd>
            </div>
          ))}
        </dl>
      )}
      {t.list.length > 0 && (
        <ol className="m-0 flex list-none flex-col gap-2 border-t border-[rgb(var(--sg-line-rgb)/0.12)] p-0 pt-3">
          {t.list.map((it, i) => (
            <li key={i} className="text-[15px] leading-snug">
              <span className="font-bold"><Ph text={it.title} /></span>
              {it.by && <span className="text-[var(--sg-ink-2)]"> · <Ph text={it.by} /></span>}
              {it.note && <span className="block text-[var(--sg-ink)]"><Ph text={it.note} /></span>}
            </li>
          ))}
        </ol>
      )}
    </li>
  )
}

/** One stop on the strip map. Phones: vertical line on the left. md+: horizontal line, names centered under the dots. */
function Spot({ spot: s, first, last }: { spot: NycSpot; first: boolean; last: boolean }) {
  const v: CSSProperties = { top: first ? 14 : 0, ...(last ? { height: 14 } : { bottom: 0 }) }
  const hz: CSSProperties = { left: first ? "50%" : 0, right: last ? "50%" : 0 }
  const href = s.coords && !isPlaceholder(s.name) ? `/?cam=${s.coords.lon},${s.coords.lat},${CAM_ZOOM}` : null
  return (
    <li className="relative grid grid-cols-[28px_1fr] gap-x-3 md:flex md:flex-col md:items-center md:gap-x-0 md:text-center">
      {!(first && last) && (
        <>
          <span aria-hidden="true" className="absolute left-[14px] w-[5px] -translate-x-1/2 bg-[var(--line)] md:hidden" style={v} />
          <span aria-hidden="true" className="absolute top-[14px] hidden h-[5px] -translate-y-1/2 bg-[var(--line)] md:block" style={hz} />
        </>
      )}
      <span aria-hidden="true" className="relative mt-[5px] h-[18px] w-[18px] justify-self-center rounded-full border-[3px] border-[var(--sg-bg)] bg-[var(--sg-ink)]" />
      <div className={`flex flex-col gap-1 md:px-1.5 md:pt-4 ${last ? "" : "pb-8 md:pb-0"}`}>
        <p className="m-0 font-mono text-[11px] uppercase tracking-[0.08em] text-[var(--sg-ink-2)]">{s.kind}</p>
        <p className="m-0 text-[15px] font-bold leading-snug">
          {href
            ? (
              // A full page load on purpose: the map reads ?cam once, when it mounts.
              <a href={href} className="underline decoration-[rgb(var(--sg-line-rgb)/0.4)] underline-offset-4 hover:decoration-[var(--sg-ink)]">
                {s.name}<span className="sr-only">, {pageLabels.interests.onMap}</span>
              </a>
            )
            : <Ph text={s.name} />}
        </p>
        <p className="m-0 text-[15px] leading-snug text-[var(--sg-ink)]"><Ph text={s.note} /></p>
        {href && (
          <p aria-hidden="true" className="m-0 font-mono text-[11px] uppercase tracking-[0.08em] text-[var(--sg-ink-2)]">
            {pageLabels.interests.onMap} →
          </p>
        )}
      </div>
    </li>
  )
}
