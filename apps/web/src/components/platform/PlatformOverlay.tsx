"use client"
// The platform's DOM (lane R3, REALISM RUN): while a section's platform is on screen, the section page's own
// content becomes the posters on the far wall, an amber LED countdown board lists the other sections as the
// next trains (the navigation), and the Exit sign is a real link back to the map. Never drei <Html>: plain DOM
// placed over the 3D regions that CityApi.getPlatformRect projects every frame, written through refs (no React
// state per frame). Each DOM region keeps a stable layout size (its size at the resting camera) and is mapped onto
// the region's 4 projected corners with a CSS matrix3d, so it follows the wall in perspective.
//
// How the posters work: this island sets data-platform="on" (+ the module's .on class) on the shell root ([data-shell="root"], S3) and
// maps the panel onto the wall (size + matrix3d, inline); platform.module.css then turns the shell's panel into
// a scroll box mapped onto the wall and every content row into a poster. The content is the same server-rendered page,
// so without JS or WebGL nothing here runs and the plain page renders as before (RULES 4). R4 owns when a
// platform is on screen (its camera + setActivePlatform); this only follows getPlatformRect.
import { useEffect, useRef } from "react"
import { useSelectedLayoutSegments } from "next/navigation"
import type { ScreenRect, SectionId } from "@dhruv/city"
import { RouteBullet } from "@dhruv/ui"
import { getCityApi } from "@/components/hero/CityStage"
import { TravelLink } from "@/components/travel/TravelLink"
import { isSectionId } from "@/lib/stations"
import type { PlatformInfo } from "./boards"
import styles from "./platform.module.css"

type Region = "wall" | "board" | "exit"
export type PlatformRectFn = (id: SectionId, region: Region) => ScreenRect | null
const cityRect: PlatformRectFn = (id, region) => getCityApi()?.getPlatformRect(id, region) ?? null

/** R3's extras on the rect (packages/city platform/layout.ts PlatformScreenRect): the 4 screen corners (tl, tr, br,
 *  bl) and the region's size at the resting camera. Absent → a plain rect (no perspective). */
type QuadRect = ScreenRect & { quad?: [number, number][]; logical?: { width: number; height: number } }

/** CSS matrix3d mapping a w × h box (origin top-left) onto the quad tl, tr, br, bl (Heckbert's square → quad). */
function quadMatrix(w: number, h: number, q: [number, number][]): string {
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q
  const sx = x0 - x1 + x2 - x3, sy = y0 - y1 + y2 - y3
  let g = 0, k = 0
  if (Math.abs(sx) > 1e-9 || Math.abs(sy) > 1e-9) {
    const dx1 = x1 - x2, dx2 = x3 - x2, dy1 = y1 - y2, dy2 = y3 - y2
    const den = dx1 * dy2 - dx2 * dy1
    g = (sx * dy2 - dx2 * sy) / den
    k = (dx1 * sy - sx * dy1) / den
  }
  const a = x1 - x0 + g * x1, b = x3 - x0 + k * x3, c = x0
  const d = y1 - y0 + g * y1, e = y3 - y0 + k * y3, f = y0
  const n = (v: number) => (Math.abs(v) < 1e-12 ? 0 : +v.toPrecision(10))
  return `matrix3d(${n(a / w)},${n(d / w)},0,${n(g / w)},${n(b / h)},${n(e / h)},0,${n(k / h)},0,0,1,0,${n(c)},${n(f)},0,1)`
}

/** Puts `el` over the region: a stable layout size (the rest-pose size) mapped onto the quad in perspective. */
function fit(el: HTMLElement, r: QuadRect, last: { size: string; m: string }): void {
  const w = Math.max(1, Math.round(r.logical?.width ?? r.width)), h = Math.max(1, Math.round(r.logical?.height ?? r.height))
  const size = `${w}x${h}`
  if (size !== last.size) {
    last.size = size
    el.style.width = `${w}px`
    el.style.height = `${h}px`
    el.style.setProperty("--ph", `${h}px`)
  }
  const quad = r.quad ?? [[r.x, r.y], [r.x + r.width, r.y], [r.x + r.width, r.y + r.height], [r.x, r.y + r.height]]
  const m = quadMatrix(w, h, quad)
  if (m !== last.m) { last.m = m; el.style.transform = m }
}

