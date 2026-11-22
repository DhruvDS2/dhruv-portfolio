"use client"
import Link from "next/link"
import type { ComponentProps, MouseEvent } from "react"
import { travelClick } from "@/lib/travel"

type LinkProps = ComponentProps<typeof Link>

export interface TravelLinkProps extends Omit<LinkProps, "href"> {
  href: string
  /** Which entry point this is (nav, keys, chip, footer…): recorded with the trip for QA. */
  source?: string
}

/**
 * A next/link whose click is a subway trip (lib/travel.ts travelTo) when the map is live, and a
 * plain client navigation otherwise (no WebGL, map not loaded yet, a route without the map). The
 * href stays a real link: no JS, middle-click and modifier clicks behave as links always do.
 * A consumer's onClick runs first; if it calls preventDefault() the link does nothing more.
 */
export function TravelLink({ href, source = "link", onClick, ...rest }: TravelLinkProps) {
  return (
    <Link
      {...rest}
      href={href}
      data-travel-link=""
      onClick={(e: MouseEvent<HTMLAnchorElement>) => {
        onClick?.(e)
        if (e.defaultPrevented) return
        if (rest.target && rest.target !== "_self") return
        travelClick(e, href, source)
      }}
    />
  )
}
