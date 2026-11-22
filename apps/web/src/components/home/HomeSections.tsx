import Link from "next/link"
import { RouteBullet } from "@dhruv/ui"
import { SectionBody } from "@/components/section-body"
import { SECTIONS } from "@/lib/sections"
import { UI_COPY } from "@/components/hero/uiCopy"

/**
 * The plain-HTML front door below the hero (RULES 11): every section in ZONES nav order (About
 * first), rendered from content/ through <SectionBody variant="home"> (Lane PA fills the bodies),
 * so it works with no WebGL, for screen readers and for people who just scroll. Server component.
 *
 * Each stop is a ruled row (details.so: Martín Briceno's numbered menu rows, The Creative Website
 * Manual's mono sub-labels): a dim mono stop number, the route bullet, the place, then the body and
 * a link to the full page. The body keeps its `#id` anchor, so "/#projects" still lands here.
 */
export function HomeSections() {
  return (
    <div className="sg-home pointer-events-auto relative bg-[var(--sg-bg)] px-4 pb-24 pt-14 md:px-20 md:pt-20">
      <ol className="sg-index max-w-[1100px]">
        {SECTIONS.map((s, i) => (
          <li key={s.id} className="sg-index__stop">
            <p className="sg-index__sign">
              <span className="sg-index__num" aria-hidden="true">{String(i + 1).padStart(2, "0")}</span>
              <RouteBullet letter={s.bullet} color={s.accent} size={22} />
              <span>{s.sub}</span>
            </p>
            <SectionBody id={s.id} variant="home" />
            <Link href={s.href} className="sg-index__open">
              {UI_COPY.openPage(s.label)}
              <span aria-hidden="true">→</span>
            </Link>
          </li>
        ))}
      </ol>
    </div>
  )
}
