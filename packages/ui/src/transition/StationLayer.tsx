"use client"
// The station dive page layer (docs/TRANSITIONS-RUN.md §A, docs/TRANSITIONS.md). Lane S2.
//
// Two parts, because they live at different levels of the app:
//   StationOverlay: the fixed overlay that grows from the zone's label slab (DIVE) and collapses
//     into the header band (FOLD). Decorative (aria-hidden). Mount it once where it survives a
//     route change (the (sections) layout), so page → page can dive before the next page mounts.
//   StationPanel: the in-flow page: a transparent band window (38vh, 30vh on phones) over the
//     live canvas, then the solid panel with the 3px white top rule. Server-rendered in its
//     folded end state, so deep links and no-JS work with zero animation code.
//   StationLayer: both, for a single page (and the /dev/transition demo).
// The timeline (buildStationTimeline) animates them; nothing here imports gsap.
import { useEffect, useImperativeHandle, useLayoutEffect, useRef, type CSSProperties, type ReactNode, type Ref } from "react"
import { TRANSITION } from "@dhruv/city/constants"
import { STATION_STYLE as S } from "./style"
import { applyPanelState } from "./state"
import type { StationLayerElements, StationOverlayElements, StationPanelElements } from "./types"

// ── Overlay ────────────────────────────────────────────────────────────────
export interface StationOverlayHandle {
  elements(): StationOverlayElements | null
}

export interface StationOverlayProps {
  ref?: Ref<StationOverlayHandle>
  /** The big section name. The timeline's `label` option can also set it (page → page). */
  label?: string
  /** Stacking: defaults to z-40 (above the canvas, below dev chrome). */
  className?: string
}

export function StationOverlay({ ref, label, className }: StationOverlayProps) {
  const overlay = useRef<HTMLDivElement>(null)
  const band = useRef<HTMLDivElement>(null)
  const clip = useRef<HTMLDivElement>(null)
  const tint = useRef<HTMLDivElement>(null)
  const counter = useRef<HTMLDivElement>(null)
  const labelEl = useRef<HTMLSpanElement>(null)

  useImperativeHandle(ref, () => ({
    elements() {
      const [o, b, c, t, k, l] = [overlay.current, band.current, clip.current, tint.current, counter.current, labelEl.current]
      return o && b && c && t && k && l ? { overlay: o, band: b, clip: c, tint: t, counter: k, label: l } : null
    },
  }), [])

  // The label's text node is managed imperatively (React renders no children into it), so the
  // timeline can switch it mid-sequence without fighting reconciliation.
  useEffect(() => {
    if (labelEl.current && label !== undefined) labelEl.current.textContent = label
  }, [label])

  return (
    <div
      ref={overlay}
      data-station-overlay=""
      aria-hidden="true"
      className={`pointer-events-none fixed inset-0 invisible ${className ?? "z-40"}`}
    >
      <div ref={band} className="absolute inset-0 origin-top will-change-transform">
        <div ref={clip} className="absolute inset-0">
          <div ref={tint} className="absolute inset-0" style={{ backgroundColor: S.tint }} />
          <div ref={counter} className="absolute inset-0 flex items-center justify-center will-change-transform">
            <span
              ref={labelEl}
              className="block whitespace-nowrap font-sans text-[clamp(56px,10vw,144px)] font-bold leading-none tracking-[-0.045em] will-change-transform"
              style={{ color: S.ink }}
            />
          </div>
        </div>
      </div>
    </div>
  )
}

// ── Panel ──────────────────────────────────────────────────────────────────
export interface StationPanelHandle {
  elements(): StationPanelElements | null
  /** The rows that stagger in during FOLD: every [data-station-row] inside the panel, in order. */
  rows(): HTMLElement[]
}

export interface StationPanelProps {
  ref?: Ref<StationPanelHandle>
  /**
   * "folded" (default): the end state, as server-rendered (deep links, no JS).
   * "map": hidden below the viewport before the first paint, ready for a dive (client navigation).
   */
  initial?: "folded" | "map"
  /** Content of the band window over the live canvas (e.g. a "Back to map" pill). */
  band?: ReactNode
  /** Classes for the panel (the solid part below the band). */
  className?: string
  /** The station sign, the h1 and the content. Mark staggered rows with data-station-row. */
  children: ReactNode
}

const BAND_VARS = {
  "--sl-band": `${TRANSITION.bandVh}vh`,
  "--sl-band-phone": `${TRANSITION.bandVhPhone}vh`,
} as CSSProperties

export function StationPanel({ ref, initial = "folded", band, className, children }: StationPanelProps) {
  const page = useRef<HTMLDivElement>(null)
  const win = useRef<HTMLDivElement>(null)
  const panel = useRef<HTMLElement>(null)

  const rows = () => Array.from(panel.current?.querySelectorAll<HTMLElement>("[data-station-row]") ?? [])

  useImperativeHandle(ref, () => ({
    elements() {
      const [p, w, s] = [page.current, win.current, panel.current]
      return p && w && s ? { page: p, window: w, panel: s } : null
    },
    rows,
  }), [])

  // Before the first paint, so a client navigation never flashes the folded page.
  useLayoutEffect(() => {
    if (initial !== "map") return
    const [p, w, s] = [page.current, win.current, panel.current]
    if (p && w && s) applyPanelState({ page: p, window: w, panel: s }, "map", rows())
    // Mount-only: later states belong to the timeline.
  }, [])

  return (
    <div ref={page} data-station-page="" className="relative" style={BAND_VARS}>
      <div ref={win} data-station-window="" className="relative h-[var(--sl-band-phone)] md:h-[var(--sl-band)]">
        {band}
      </div>
      <section
        ref={panel}
        data-station-panel=""
        className={`relative min-h-[calc(100vh_-_var(--sl-band-phone))] md:min-h-[calc(100vh_-_var(--sl-band))] will-change-transform ${className ?? ""}`}
        style={{ backgroundColor: S.panel, borderTop: `${S.ruleWidthPx}px solid ${S.rule}` }}
      >
        {children}
      </section>
    </div>
  )
}

// ── Both ───────────────────────────────────────────────────────────────────
export interface StationLayerHandle {
  elements(): StationLayerElements | null
  rows(): HTMLElement[]
}

export interface StationLayerProps extends Omit<StationPanelProps, "ref"> {
  ref?: Ref<StationLayerHandle>
  label?: string
  overlayClassName?: string
}

export function StationLayer({ ref, label, overlayClassName, ...panelProps }: StationLayerProps) {
  const overlay = useRef<StationOverlayHandle>(null)
  const panel = useRef<StationPanelHandle>(null)

  useImperativeHandle(ref, () => ({
    elements() {
      const o = overlay.current?.elements()
      return o ? { ...o, ...(panel.current?.elements() ?? {}) } : null
    },
    rows: () => panel.current?.rows() ?? [],
  }), [])

  return (
    <>
      <StationOverlay ref={overlay} label={label} className={overlayClassName} />
      <StationPanel ref={panel} {...panelProps} />
    </>
  )
}
