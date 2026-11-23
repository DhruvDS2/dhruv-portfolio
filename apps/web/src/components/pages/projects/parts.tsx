import type { ReactNode } from "react"
import { RouteBullet } from "@dhruv/ui"
import type { Link } from "@/content/types"
import { DemoVideo } from "./DemoVideo"
import { isPlaceholder, PLACEHOLDER } from "@/content/pages"
import type { CategoryMeta, Photo, Stat } from "@/content/types"

/*
 * Shared, server-only pieces for the PB pages (/projects, /projects/[slug], /experience,
 * /interests). Night-diagram look (DESIGN.md §1): 1px lines, mono labels, grayscale; the only
 * color is a route bullet or a section's line. Candidates for @dhruv/ui once the pages settle
 * (RULES 12; handoff in the PB report).
 * References (details.so, logged in docs/INSPIRATION.md): Framer features grid (bordered cells,
 * label + arrow), Roboto Studio case study (corner ticks, numbered 1:3 rows).
 */

/**
 * The page's rows, handed straight to the shell. The (sections) layout already gives the 1100px
 * column, the 12-column grid, the gutters and the row gap (`[data-shell="content"]`), so this is a
 * fragment: each child becomes a direct grid row, which is what the FOLD stagger
 * (`[data-shell="content"] > *`) animates. A wrapper here doubled the phone gutter (p2).
 */
export function PageGrid({ children }: { children: ReactNode }) {
  return <>{children}</>
}

/** Thin rule, then the row title (h2) and an optional mono note on the right. */
export function RowHeading({ id, children, note }: { id: string; children: ReactNode; note?: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-t border-[rgb(var(--sg-line-rgb)/0.18)] pt-4">
      <h2 id={id} className="m-0 text-[26px] font-bold leading-tight tracking-[-0.02em] md:text-[30px]">
        {children}
      </h2>
      {note != null && <p className="m-0 shrink-0 font-mono text-[12px] tracking-[0.06em] text-[var(--sg-ink-2)]">{note}</p>}
    </div>
  )
}

/** Renders a content string; a placeholder ("[PLACEHOLDER]") is shown as such, in dim mono. */
export function Ph({ text, className }: { text: string; className?: string }) {
  if (!isPlaceholder(text)) return <>{text}</>
  return (
    <span className={`font-mono text-[0.82em] font-normal tracking-normal text-[var(--sg-ink-2)] ${className ?? ""}`}>
      {text}
    </span>
  )
}

/** Mono meta line: "(4) AGENTS · 2026 · SHIPPED". The bullet is the category's MTA route bullet. */
export function LineTag({ category, extra, size = 22 }: { category: CategoryMeta; extra?: string[]; size?: number }) {
  return (
    <p className="m-0 flex items-center gap-2.5 font-mono text-[12px] uppercase tracking-[0.08em] text-[var(--sg-ink-2)]">
      <RouteBullet letter={category.bullet} color={category.color} size={size} />
      <span className="text-[var(--sg-ink)]">{category.label}</span>
      {extra?.map((x) => (
        <span key={x}>
          <span aria-hidden="true">· </span>
          {x}
        </span>
      ))}
    </p>
  )
}

/** Small corner ticks (diagram look). Decorative. */
function Ticks() {
  const tick = "pointer-events-none absolute h-2.5 w-2.5 border-[var(--sg-ink-2)]"
  return (
    <>
      <span aria-hidden="true" className={`${tick} -left-px -top-px border-l border-t`} />
      <span aria-hidden="true" className={`${tick} -right-px -top-px border-r border-t`} />
      <span aria-hidden="true" className={`${tick} -bottom-px -left-px border-b border-l`} />
      <span aria-hidden="true" className={`${tick} -bottom-px -right-px border-b border-r`} />
    </>
  )
}

const RATIO = { "16/9": "aspect-[16/9]", "16/10": "aspect-[16/10]", "4/3": "aspect-[4/3]" } as const

/**
 * Demo / photo slot. src: null → an empty frame with "[PLACEHOLDER]" (no fake media).
 * Videos are muted, looping, and only play when visible and motion is allowed (DemoVideo).
 */
