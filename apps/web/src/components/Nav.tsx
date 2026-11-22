"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { RouteBullet, SignageBand } from "@dhruv/ui"
import { profile } from "@/content/site"
import { SECTIONS } from "@/lib/sections"
import { UI_COPY } from "@/components/hero/uiCopy"

/**
 * The signage band (F1), now mounted ONCE in the root layout so it persists over the map across
 * routes. Links go to the section PAGES (decision #8) through next/link: a client navigation keeps
 * the persistent <CityStage> canvas alive. Desktop only: under 768px the phone nav is Lane S5's
 * <PhoneNav /> (decision #9), also mounted in the root layout.
 */
export function SiteNav() {
  const pathname = usePathname() ?? "/"
  const current = (href: string) =>
    pathname === href ? ("page" as const) : pathname.startsWith(`${href}/`) ? ("location" as const) : undefined

  return (
    <SignageBand
      className="fixed inset-x-0 top-0 z-50 max-md:hidden"
      innerClassName="flex items-center justify-between gap-6 px-6 pb-4 pt-3.5 lg:px-20"
    >
      <Link
        href="/"
        aria-current={pathname === "/" ? "page" : undefined}
        className="shrink-0 text-[17px] font-bold leading-none tracking-[-0.01em] text-[var(--sg-ink)] no-underline lg:text-[20px]"
      >
        {profile.name}
      </Link>
      <nav aria-label={UI_COPY.sectionsNav}>
        <ul className="m-0 flex list-none justify-end gap-3.5 p-0 lg:gap-[22px]">
          {SECTIONS.map((s) => (
            <li key={s.id}>
              <Link
                href={s.href}
                aria-current={current(s.href)}
                className="sg-route text-[13px] [--bullet-size:24px] lg:text-[14px] lg:[--bullet-size:28px]"
              >
                <RouteBullet letter={s.bullet} color={s.accent} />
                <span className="sg-route__label">{s.label}</span>
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </SignageBand>
  )
}

/**
 * Legacy call sites (/now, /uses, the v0.2 /projects/[slug]) still render <Nav />. The root
 * layout owns the one real nav now, so this renders nothing (no duplicate landmark).
 */
export function Nav() {
  return null
}
