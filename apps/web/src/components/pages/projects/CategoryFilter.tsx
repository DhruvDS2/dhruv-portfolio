"use client"

import { useState, useSyncExternalStore, type CSSProperties, type ReactNode } from "react"
import { RouteBullet } from "@dhruv/ui"
import type { ProjectCategory } from "@/content/types"

/*
 * Category filter for "And the rest", styled as subway lines (route bullet + label; the pressed
 * line gets an underline in its route color). Small client island (RULES 14).
 *
 * How it filters: it only sets `data-filter` on its wrapper (`group/f`). The server-rendered
 * cards hide themselves with `group-data-[filter=<other>]/f:hidden` (see RestGrid). So:
 * - without JS, `data-filter="all"` is in the HTML and every project shows; the buttons stay
 *   `disabled` (they can't do anything without JS) until hydration;
 * - with JS, a click toggles one line; clicking it again (or "All lines") shows everything.
 */

export interface FilterLine { id: ProjectCategory; label: string; bullet: string; color: string; count: number }
type Active = ProjectCategory | "all"

const noSubscribe = () => () => {}

export function CategoryFilter({ lines, allLabel, total, labelledBy, children }: {
  lines: FilterLine[]
  allLabel: string
  total: number
  /** id of the row heading that names this group */
  labelledBy: string
  children: ReactNode
}) {
  const [active, setActive] = useState<Active>("all")
  // false on the server and during hydration, true once this island is live.
  const live = useSyncExternalStore(noSubscribe, () => true, () => false)

  return (
    <div className="group/f" data-filter={active}>
      <div role="group" aria-labelledby={labelledBy} className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-1">
        <LineButton pressed={active === "all"} disabled={!live} onPress={() => setActive("all")} label={allLabel} count={total} />
        {lines.map((l) => (
          <LineButton
            key={l.id}
            pressed={active === l.id}
            disabled={!live}
            onPress={() => setActive((a) => (a === l.id ? "all" : l.id))}
            label={l.label}
            count={l.count}
            bullet={l}
          />
        ))}
      </div>
      {children}
    </div>
  )
}

function LineButton({ pressed, disabled, onPress, label, count, bullet }: {
  pressed: boolean
  disabled: boolean
  onPress: () => void
  label: string
  count: number
  bullet?: { bullet: string; color: string }
}) {
  const vars = { "--line": bullet?.color ?? "var(--sg-ink)" } as CSSProperties
  return (
    <button
      type="button"
      aria-pressed={pressed}
      disabled={disabled}
      onClick={onPress}
      style={vars}
      className="group/b inline-flex min-h-11 cursor-pointer items-center gap-2 border-0 bg-transparent p-0 text-[14px] font-medium leading-none text-[var(--sg-ink-2)] hover:text-[var(--sg-ink)] disabled:cursor-default aria-pressed:text-[var(--sg-ink)]"
    >
      {bullet && <RouteBullet letter={bullet.bullet} color={bullet.color} size={22} />}
      <span className="underline decoration-transparent decoration-[3px] underline-offset-[7px] group-aria-pressed/b:decoration-[var(--line)]">
        {label}
      </span>
      <span className="font-mono text-[12px] text-[var(--sg-ink-2)]">{count}</span>
    </button>
  )
}
