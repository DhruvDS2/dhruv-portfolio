"use client"
// The platform's DOM (lane R3, REALISM RUN): while a section's platform is on screen, the section page's own
// content becomes the posters on the far wall, an amber LED countdown board lists the other sections as the
// next trains (the navigation), and the Exit sign is a real link back to the map. Never drei <Html>: plain DOM
// placed over the 3D regions that CityApi.getPlatformRect projects every frame, written through refs (no React
// state per frame).
//
// How the posters work: this island sets data-platform="on" (+ the module's .on class) on the shell root ([data-shell="root"], S3) and
// writes the wall rect into CSS variables (--pw-x/y/w/h); platform.module.css then turns the shell's panel into
// a scroll box over the wall and every content row into a poster. The content is the same server-rendered page,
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
    let raf = 0
    let root: HTMLElement | null = null
    const last = { wall: "", board: "", exit: "" }
    const place = (el: HTMLElement | null, r: ScreenRect | null, key: "board" | "exit") => {
      if (!el) return
      const sig = r ? `${r.x.toFixed(1)},${r.y.toFixed(1)},${r.width.toFixed(1)},${r.height.toFixed(1)}` : ""
      if (sig === last[key]) return
      last[key] = sig
      el.hidden = !r
      if (!r) return
      el.style.transform = `translate3d(${r.x}px, ${r.y}px, 0)`
      el.style.width = `${r.width}px`
      el.style.height = `${r.height}px`
      el.style.setProperty("--ph", `${r.height}px`)
    }
    const tick = () => {
      raf = requestAnimationFrame(tick)
      root ??= document.querySelector<HTMLElement>('[data-shell="root"]')
      const wall = getRect(id, "wall")
      const sig = wall ? `${Math.round(wall.x)},${Math.round(wall.y)},${Math.round(wall.width)},${Math.round(wall.height)}` : ""
      if (root && sig !== last.wall) {
        last.wall = sig
        if (wall) {
          root.dataset.platform = "on"
          root.classList.add(styles.on)
          root.style.setProperty("--pw-x", `${wall.x}px`)
          root.style.setProperty("--pw-y", `${wall.y}px`)
          root.style.setProperty("--pw-w", `${wall.width}px`)
          root.style.setProperty("--pw-h", `${wall.height}px`)
        } else {
          delete root.dataset.platform
          root.classList.remove(styles.on)
        }
      }
      place(board.current, getRect(id, "board"), "board")
      place(exit.current, getRect(id, "exit"), "exit")
    }
    raf = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(raf)
      if (root) { delete root.dataset.platform; root.classList.remove(styles.on) }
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
