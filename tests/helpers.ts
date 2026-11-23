// Shared helpers for the Playwright suite (lane P3). The suite runs against a server that is
// already up (playwright.config.ts; `node scripts/verify.mjs` starts `next start` for it).
import { expect, type ConsoleMessage, type Page, type Request } from "@playwright/test"

export const DESKTOP = { width: 1440, height: 900 } as const
export const PHONE = { width: 390, height: 844 } as const

/** Section pages, in nav order (ZONES navOrder). */
export const SECTION_ROUTES = ["/about", "/projects", "/experience", "/interests", "/life", "/say-hi"] as const
/** Pages with the map behind them ("/" plus the sections). */
export const MAP_ROUTES = ["/", ...SECTION_ROUTES] as const

/**
 * Every public route: the sitemap (lib/seo.ts / app/sitemap.ts is the source of truth for what is
 * published, project pages included) plus the two pages it leaves out on purpose, if they exist.
 */
export async function publicRoutes(page: Page): Promise<string[]> {
  const res = await page.request.get("/sitemap.xml")
  expect(res.status(), "/sitemap.xml").toBe(200)
  const xml = await res.text()
  const paths = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]!.trim()).pathname)
  for (const extra of ["/now", "/uses"]) {
    if (paths.includes(extra)) continue
    const r = await page.request.get(extra, { maxRedirects: 0 })
    if (r.status() === 200) paths.push(extra)
  }
  return [...new Set(paths)].sort((a, b) => (a === "/" ? -1 : b === "/" ? 1 : a.localeCompare(b)))
}

export interface PageWatch {
  errors: string[]
  external: string[]
}

/** Collects console errors, uncaught exceptions and any request that leaves the server's origin. */
export function watchPage(page: Page, baseURL: string, opts: { allowConsole?: RegExp[] } = {}): PageWatch {
  const origin = new URL(baseURL).origin
  const w: PageWatch = { errors: [], external: [] }
  page.on("console", (m: ConsoleMessage) => {
    if (m.type() !== "error") return
    const text = m.text()
    if (opts.allowConsole?.some((re) => re.test(text))) return
    w.errors.push(`console: ${text}`)
  })
  page.on("pageerror", (e) => w.errors.push(`pageerror: ${e.message}`))
  page.on("request", (r: Request) => {
    const u = new URL(r.url())
    if (u.protocol === "data:" || u.protocol === "blob:") return
    if (u.origin !== origin) w.external.push(r.url())
  })
  return w
}

type TravelWindow = Window & { __travel?: { ready(): boolean; busy(): boolean; trips(): { endedAt: number | null }[] } }

/** "/" (or any map route) with the live map: the CityApi, gsap and travel.json are in. */
export async function waitForMap(page: Page, timeout = 120_000) {
  await page.waitForFunction(() => (window as TravelWindow).__travel?.ready() === true, null, { timeout, polling: 250 })
}

/** The scene has drawn its buildings (Buildings.tsx sets html[data-city="drawn"]). */
export async function waitForDrawn(page: Page, timeout = 120_000) {
  await page.waitForFunction(() => document.documentElement.getAttribute("data-city") === "drawn", null, { timeout, polling: 250 })
}

/** Waits until trip number `n` (1-based, this document) has ended and nothing is moving. */
export async function tripEnded(page: Page, n: number, timeout = 90_000) {
  await page.waitForFunction((k) => {
    const t = (window as TravelWindow).__travel
    if (!t) return false
    const list = t.trips()
    return list.length >= k && list[k - 1]!.endedAt !== null && !t.busy()
  }, n, { timeout, polling: 100 })
}

/**
 * Installs window.__accName: a simplified accessible-name computation (accname 1.2, the parts this
 * site uses): aria-labelledby, aria-label, then the subtree's text without aria-hidden parts
 * (visually hidden .sr-only text counts), img alt, then title.
 */
export async function installAccName(page: Page) {
  await page.evaluate(() => {
    const w = window as Window & { __accName?: (e: Element) => string }
    if (w.__accName) return
    const clean = (s: string) => s.replace(/\s+/g, " ").trim()
    const fromTree = (node: Node): string => {
      if (node.nodeType === Node.TEXT_NODE) return node.textContent ?? ""
      if (!(node instanceof Element)) return ""
      if (node.getAttribute("aria-hidden") === "true") return ""
      const cs = getComputedStyle(node)
      if (cs.display === "none" || cs.visibility === "hidden") return ""
      if (node instanceof HTMLImageElement) return node.alt ?? ""
      const label = node.getAttribute("aria-label")
      if (label && node !== start) return label
      let s = ""
      for (const c of Array.from(node.childNodes)) s += fromTree(c)
      if (cs.display === "block" || cs.display === "flex") s = ` ${s} `
      return s
    }
    let start: Element | null = null
    w.__accName = (el: Element) => {
      const by = el.getAttribute("aria-labelledby")
      if (by) {
        const t = by.split(/\s+/).map((id) => document.getElementById(id)?.textContent ?? "").join(" ")
        if (clean(t)) return clean(t)
      }
      const label = el.getAttribute("aria-label")
      if (label && clean(label)) return clean(label)
      start = el
      const t = clean(fromTree(el))
      start = null
      return t || clean(el.getAttribute("title") ?? "")
    }
  })
}

