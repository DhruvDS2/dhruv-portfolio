"use client"

import { usePathname } from "next/navigation"
import { RouteBullet, SignageBand } from "@dhruv/ui"
import { profile } from "@/content/site"
import { SECTIONS } from "@/lib/sections"
import { UI_COPY } from "@/content/site"
import { TravelLink } from "@/components/travel/TravelLink"
import { ThemeToggle } from "@/components/theme/ThemeToggle"

/**
 * The signage band (F1), now mounted ONCE in the root layout so it persists over the map across
 * routes. Links go to the section PAGES (decision #8) and every click is a subway trip (lane T4,
 * TravelLink → lib/travel.ts travelTo); without the live map they are plain next/link navigations,
 * which keep the persistent <CityStage> canvas alive. Desktop only: under 768px the phone nav is Lane S5's
 * <PhoneNav /> (decision #9), also mounted in the root layout. The light/dark toggle (lane C5) sits at
 * the right end, after the section links and outside the Sections landmark (it is not a destination).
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
      <TravelLink
        href="/"
        source="nav"
        aria-current={pathname === "/" ? "page" : undefined}
        className="shrink-0 text-[17px] font-bold leading-none tracking-[-0.01em] text-[var(--sg-ink)] no-underline lg:text-[20px]"
      >
        {profile.name}
      </TravelLink>
      {/* 768–1023px: tighter gaps so the six routes and the toggle fit on one line (lane C5). */}
      <div className="flex items-center gap-3 lg:gap-[22px]">
      <nav aria-label={UI_COPY.sectionsNav}>
        <ul className="m-0 flex list-none justify-end gap-2.5 p-0 lg:gap-[22px]">
          {SECTIONS.map((s) => (
            <li key={s.id}>
              <TravelLink
                href={s.href}
                source="nav"
                aria-current={current(s.href)}
                className="sg-route text-[13px] [--bullet-size:24px] lg:text-[14px] lg:[--bullet-size:28px]"
              >
                <RouteBullet letter={s.bullet} color={s.accent} />
                <span className="sg-route__label whitespace-nowrap">{s.label}</span>
              </TravelLink>
            </li>
          ))}
        </ul>
      </nav>
      <ThemeToggle />
      </div>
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
