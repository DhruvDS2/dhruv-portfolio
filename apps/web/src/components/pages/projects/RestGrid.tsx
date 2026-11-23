import Link from "next/link"
import type { ProjectCategory, ProjectStatus } from "@/content/types"
import { CategoryFilter, type FilterLine } from "./CategoryFilter"
import type { CategoryMeta, RestProject } from "@/content/types"
import { ChipList, LineTag } from "./parts"

// Each card hides itself while another line's radio (CategoryFilter, ids from lineInputId) is
// checked: CSS :has() on the `group/f` wrapper, no JS. Literal class strings so Tailwind sees them.
const HIDE_UNLESS: Record<ProjectCategory, string> = {
  agents: "group-has-[#line-ml-research:checked]/f:hidden group-has-[#line-infra:checked]/f:hidden group-has-[#line-product:checked]/f:hidden group-has-[#line-graphics:checked]/f:hidden group-has-[#line-hackathon:checked]/f:hidden",
  "ml-research": "group-has-[#line-agents:checked]/f:hidden group-has-[#line-infra:checked]/f:hidden group-has-[#line-product:checked]/f:hidden group-has-[#line-graphics:checked]/f:hidden group-has-[#line-hackathon:checked]/f:hidden",
  infra: "group-has-[#line-agents:checked]/f:hidden group-has-[#line-ml-research:checked]/f:hidden group-has-[#line-product:checked]/f:hidden group-has-[#line-graphics:checked]/f:hidden group-has-[#line-hackathon:checked]/f:hidden",
  product: "group-has-[#line-agents:checked]/f:hidden group-has-[#line-ml-research:checked]/f:hidden group-has-[#line-infra:checked]/f:hidden group-has-[#line-graphics:checked]/f:hidden group-has-[#line-hackathon:checked]/f:hidden",
  graphics: "group-has-[#line-agents:checked]/f:hidden group-has-[#line-ml-research:checked]/f:hidden group-has-[#line-infra:checked]/f:hidden group-has-[#line-product:checked]/f:hidden group-has-[#line-hackathon:checked]/f:hidden",
  hackathon: "group-has-[#line-agents:checked]/f:hidden group-has-[#line-ml-research:checked]/f:hidden group-has-[#line-infra:checked]/f:hidden group-has-[#line-product:checked]/f:hidden group-has-[#line-graphics:checked]/f:hidden",
}

// The whole card is the link (stretched ::after); the focus ring goes around the card.
export const CARD_LINK =
  "text-inherit no-underline after:absolute after:inset-0 after:content-[''] focus-visible:outline-none focus-visible:after:outline focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-[var(--sg-ink)]"

/** "And the rest": compact cards + the subway-line category filter (only lines that have cards). */
export function RestGrid({ rest, categories, allLabel, legend, units, statusLabels }: {
  rest: RestProject[]
  categories: CategoryMeta[]
  allLabel: string
  legend: string
  units: { one: string; other: string }
  statusLabels: Readonly<Record<ProjectStatus, string>>
}) {
  const lines: FilterLine[] = categories
    .map((c) => ({ id: c.id, label: c.label, bullet: c.bullet, color: c.color, count: rest.filter((r) => r.category.id === c.id).length }))
    .filter((l) => l.count > 0)

  return (
    <CategoryFilter lines={lines} allLabel={allLabel} legend={legend} units={units} total={rest.length}>
      <ul className="m-0 mt-6 grid list-none grid-cols-1 gap-4 p-0 sm:grid-cols-2 lg:grid-cols-3">
        {rest.map(({ project: p, tags, category }) => (
          <li
            key={p.slug}
            data-cat={category.id}
            className={`group/card relative flex flex-col gap-4 border border-[rgb(var(--sg-line-rgb)/0.16)] bg-[rgb(var(--sg-line-rgb)/0.015)] p-5 transition-colors duration-150 hover:border-[rgb(var(--sg-line-rgb)/0.4)] ${HIDE_UNLESS[category.id]}`}
          >
            <LineTag category={category} extra={[p.year, statusLabels[p.status]]} size={20} />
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
