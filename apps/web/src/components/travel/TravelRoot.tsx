"use client"
// The travel layer (lane T4), mounted once in the root layout after {children}. It owns what every
// trip needs and what must survive route changes:
//   - binds lib/travel.ts (router, the overlay and HUD handles, the delegated link and popstate
//     handlers) and tells it when a route has rendered;
//   - installs travelTo on the map's CityApi when the scene mounts (useCityApi, lane T2);
//   - the station overlay (S2's StationOverlay: the layer that grows from the slab and folds into
//     the band; fixed, aria-hidden, click-through);
//   - the ride HUD (T3): desktop bottom-left as in T3's demo; phones in S5's "Next stop" slot of
//     <PhoneNav>, which is rendered here so it gets that slot. Not mounted under reduced motion
//     (there is no ride).
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react"
import { usePathname, useRouter } from "next/navigation"
import type { SectionId, TravelPath } from "@dhruv/city"
import { StationOverlay, type StationOverlayHandle } from "@dhruv/ui/transition"
import { RideHud, type RideHudHandle } from "@dhruv/ui/travel"
import { getCityApi, useCityApi } from "@/components/hero/CityStage"
import { DIVE_ORIGIN_EVENT, PhoneNav, type DiveOrigin } from "@/components/phone"
import { SECTIONS } from "@/lib/sections"
import { bindTravel, cityApiChanged, routeCommitted, setDiveOrigin } from "@/lib/travel"

const RM_QUERY = "(prefers-reduced-motion: reduce)"
function subscribeRm(cb: () => void) {
  const mq = window.matchMedia(RM_QUERY)
  mq.addEventListener("change", cb)
  return () => mq.removeEventListener("change", cb)
}
function useReducedMotion(): boolean {
  return useSyncExternalStore(subscribeRm, () => window.matchMedia(RM_QUERY).matches, () => false)
}

export interface TravelRootProps {
  /** Project stations (slug + name), from content/projects.ts via the server layout. */
  projects: readonly { slug: string; name: string }[]
}

export function TravelRoot({ projects }: TravelRootProps) {
  const router = useRouter()
  const pathname = usePathname() ?? "/"
  const api = useCityApi()
  const rm = useReducedMotion()
  const overlay = useRef<StationOverlayHandle>(null)
  const deskHud = useRef<RideHudHandle>(null)
  const phoneHud = useRef<RideHudHandle>(null)
  const [hud, setHud] = useState<{ path: TravelPath; phone: boolean } | null>(null)

  const projectNames = useMemo(() => new Map(projects.map((p) => [p.slug, p.name])), [projects])
  const labels = useMemo(() => new Map<SectionId, string>(SECTIONS.map((s) => [s.id, s.label])), [])

  // Bind first, then report the route: both before paint, in this order.
  useLayoutEffect(() => bindTravel({
    router,
    getApi: getCityApi,
    overlay: () => overlay.current?.elements() ?? null,
    huds: () => [deskHud.current, phoneHud.current],
    setHud,
    projects: projectNames,
    labels,
  }), [router, projectNames, labels])
  useLayoutEffect(() => { routeCommitted(pathname) }, [pathname])
  useEffect(() => { cityApiChanged(api) }, [api])

  // S5's chips announce their rect before they navigate; the next phone DIVE grows from it.
  useEffect(() => {
    const on = (e: Event) => {
      const d = (e as CustomEvent<DiveOrigin>).detail
      if (d) setDiveOrigin({ id: d.id, rect: d.rect })
    }
    window.addEventListener(DIVE_ORIGIN_EVENT, on)
    return () => window.removeEventListener(DIVE_ORIGIN_EVENT, on)
  }, [])

  const deskPath = hud && !hud.phone ? hud.path : null
  const phonePath = hud && hud.phone ? hud.path : null
  return (
    <>
      <StationOverlay ref={overlay} />
      {!rm && (
        // Desktop: fixed bottom-left at the nav's side inset (T3 demo: bottom 40px, left 80px, 440px).
        <div className="pointer-events-none fixed bottom-10 left-6 z-30 w-[440px] max-w-[calc(100vw-48px)] max-md:hidden lg:left-20">
          <RideHud ref={deskHud} path={deskPath} variant="desktop" reveal={0} />
        </div>
      )}
      <PhoneNav hud={!rm && phonePath ? <RideHud ref={phoneHud} path={phonePath} variant="phone" reveal={0} /> : null} />
    </>
  )
}
