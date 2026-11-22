"use client"
import { usePathname } from "next/navigation"
import { sectionForPath } from "@/lib/sections"
import styles from "./poster.module.css"

/**
 * The no-WebGL hero (RULES 11, lane FB): a still of our own render (scripts/poster.mjs, files in
 * public/poster/) shown in place of the canvas when <html data-webgl="off">. Mounted beside
 * <CityStage> in the root layout, in the same box: the full width × 100svh, z 0, under the page.
 *
 * Same modes as <CityStage> (sectionForPath):
 *   "/"             absolute, scrolls away with the hero (the copy and the fade sit on top)
 *   section routes  fixed, so the page band shows it like it shows the map
 *   anything else   hidden
 *
 * Decorative only (aria-hidden): the HTML copy is the content. The image is a CSS background that
 * exists only under [data-webgl="off"], so nothing is fetched while WebGL works. Without
 * JavaScript the <noscript> copy shows it (no JS means no map either).
 */
export function PosterFallback() {
  const pathname = usePathname()
  const mode = pathname === "/" ? "home" : sectionForPath(pathname) ? "section" : "off"
  if (mode === "off") return null
  return (
    <>
      <div aria-hidden="true" data-poster={mode} className={styles.poster} />
      <noscript>
        <div aria-hidden="true" data-poster={mode} className={`${styles.poster} ${styles.noscript}`} />
      </noscript>
    </>
  )
}
