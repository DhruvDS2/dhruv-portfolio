import type { ReactNode } from "react"
import { isPlaceholder, PLACEHOLDER } from "@/content/pages"
import type { Link, Photo } from "@/content/types"

// Shared building blocks for the section pages (Lane PA; Lane PB may reuse them). Server-only,
// no hooks. Grayscale + hairlines (DESIGN.md §1–3); color appears only where a caller passes a
// route color. References: docs/INSPIRATION.md → "PA: section pages".

/** Hairline used by every row and cell (DESIGN.md --layer-line, 0.16). */
export const RULE = "border-[rgb(var(--sg-line-rgb)/0.16)]"
/** Secondary ink, 5.3:1 on --sg-bg. */
export const INK2 = "text-[var(--sg-ink-2)]"
/** Mono label: JetBrains Mono, 11px minimum (DESIGN.md §3), tracked caps. */
export const LABEL = "font-mono text-[11px] uppercase leading-[1.4] tracking-[0.08em] text-[var(--sg-ink-2)]"

const pad2 = (n: number) => String(n).padStart(2, "0")

/**
 * Text that may still be a placeholder. Any "[…]" value renders the literal "[PLACEHOLDER]" in
 * mono + secondary ink (never invented text, RULES 1/4). `data-placeholder` lets a test count them.
 */
export function Txt({ value }: { value: string }) {
  if (!isPlaceholder(value)) return <>{value}</>
  return (
    <span data-placeholder="" className="font-mono tracking-[0.02em] text-[var(--sg-ink-2)] [font-size:min(1em,15px)]">
      {PLACEHOLDER}
    </span>
  )
}

/**
 * A photo slot. Real photos render as <img> with their alt text; a src-less photo renders a dashed
 * frame (the diagram's dashed-connector line) with "[PLACEHOLDER]", never a stock or fake image.
 */
export function PhotoFrame({ photo, label, className = "", sizes = "aspect-[4/3]" }: {
  photo: Photo; label: string; className?: string; sizes?: string;
}) {
  if (photo.src) {
    return (
      <figure className={`m-0 ${className}`}>
        {/* Plain <img>: static /public photos, no image loader configured. */}
        <img src={photo.src} alt={photo.alt} className={`block w-full object-cover ${sizes}`} loading="lazy" />
        {photo.caption && !isPlaceholder(photo.caption) && (
          <figcaption className={`mt-2 ${LABEL} normal-case tracking-[0.02em]`}>{photo.caption}</figcaption>
        )}
      </figure>
    )
  }
  return (
    <div
      role="img"
      aria-label={`${label}: ${PLACEHOLDER}`}
      data-placeholder=""
      className={`flex flex-col items-center justify-center gap-1 border border-dashed border-[rgb(var(--sg-line-rgb)/0.22)] p-2 text-center ${sizes} ${className}`}
    >
      <span aria-hidden="true" className={LABEL}>{label}</span>
      <span aria-hidden="true" className={`${LABEL} normal-case tracking-[0.02em]`}>{PLACEHOLDER}</span>
    </div>
  )
}

/**
 * One top-level page row: a hairline on top, a mono index + h2 on the left (3 of 12 columns),
 * content on the right (9 of 12). Stacks under 768px. `data-row` is the hook for the station-dive
 * stagger (TRANSITIONS-RUN A: rows stagger 70ms apart). Pages start at h2: S3's sign owns the h1.
 * Pattern: numbered ruled rows (details.so: Simon Holm) + bordered cells (Dhruv's saved Telkom-OT).
 */
export function Row({ id, index, heading, children, aside }: {
  id: string; index: number; heading: string; children: ReactNode; aside?: ReactNode;
}) {
  const hid = `${id}-h`
  return (
    <section
      id={id}
      data-row={id}
      aria-labelledby={hid}
      className={`grid scroll-mt-24 grid-cols-12 gap-x-6 border-t ${RULE} pt-5`}
    >
      <header className="col-span-12 mb-6 md:col-span-3 md:mb-0">
        <p aria-hidden="true" className={LABEL}>{pad2(index)}</p>
        <h2 id={hid} className="m-0 mt-2 text-[20px] font-medium leading-[1.2] tracking-[-0.01em] text-[var(--sg-ink)] md:text-[22px]">
          {heading}
        </h2>
        {aside}
      </header>
      <div className="col-span-12 min-w-0 md:col-span-9">{children}</div>
    </section>
  )
}

/**
 * The page's rows, handed straight to S3's shell. The (sections) layout already gives the 1100px
 * column, the 12-column grid, the 16px phone gutter and the row gap (`[data-shell="content"]`), so
 * this is a fragment: each <Row> becomes a direct grid row, which is what the FOLD stagger
 * (`[data-shell="content"] > *`) animates. `label` is kept for callers; it is not rendered.
 */
export function PageBody({ children }: { children: ReactNode; label?: string }) {
  return <>{children}</>
}

/** "github.com/DhruvDS2" from "https://github.com/DhruvDS2"; the address from a mailto: link. */
export function displayHref(href: string): string {
  if (href.startsWith("mailto:")) return href.slice("mailto:".length)
  return href.replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/$/, "")
}

/** A compact row of links (mono caps, ↗ for external). Placeholder links render as text, not <a>. */
export function LinkList({ links }: { links: Link[] }) {
  return (
    <ul className="m-0 flex list-none flex-wrap gap-x-6 gap-y-3 p-0">
      {links.map((l) => (
        <li key={l.label + l.href}>
          {isPlaceholder(l) ? (
            <span className="text-[15px]"><Txt value={l.label} /></span>
          ) : (
            <a
              href={l.href}
              className="group inline-flex min-h-11 items-center gap-1.5 font-mono text-[13px] uppercase tracking-[0.06em] text-[var(--sg-ink)] underline decoration-[rgb(var(--sg-line-rgb)/0.28)] decoration-1 underline-offset-[6px] hover:decoration-[var(--sg-ink)] md:min-h-0"
            >
              {l.label}
              <span aria-hidden="true" className={`${INK2} group-hover:text-[var(--sg-ink)]`}>
                {l.href.startsWith("mailto:") ? "→" : "↗"}
              </span>
            </a>
          )}
        </li>
      ))}
    </ul>
  )
}

/** A label → value pair list (details.so: Corentin Bernadou's label-over-list blocks), ruled like Telkom-OT cells. */
export function FactList({ rows }: { rows: { key: string; label: string; value: ReactNode }[] }) {
  return (
    <dl className="m-0">
      {rows.map((r) => (
        <div key={r.key} className={`grid grid-cols-1 gap-1 border-t ${RULE} py-3.5 first:border-t-0 first:pt-0 sm:grid-cols-[148px_1fr] sm:gap-6`}>
          <dt className={`${LABEL} sm:pt-[5px]`}>{r.label}</dt>
          <dd className="m-0 text-[17px] leading-[1.45] text-[var(--sg-ink)]">{r.value}</dd>
        </div>
      ))}
    </dl>
  )
}
