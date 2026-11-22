import type { CSSProperties, ReactNode } from "react"
import { RouteBullet } from "@dhruv/ui"
import type { ProjectCategory } from "@/content/types"

/*
 * Category filter for "And the rest", styled as subway lines: a route bullet + the line's name,
 * and the chosen line underlined in its route color. Server component, no JS (PAGES-RUN §C: the
 * filter must work without JS).
 *
 * How it filters: a native radio group. Each line is a <label> around a visually hidden
 * <input type="radio"> whose id is lineInputId(category), "All lines" is checked by default, and
 * every card in RestGrid hides itself while another line's radio is checked (a Tailwind
 * group-has variant on the `group/f` wrapper, i.e. CSS :has()). So it
 * works the same with JS off, before hydration and after it. Keyboard: Tab into the group,
 * arrow keys move between lines (native radio behavior); the focus ring sits on the label.
 * Replaces the earlier client island, whose buttons stayed disabled without JS (p2).
 */

export interface FilterLine { id: ProjectCategory; label: string; bullet: string; color: string; count: number }

/** id of a line's radio input. RestGrid's hide classes are written against these ids. */
export const lineInputId = (id: ProjectCategory | "all") => `line-${id}`

const GROUP_NAME = "projects-line"

export function CategoryFilter({ lines, allLabel, legend, units, total, children }: {
  lines: FilterLine[]
  allLabel: string
  /** Visually hidden legend, e.g. "Filter by line". */
  legend: string
  /** Screen-reader noun after each count: { one: "project", other: "projects" }. */
  units: { one: string; other: string }
  total: number
  children: ReactNode
}) {
  return (
    <div className="group/f">
      <fieldset className="m-0 mt-6 min-w-0 border-0 p-0">
        <legend className="sr-only">{legend}</legend>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-1">
          <LineOption id="all" label={allLabel} count={total} units={units} defaultChecked />
          {lines.map((l) => (
            <LineOption key={l.id} id={l.id} label={l.label} count={l.count} units={units} bullet={l} />
          ))}
        </div>
      </fieldset>
      {children}
    </div>
  )
}

function LineOption({ id, label, count, units, bullet, defaultChecked }: {
  id: ProjectCategory | "all"
  label: string
  count: number
  units: { one: string; other: string }
  bullet?: { bullet: string; color: string }
  defaultChecked?: boolean
}) {
  const vars = { "--line": bullet?.color ?? "var(--sg-ink)" } as CSSProperties
  return (
    <label
      style={vars}
      className="relative inline-flex min-h-11 cursor-pointer items-center gap-2 text-[14px] font-medium leading-none text-[var(--sg-ink-2)] outline-offset-4 hover:text-[var(--sg-ink)] has-[:checked]:text-[var(--sg-ink)] has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-[var(--sg-ink)]"
    >
      <input
        type="radio"
        name={GROUP_NAME}
        id={lineInputId(id)}
        value={id}
        defaultChecked={defaultChecked}
        className="peer sr-only"
      />
      {bullet && <RouteBullet letter={bullet.bullet} color={bullet.color} size={22} />}
      <span className="underline decoration-transparent decoration-[3px] underline-offset-[7px] peer-checked:decoration-[var(--line)]">
        {label}
      </span>
      <span className="font-mono text-[12px] text-[var(--sg-ink-2)]">
        {count}
        <span className="sr-only"> {count === 1 ? units.one : units.other}</span>
      </span>
    </label>
  )
}