export interface FocusInfo {
  tag: string
  id: string
  name: string
  role: string | null
  href: string | null
  visible: boolean
  /** The element under the centre of its own box is itself (or inside it): not covered by a fixed bar. */
  unobscured: boolean
  outline: string
  inViewport: boolean
}

/** What has focus now, with the checks every focus stop must pass. */
export async function focusInfo(page: Page): Promise<FocusInfo | null> {
  await installAccName(page)
  // Focus scrolling is smooth (html scroll-behavior) unless reduced motion: measure once it settles.
  await page.evaluate(() => new Promise<void>((done) => {
    let last = -1, still = 0, n = 0
    const tick = () => {
      const y = window.scrollY
      still = y === last ? still + 1 : 0
      last = y
      if (still >= 3 || ++n > 90) done()
      else requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  }))
  return page.evaluate(() => {
    const accName = (window as Window & { __accName?: (e: Element) => string }).__accName!
    const focused = document.activeElement as HTMLElement | null
    if (!focused || focused === document.body || focused === document.documentElement) return null
    // A visually hidden native control (the project filter's radios) shows its ring on its label.
    const fr = focused.getBoundingClientRect()
    const label = focused.matches("input") && fr.width <= 1 && fr.height <= 1 ? focused.closest("label") : null
    const el = (label ?? focused) as HTMLElement
    const r = el.getBoundingClientRect()
    const cs = getComputedStyle(el)
    const visible = r.width > 0 && r.height > 0 && cs.visibility !== "hidden"
    const cx = Math.min(window.innerWidth - 1, Math.max(0, r.left + r.width / 2))
    const cy = Math.min(window.innerHeight - 1, Math.max(0, r.top + Math.min(r.height / 2, 12)))
    const hit = document.elementFromPoint(cx, cy)
    const unobscured = !!hit && (hit === el || el.contains(hit) || hit.contains(el))
    const name = accName(label ?? focused)
    return {
      tag: focused.tagName.toLowerCase(),
      id: focused.id,
      name,
      role: focused.getAttribute("role"),
      href: focused.getAttribute("href"),
      visible,
      unobscured,
      outline: `${cs.outlineStyle} ${cs.outlineWidth} ${cs.outlineColor}`,
      inViewport: r.bottom > 0 && r.top < window.innerHeight && r.right > 0 && r.left < window.innerWidth,
    }
  })
}

/** A focus ring someone can see: an outline of at least 1px that isn't transparent. */
export function hasRing(info: FocusInfo): boolean {
  const [style, width, ...color] = info.outline.split(" ")
  return style !== "none" && parseFloat(width ?? "0") >= 1 && !/rgba\(\d+, \d+, \d+, 0\)/.test(color.join(" "))
}

/** Presses Tab up to `max` times and records each stop (null = focus left the document). */
export async function tabStops(page: Page, max: number, key = "Tab"): Promise<(FocusInfo | null)[]> {
  const stops: (FocusInfo | null)[] = []
  for (let i = 0; i < max; i++) {
    await page.keyboard.press(key)
    stops.push(await focusInfo(page))
  }
  return stops
}

/**
 * Network quiet without `networkidle`: Playwright's networkidle never settles here because the
 * scene's module workers are created from blob: URLs, and the worker script "request" of a blob:
 * worker never gets a finished event (lane P3, docs/gates/a11y-1122.md §6). This tracks the page's
 * own http(s) requests and resolves once none has been in flight for `quietMs` (or after `maxMs`).
 * Call it once per page, before the first goto; then `await quiet()` after each navigation.
 */
export function trackRequests(page: Page, { quietMs = 500, maxMs = 8_000 } = {}) {
  const inflight = new Set<Request>()
  const http = (r: Request) => /^https?:/.test(r.url())
  page.on("request", (r) => { if (http(r)) inflight.add(r) })
  const done = (r: Request) => { inflight.delete(r) }
  page.on("requestfinished", done)
  page.on("requestfailed", done)
  page.on("framenavigated", (f) => { if (f === page.mainFrame()) for (const r of [...inflight]) if (r.frame() !== f || r.isNavigationRequest()) inflight.delete(r) })
  return async function quiet(): Promise<string[]> {
    const until = Date.now() + maxMs
    let calmSince = inflight.size ? 0 : Date.now()
    while (Date.now() < until) {
      if (inflight.size === 0) {
        if (!calmSince) calmSince = Date.now()
        if (Date.now() - calmSince >= quietMs) return []
      } else calmSince = 0
      await page.waitForTimeout(100)
    }
    return [...inflight].map((r) => r.url())
  }
}
