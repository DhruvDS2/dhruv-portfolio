import Link from "next/link"
import type { ProjectCategory } from "@/content/types"
import { CategoryFilter, type FilterLine } from "./CategoryFilter"
import type { CategoryMeta, RestProject } from "@/content/types"
import { ChipList, LineTag } from "./parts"

// Each card hides itself when the filter (CategoryFilter's `data-filter`) names another line.
// Literal class strings so Tailwind can see them.
const HIDE_UNLESS: Record<ProjectCategory, string> = {
  agents: "group-data-[filter=ml-research]/f:hidden group-data-[filter=infra]/f:hidden group-data-[filter=product]/f:hidden group-data-[filter=graphics]/f:hidden group-data-[filter=hackathon]/f:hidden",
  "ml-research": "group-data-[filter=agents]/f:hidden group-data-[filter=infra]/f:hidden group-data-[filter=product]/f:hidden group-data-[filter=graphics]/f:hidden group-data-[filter=hackathon]/f:hidden",
  infra: "group-data-[filter=agents]/f:hidden group-data-[filter=ml-research]/f:hidden group-data-[filter=product]/f:hidden group-data-[filter=graphics]/f:hidden group-data-[filter=hackathon]/f:hidden",
  product: "group-data-[filter=agents]/f:hidden group-data-[filter=ml-research]/f:hidden group-data-[filter=infra]/f:hidden group-data-[filter=graphics]/f:hidden group-data-[filter=hackathon]/f:hidden",
  graphics: "group-data-[filter=agents]/f:hidden group-data-[filter=ml-research]/f:hidden group-data-[filter=infra]/f:hidden group-data-[filter=product]/f:hidden group-data-[filter=hackathon]/f:hidden",
  hackathon: "group-data-[filter=agents]/f:hidden group-data-[filter=ml-research]/f:hidden group-data-[filter=infra]/f:hidden group-data-[filter=product]/f:hidden group-data-[filter=graphics]/f:hidden",
}

// The whole card is the link (stretched ::after); the focus ring goes around the card.
export const CARD_LINK =
  "text-inherit no-underline after:absolute after:inset-0 after:content-[''] focus-visible:outline-none focus-visible:after:outline focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-[var(--sg-ink)]"

/** "And the rest": compact cards + the subway-line category filter (only lines that have cards). */
export function RestGrid({ rest, categories, allLabel, labelledBy }: {
  rest: RestProject[]
  categories: CategoryMeta[]
  allLabel: string
  labelledBy: string
}) {
  const lines: FilterLine[] = categories
    .map((c) => ({ id: c.id, label: c.label, bullet: c.bullet, color: c.color, count: rest.filter((r) => r.category.id === c.id).length }))
    .filter((l) => l.count > 0)

  return (
    <CategoryFilter lines={lines} allLabel={allLabel} total={rest.length} labelledBy={labelledBy}>
      <ul className="m-0 mt-6 grid list-none grid-cols-1 gap-4 p-0 sm:grid-cols-2 lg:grid-cols-3">
        {rest.map(({ project: p, tags, category }) => (
          <li
            key={p.slug}
            data-cat={category.id}
            className={`group/card relative flex flex-col gap-4 border border-white/[0.16] bg-white/[0.015] p-5 transition-colors duration-150 hover:border-white/[0.4] ${HIDE_UNLESS[category.id]}`}
          >
            <LineTag category={category} extra={[p.year, p.status]} size={20} />
            <h3 className="m-0 text-[21px] font-bold leading-tight tracking-[-0.015em]">
              <Link href={`/projects/${p.slug}`} className={CARD_LINK}>
                {p.name}
                <span aria-hidden="true" className="inline-block pl-1.5 text-[var(--sg-ink-2)] transition-transform duration-150 group-hover/card:translate-x-1">→</span>
              </Link>
            </h3>
            <p className="m-0 text-[15px] leading-[1.5] text-[var(--sg-ink)]">{p.tagline}</p>
            <div className="mt-auto pt-1">
              <ChipList items={tags} />
            </div>
          </li>
        ))}
      </ul>
    </CategoryFilter>
  )
}
