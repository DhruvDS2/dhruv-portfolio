import Link from "next/link"
import { PLACEHOLDER_LINK } from "@/content/pages"
import type { FeaturedProject } from "@/content/types"
import { CARD_LINK } from "./RestGrid"
import { BigMetric, ChipList, ContentLink, LineTag, MediaFrame } from "./parts"

/**
 * A big "platform" card: demo frame | line tag, name, one huge metric, one-liner, route, stack,
 * links. The 3px top edge is the category's route color (the platform edge of its line).
 * References: Framer features grid (bordered cell, quiet hover), Roboto Studio (corner ticks).
 */
export function FeaturedCard({ item, demoLabel, statusLabel }: { item: FeaturedProject; demoLabel: string; statusLabel: string }) {
  const { project: p, demo, metric, category } = item
  return (
    <li className="group/card relative grid grid-cols-1 border border-[rgb(var(--sg-line-rgb)/0.16)] bg-[rgb(var(--sg-line-rgb)/0.015)] transition-colors duration-150 hover:border-[rgb(var(--sg-line-rgb)/0.4)] lg:grid-cols-12">
      <span aria-hidden="true" className="absolute inset-x-0 -top-px h-[3px]" style={{ background: category.color }} />
      <div className="p-4 md:p-6 lg:col-span-7 lg:pr-3">
        {/* lg+: the frame fills the card's height next to the text column (no dead space under it). */}
        <MediaFrame media={demo} ratio="16/10" label={demoLabel} className="lg:aspect-auto lg:h-full lg:min-h-[320px]" />
      </div>
      <div className="flex flex-col gap-5 px-4 pb-6 md:px-6 lg:col-span-5 lg:py-7 lg:pl-5">
        <LineTag category={category} extra={[p.year, statusLabel]} />
        <h3 className="m-0 text-[28px] font-bold leading-[1.05] tracking-[-0.025em] md:text-[34px]">
          <Link href={`/projects/${p.slug}`} className={CARD_LINK}>
            {p.name}
            <span aria-hidden="true" className="inline-block pl-2 text-[var(--sg-ink-2)] transition-transform duration-150 group-hover/card:translate-x-1">→</span>
          </Link>
        </h3>
        <BigMetric stat={metric} size="xl" />
        <p className="m-0 text-[17px] leading-[1.45] text-[var(--sg-ink)]">{p.tagline}</p>
        {p.route && (
          <p className="m-0 flex items-center gap-3 font-mono text-[12px] font-medium tracking-[0.08em] text-[var(--sg-ink)]">
            {p.route[0]}
            <span aria-hidden="true" className="h-0 w-12 border-t border-dashed border-[var(--sg-ink-2)]" />
            {p.route[1]}
          </p>
        )}
        <ChipList items={p.stack} />
        <p className="relative z-10 m-0 mt-auto flex flex-wrap gap-x-5 gap-y-2 font-mono text-[13px]">
          {p.links.length > 0
            ? p.links.map((l) => <ContentLink key={l.href} link={l} />)
            : <ContentLink link={PLACEHOLDER_LINK} />}
        </p>
      </div>
    </li>
  )
}
