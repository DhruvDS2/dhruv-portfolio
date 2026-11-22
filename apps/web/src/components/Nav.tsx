"use client"

import { useSyncExternalStore } from "react"
import { usePathname } from "next/navigation"
import { RouteBullet, SignageBand } from "@dhruv/ui"
import { profile } from "@/content/site"
import { SECTIONS } from "@/lib/sections"

// The URL hash is the focus state (CITY-BUILD.md E2). Fly-to and setFocus are Phase 2 (Lane E);
// this island only mirrors the hash into aria-current. Plain <a href="#id"> fires `hashchange`
// (next/link would use pushState, which doesn't), and popstate covers back/forward.
function subscribe(onChange: () => void) {
  window.addEventListener("hashchange", onChange)
  window.addEventListener("popstate", onChange)
  return () => {
    window.removeEventListener("hashchange", onChange)
    window.removeEventListener("popstate", onChange)
  }
}
const readHash = () => {
  const raw = window.location.hash.slice(1)
  try { return decodeURIComponent(raw) } catch { return raw } // malformed %-escapes must not crash the nav
}
const serverHash = () => ""

export function Nav() {
  const hash = useSyncExternalStore(subscribe, readHash, serverHash)
  const onHome = usePathname() === "/"
  // Legacy pages (/now, /uses, /projects/…) still render this nav: send them home first.
  const base = onHome ? "" : "/"

  return (
    <SignageBand
      className="fixed inset-x-0 top-0 z-50"
      innerClassName="flex items-center justify-between px-3 pb-1.5 pt-1.5 md:px-20 md:pb-4 md:pt-3.5"
    >
      <a
        href={onHome ? "#top" : "/"}
        className="hidden text-[20px] font-bold leading-none tracking-[-0.01em] text-[var(--sg-ink)] no-underline md:block"
      >
        {profile.name}
      </a>
      <nav aria-label="Sections" className="w-full md:w-auto">
        <ul className="m-0 flex list-none justify-between p-0 md:justify-end md:gap-[22px]">
          {SECTIONS.map((s) => (
            <li key={s.id}>
              <a
                href={`${base}#${s.id}`}
                aria-current={hash === s.id ? "location" : undefined}
                className="sg-route min-h-11 min-w-11 flex-col justify-center gap-[3px] text-[11px] [--bullet-size:24px] md:min-h-0 md:min-w-0 md:flex-row md:gap-[9px] md:text-[14px] md:[--bullet-size:28px]"
              >
                <RouteBullet letter={s.bullet} color={s.accent} />
                <span className="sg-route__label max-md:[text-underline-offset:3px]">{s.label}</span>
              </a>
            </li>
          ))}
        </ul>
      </nav>
    </SignageBand>
  )
}
