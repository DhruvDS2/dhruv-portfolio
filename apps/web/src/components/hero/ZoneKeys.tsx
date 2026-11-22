"use client"
import { useState, type FocusEvent } from "react"
import { RouteBullet } from "@dhruv/ui"
import type { SectionId } from "@dhruv/city"
import { SECTIONS } from "@/lib/sections"
import { UI_COPY } from "@/content/site"
import { TravelLink } from "@/components/travel/TravelLink"

// Keyboard layer for the map (zones v2 Lane F). One real link per zone, in nav order (About
// first): Tab moves zone to zone (no focus trap, WCAG 2.1.2), Enter rides to the zone's page (the
// same trip as the nav and a zone click: TravelLink → lib/travel.ts travelTo, lane T4), Esc
// resets the map view (CameraRig's existing handler). Hidden until a key inside it has focus;
// the focused zone is announced politely and handed to the map as `focus` (Lane E highlights it).
// Positions are a strip for now; once CityApi.getLabelRect lands, the keys can sit on the slabs.
// `data-zone-key` lets a keyboard trip back to the map return focus to the zone it left (lib/travel.ts).
export function ZoneKeys({ onZoneFocus }: { onZoneFocus: (id: SectionId | null) => void }) {
  const [active, setActive] = useState<number | null>(null)
  const total = SECTIONS.length

  const onBlur = (e: FocusEvent<HTMLElement>) => {
    if (e.currentTarget.contains(e.relatedTarget as Node | null)) return
    setActive(null)
    onZoneFocus(null)
  }

  const current = active === null ? null : SECTIONS[active]
  return (
    <nav aria-label={UI_COPY.zonesNav} className="sg-zonekeys" onBlur={onBlur}>
      <p className="sg-zonekeys__hint" aria-hidden="true">
        {current ? `${current.sub} · ${(active ?? 0) + 1}/${total} · ` : ""}
        {UI_COPY.zonesHint}
      </p>
      <ol className="sg-zonekeys__list">
        {SECTIONS.map((s, i) => (
          <li key={s.id}>
            <TravelLink
              href={s.href}
              source="keys"
              data-zone-key={s.id}
              className="sg-zonekey"
              onFocus={() => { setActive(i); onZoneFocus(s.id) }}
            >
              <RouteBullet letter={s.bullet} color={s.accent} size={20} />
              <span className="sg-zonekey__label">{s.label}</span>
            </TravelLink>
          </li>
        ))}
      </ol>
      <p className="sr-only" aria-live="polite">
        {current ? UI_COPY.zoneAnnounce(current.label, current.sub, (active ?? 0) + 1, total) : ""}
      </p>
    </nav>
  )
}