export function MediaFrame({ media, ratio = "16/9", className, label }: {
  media: Photo; ratio?: keyof typeof RATIO; className?: string;
  /** What the empty slot is for ("Demo video", "Photo"): shown above [PLACEHOLDER]. */
  label?: string
}) {
  const frame = `relative ${RATIO[ratio]} w-full ${className ?? ""}`
  if (media.src == null) {
    return (
      <div
        role="img"
        aria-label={label ? `${label}: ${PLACEHOLDER}` : PLACEHOLDER}
        data-placeholder=""
        className={`${frame} flex flex-col items-center justify-center gap-1 border border-dashed border-[rgb(var(--sg-line-rgb)/0.2)] bg-[linear-gradient(rgb(var(--sg-line-rgb)/0.035)_1px,transparent_1px),linear-gradient(90deg,rgb(var(--sg-line-rgb)/0.035)_1px,transparent_1px)] bg-[size:24px_24px]`}
      >
        <Ticks />
        {label && <span aria-hidden="true" className="font-mono text-[11px] uppercase tracking-[0.08em] text-[var(--sg-ink-2)]">{label}</span>}
        <span aria-hidden="true"><Ph text={PLACEHOLDER} className="text-[12px]" /></span>
      </div>
    )
  }
  return (
    <figure className={`${frame} m-0 overflow-hidden border border-[rgb(var(--sg-line-rgb)/0.16)] bg-black`}>
      {media.kind === "video"
        ? <DemoVideo src={media.src} label={media.alt} />
        // eslint-disable-next-line @next/next/no-img-element -- static /public photo, no optimizer needed
        : <img src={media.src} alt={media.alt} className="h-full w-full object-cover" loading="lazy" />}
      {media.caption && !isPlaceholder(media.caption) && (
        <figcaption className="absolute bottom-0 left-0 bg-[var(--sg-bg)] px-2 py-1 font-mono text-[11px] text-[var(--sg-ink-2)]">
          {media.caption}
        </figcaption>
      )}
    </figure>
  )
}

const METRIC_SIZE = {
  xl: "text-[clamp(56px,8vw,104px)] leading-[0.9] tracking-[-0.05em]",
  lg: "text-[clamp(44px,5.5vw,72px)] leading-[0.92] tracking-[-0.045em]",
  md: "text-[clamp(32px,3.6vw,44px)] leading-[0.95] tracking-[-0.035em]",
} as const

/** One true number, big (DESIGN.md §1.4). A placeholder value stays small: no fake emphasis. */
export function BigMetric({ stat, size = "lg", align = "left" }: {
  stat: Stat; size?: keyof typeof METRIC_SIZE; align?: "left" | "right"
}) {
  const ph = isPlaceholder(stat.value)
  return (
    <div className={align === "right" ? "lg:text-right" : undefined}>
      <p className={`m-0 font-bold ${ph ? "text-[20px]" : METRIC_SIZE[size]}`}>
        <Ph text={stat.value} />
      </p>
      <p className="m-0 mt-2 font-mono text-[12px] uppercase tracking-[0.08em] text-[var(--sg-ink-2)]">
        <Ph text={stat.label} />
      </p>
    </div>
  )
}

/** Mono chip for a stack item or tag. */
export function Chip({ children }: { children: string }) {
  return (
    <li className="rounded-[3px] border border-[var(--sg-chip-line)] px-2 py-1 font-mono text-[12px] leading-none text-[var(--sg-ink)]">
      <Ph text={children} />
    </li>
  )
}

export function ChipList({ items, label }: { items: string[]; label?: string }) {
  return (
    <ul aria-label={label} className="m-0 flex list-none flex-wrap gap-1.5 p-0">
      {items.map((s, i) => <Chip key={`${s}-${i}`}>{s}</Chip>)}
    </ul>
  )
}

/** A content link, or "[PLACEHOLDER]" as plain text when the href isn't known. */
export function ContentLink({ link, className }: { link: Link; className?: string }) {
  if (isPlaceholder(link)) return <Ph text={PLACEHOLDER} />
  const external = /^https?:\/\//.test(link.href)
  return (
    <a href={link.href} className={className ?? "underline decoration-[rgb(var(--sg-line-rgb)/0.4)] underline-offset-4 hover:decoration-[var(--sg-ink)]"}>
      {link.label}
      {external && <span aria-hidden="true"> ↗</span>}
    </a>
  )
}