export interface PlatformOverlayProps {
  /** Per-section board + station info (server: components/platform/boards.ts). */
  info: Readonly<Partial<Record<SectionId, PlatformInfo>>>
  /** The section; default = the route segment under app/(sections)/. */
  section?: SectionId
  /** Where rects come from; default = the live map's CityApi (the dev route passes the platform runtime). */
  getRect?: PlatformRectFn
}

export function PlatformOverlay({ info, section, getRect = cityRect }: PlatformOverlayProps) {
  const segments = useSelectedLayoutSegments()
  const id: SectionId | null = section ?? (segments[0] && isSectionId(segments[0]) ? segments[0] : null)
  const data = id ? info[id] : undefined
  const board = useRef<HTMLElement>(null)
  const exit = useRef<HTMLAnchorElement>(null)

  useEffect(() => {
    if (!id) return
    let raf = 0, idle = 0
    let root: HTMLElement | null = null, panel: HTMLElement | null = null
    const last = { wall: { size: "", m: "" }, board: { size: "", m: "" }, exit: { size: "", m: "" } }
    const show = (el: HTMLElement | null, r: QuadRect | null, l: { size: string; m: string }) => {
      if (!el) return
      if (el.hidden !== !r) el.hidden = !r
      if (r) fit(el, r, l)
      else l.m = ""
    }
    const tick = () => {
      root ??= document.querySelector<HTMLElement>('[data-shell="root"]')
      panel ??= root?.querySelector<HTMLElement>('[data-shell="panel"]') ?? null
      const wall = getRect(id, "wall") as QuadRect | null
      if (root && panel) {
        if (wall) {
          if (!root.classList.contains(styles.on)) { root.dataset.platform = "on"; root.classList.add(styles.on) }
          fit(panel, wall, last.wall)
        } else if (root.classList.contains(styles.on)) {
          delete root.dataset.platform
          root.classList.remove(styles.on)
          panel.style.removeProperty("width"); panel.style.removeProperty("height"); panel.style.removeProperty("transform")
          last.wall = { size: "", m: "" }
        }
      }
      const b = getRect(id, "board") as QuadRect | null, e = getRect(id, "exit") as QuadRect | null
      show(board.current, b, last.board)
      show(exit.current, e, last.exit)
      // Every frame while a platform is on screen; a cheap 4 Hz poll otherwise (ordinary section pages).
      if (wall || b || e) raf = requestAnimationFrame(tick)
      else idle = window.setTimeout(() => { raf = requestAnimationFrame(tick) }, 250)
    }
    raf = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(raf)
      clearTimeout(idle)
      if (root) { delete root.dataset.platform; root.classList.remove(styles.on) }
      if (panel) { panel.style.removeProperty("width"); panel.style.removeProperty("height"); panel.style.removeProperty("transform") }
    }
  }, [id, getRect])

  if (!id || !data) return null
  return (
    <>
      <nav ref={board} hidden aria-label={`Next trains from ${data.station}`} className={styles.board}>
        <ol className={styles.rows}>
          {data.board.map(row => (
            <li key={row.id}>
              <TravelLink href={row.href} source="platform-board" className={styles.row}>
                <RouteBullet letter={row.letter} color={row.accent} className={styles.bullet} />
                <span className={styles.dest}>{row.label}</span>
                <span className={styles.min}>
                  {row.minutes}<span aria-hidden="true"> min</span><span className={styles.sr}> minute ride</span>
                </span>
              </TravelLink>
            </li>
          ))}
        </ol>
      </nav>
      <TravelLink ref={exit} hidden href="/" source="platform-exit" className={styles.exit}
        aria-label={data.exitStreet ? `Exit to ${data.exitStreet}: back to the map` : "Exit: back to the map"} />
    </>
  )
}
