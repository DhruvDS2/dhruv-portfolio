// travelTo QA (lane T4; docs/RIDE-RUN.md QA + the end-to-end loop, queue-1122 item 1; segments updated to
// the city final run's layer split by lane C4, docs/CITY-FINAL-RUN.md decision 4): every entry point is
// the same subway trip, and the whole loop runs on the real S1 dive camera:
//   nav / zone click / keys → separate → ride → rejoin → DIVE → FOLD → page → back (footer, Esc, browser) → map
//
//   BASE_URL=http://localhost:3141 npx playwright test tests/travel.spec.ts
//
// Reads the trips lib/travel.ts records on window.__travel (path, planned timeline duration, segments,
// where DIVE grew from, final URL) and probes the live camera (S1 getStationRect: the station on screen
// in the CURRENT camera). Durations are the master timeline's planned seconds, not wall time.
import { expect, test, type Page } from "@playwright/test"

interface Rect { x: number; y: number; width: number; height: number }
interface TripRecord {
  id: number
  source: string
  from: string
  to: string
  reducedMotion: boolean
  phone: boolean
  path: { from: string; to: string; lengthM: number; legs: string[] } | null
  segments: { name: string; start: number; end: number }[]
  duration: number
  endedAt: number | null
  interrupted: string | null
  diveFrom: string | null
  diveRect: Rect | null
  url: string | null
}
interface TravelDebug {
  ready(): boolean
  busy(): boolean
  rest(): string
  trips(): TripRecord[]
  last(): TripRecord | null
  openZone(id: string): void
  openProject(slug: string): void
  probe(id: string): { stationRect: Rect | null; labelRect: Rect | null; band: Rect | null }
}
type W = Window & { __travel?: TravelDebug }

/** A route with the live map: the CityApi, gsap and travel.json are in. */
async function open(page: Page, path = "/") {
  await page.goto(path, { waitUntil: "commit" })
  await page.waitForFunction(() => (window as W).__travel?.ready() === true, null, { timeout: 180_000, polling: 250 })
}

/** Waits for trip number `n` (1-based, in this document) to end; returns its record. */
async function tripEnded(page: Page, n: number): Promise<TripRecord> {
  await page.waitForFunction((k) => {
    const t = (window as W).__travel!.trips()
    return t.length >= k && t[k - 1]!.endedAt !== null && !(window as W).__travel!.busy()
  }, n, { timeout: 90_000, polling: 100 })
  return page.evaluate((k) => (window as W).__travel!.trips()[k - 1]!, n)
}

/** The real dive camera ran: S1 holds the station at the centre of the page's band (FOLD end pose). */
async function stationInBand(page: Page, id: string) {
  await expect.poll(async () => {
    const p = await page.evaluate((i) => (window as W).__travel!.probe(i), id)
    if (!p.stationRect || !p.band) return `no rect (${JSON.stringify(p)})`
    const sx = p.stationRect.x + p.stationRect.width / 2, sy = p.stationRect.y + p.stationRect.height / 2
    const bx = p.band.x + p.band.width / 2, by = p.band.y + p.band.height / 2
    const off = Math.hypot(sx - bx, sy - by)
    return off < 48 ? "centred in the band" : `station ${Math.round(sx)},${Math.round(sy)} vs band ${Math.round(bx)},${Math.round(by)}`
  }, { timeout: 20_000 }).toBe("centred in the band")
}

/** The page is really on screen: "/"'s fade is gone, the panel sits under the band, the h1 has focus. */
async function pageOnScreen(page: Page, height: number) {
  await expect.poll(() => page.evaluate(() => document.activeElement?.id)).toBe("station-h1")
  expect(await page.evaluate(() => getComputedStyle(document.getElementById("content")!).opacity)).toBe("1")
  const top = await page.evaluate(() => document.querySelector('[data-shell="panel"]')!.getBoundingClientRect().top)
  expect(top).toBeGreaterThan(0)
  expect(top).toBeLessThan(height * 0.5)
}

const sectionsNav = (page: Page) => page.getByRole("navigation", { name: "Sections" })
const names = (t: TripRecord) => t.segments.map((s) => s.name)
/** A segment's planned seconds. */
const seg = (t: TripRecord, name: string) => {
  const s = t.segments.find((x) => x.name === name)
  return s ? s.end - s.start : NaN
}

test.describe("travelTo end to end (desktop 1440×900)", () => {
  test("nav, the keyboard zone layer and a zone click: same path, duration and URL, on the real dive", async ({ page }) => {
    // 1. The nav (SiteNav).
    await open(page)
    await sectionsNav(page).getByRole("link", { name: "Experience" }).click()
    const nav = await tripEnded(page, 1)
    await expect(page).toHaveURL(/\/experience$/)
    await pageOnScreen(page, 900)
    await stationInBand(page, "experience")

    // 2. The keyboard zone layer (ZoneKeys): focus the key, Enter.
    await open(page)
    const key = page.getByRole("navigation", { name: "Map zones" }).getByRole("link", { name: "Experience" })
    await key.focus()
    await page.keyboard.press("Enter")
    const keys = await tripEnded(page, 1)
    await expect(page).toHaveURL(/\/experience$/)

    // 3. A zone click: the handler CityStage hands <City onSectionOpen> (what the raycaster calls).
    await open(page)
    await page.evaluate(() => (window as W).__travel!.openZone("experience"))
    const zone = await tripEnded(page, 1)
    await expect(page).toHaveURL(/\/experience$/)
    await stationInBand(page, "experience")

    expect([nav.source, keys.source, zone.source]).toEqual(["nav", "keys", "zone"])
    for (const t of [nav, keys, zone]) {
      expect(t.interrupted).toBeNull()
      expect(t.from).toBe("map:about")
      expect(t.url).toBe("/experience")
      expect(names(t)).toEqual(["separate", "ride", "rejoin", "dive", "fold"])
      // DIVE grew from the arrival station in the trip's close street view (S1's 20px square).
      expect(t.diveFrom).toBe("station")
      expect(t.diveRect?.width).toBe(20)
    }
    expect(nav.path).not.toBeNull()
    expect(keys.path).toEqual(nav.path)
    expect(zone.path).toEqual(nav.path)
    expect(keys.duration).toBe(nav.duration)
    expect(zone.duration).toBe(nav.duration)
    // About → Experience on the 2 (T1): separate 1.1 + ride 1.90 (TRAVEL 1.3–2.6 s by length) + rejoin 1.4
    // + ENTER 2.24 s.
    expect(nav.path!.legs).toEqual(["2: Times Sq-42 St → Wall St"])
    expect(seg(nav, "separate")).toBeCloseTo(1.1, 2)
    expect(seg(nav, "rejoin")).toBeCloseTo(1.4, 2)
    expect(seg(nav, "ride")).toBeGreaterThanOrEqual(1.3)
    expect(seg(nav, "ride")).toBeLessThanOrEqual(2.6)
    expect(nav.duration).toBeGreaterThan(6)
    expect(nav.duration).toBeLessThan(7)
  })

  test("back (browser, Esc, footer), forward, page → page and an interrupt", async ({ page }) => {
    await open(page)
    await sectionsNav(page).getByRole("link", { name: "Experience" }).click()
    await tripEnded(page, 1)
    await expect(page).toHaveURL(/\/experience$/)

    // Browser back = the reverse trip (UNFOLD → UNDIVE), then "/".
    await page.goBack({ waitUntil: "commit" })
    const back = await tripEnded(page, 2)
    expect(back.source).toBe("popstate")
    expect(names(back)).toEqual(["unfold", "undive"])
    await expect(page).toHaveURL(/\/$/)
    // "You are here": the next trip leaves from Wall St, so forward to /experience needs no ride.
    expect(await page.evaluate(() => (window as W).__travel!.rest())).toBe("map:experience")

    await page.goForward({ waitUntil: "commit" })
    const fwd = await tripEnded(page, 3)
    expect(fwd.source).toBe("popstate")
    expect(names(fwd)).toEqual(["dive", "fold"])
    expect(fwd.diveFrom).toBe("label") // no ride: DIVE grows from the zone slab (map pose)
    await expect(page).toHaveURL(/\/experience$/)
    await stationInBand(page, "experience")

    // Page → page: UNFOLD → separate from the parked dive → ride → rejoin → DIVE → FOLD.
    await sectionsNav(page).getByRole("link", { name: "Life" }).click()
    const p2p = await tripEnded(page, 4)
    expect(names(p2p)).toEqual(["unfold", "separate", "ride", "rejoin", "dive", "fold"])
    expect(p2p.path?.from).toBe("experience")
    expect(p2p.diveFrom).toBe("station")
    await expect(page).toHaveURL(/\/life$/)
    await pageOnScreen(page, 900)
    await stationInBand(page, "life")

    // Esc on a page = back to the map.
    await page.keyboard.press("Escape")
    const esc = await tripEnded(page, 5)
    expect(esc.source).toBe("esc")
    expect(names(esc)).toEqual(["unfold", "undive"])
    await expect(page).toHaveURL(/\/$/)

    // Interrupt: a click during the trip finishes the current segment, then retargets from there: a new
    // trip that separates from the split (or rejoined) state as it is.
    await sectionsNav(page).getByRole("link", { name: "Say hi" }).click()
    await page.waitForFunction(() => (window as W).__travel!.trips()[5] !== undefined &&
      document.documentElement.getAttribute("data-station-phase") === "ride" &&
      (window as W).__travel!.busy(), null, { timeout: 30_000, polling: 50 })
    await sectionsNav(page).getByRole("link", { name: "About" }).click()
    const cut = await tripEnded(page, 6)
    expect(cut.to).toBe("/say-hi")
    expect(["separate", "ride", "rejoin"]).toContain(cut.interrupted)
    const retarget = await tripEnded(page, 7)
    expect(retarget.to).toBe("/about")
    expect(names(retarget)).toEqual(["separate", "ride", "rejoin", "dive", "fold"])
    expect(retarget.path?.from).toBe(cut.interrupted === "separate" ? "life" : "say-hi")
    await expect(page).toHaveURL(/\/about$/)
    await stationInBand(page, "about")

    // The footer's "Back to the map".
    await page.locator('[data-shell="footer"]').getByRole("link", { name: /Back to the map/ }).click()
    const foot = await tripEnded(page, 8)
    expect(foot.source).toBe("footer")
    expect(names(foot)).toEqual(["unfold", "undive"])
    await expect(page).toHaveURL(/\/$/)
  })

  test("a project station rides the project line to /projects/<slug>; a deep link is the end state", async ({ page }) => {
    await open(page)
    await page.evaluate(() => (window as W).__travel!.openProject("faxtract"))
    const proj = await tripEnded(page, 1)
    expect(proj.source).toBe("zone")
    expect(proj.path?.legs.at(-1)).toBe("project: 14 St-Union Sq → Faxtract")
    expect(proj.diveFrom).toBe("station")
    await expect(page).toHaveURL(/\/projects\/faxtract$/)
    await pageOnScreen(page, 900)
    await stationInBand(page, "projects")

    // Deep link: no trip, the folded end state (S1 deepLinkDive) on the page's own station.
    await open(page, "/projects/faxtract")
    expect(await page.evaluate(() => (window as W).__travel!.trips().length)).toBe(0)
    expect(await page.evaluate(() => (window as W).__travel!.rest())).toBe("page:project:faxtract")
    await stationInBand(page, "projects")
  })

  test("reduced motion: one 200 ms crossfade, no ride, no HUD, camera cut to the band", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" })
    await open(page)
    await sectionsNav(page).getByRole("link", { name: "Projects" }).click()
    const rm = await tripEnded(page, 1)
    expect(rm.reducedMotion).toBe(true)
    expect(rm.path).toBeNull()
    expect(names(rm)).toEqual(["fade"])
    expect(rm.duration).toBeCloseTo(0.2, 3)
    await expect(page).toHaveURL(/\/projects$/)
    await expect(page.locator("[data-ride-hud]")).toHaveCount(0)
    await stationInBand(page, "projects")
  })
})

test.describe("travelTo end to end (phone 390×844)", () => {
  test.use({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true })

  test("chip → ride ×0.7 → dive → page → back pill", async ({ page }) => {
    await open(page)
    const chip = page.getByRole("navigation", { name: "Stations" }).getByRole("link", { name: "Experience" })
    await chip.click()
    // The phone HUD (S5's "Next stop" slot) announces stops during the ride.
    await page.waitForFunction(() => [...document.querySelectorAll("[data-ride-hud] [role=status]")].some((e) => !!e.textContent),
      null, { timeout: 30_000, polling: 50 })
    const t = await tripEnded(page, 1)
    expect(t.source).toBe("chip")
    expect(t.phone).toBe(true)
    expect(names(t)).toEqual(["separate", "ride", "rejoin", "dive", "fold"])
    // The ride is ×0.7 on phones (TRAVEL.phoneScale): 1.90 s → 1.33 s; separate and rejoin are not scaled.
    expect(seg(t, "ride")).toBeCloseTo(1.329, 2)
    expect(seg(t, "separate")).toBeCloseTo(1.1, 2)
    expect(t.duration).toBeCloseTo(6.069, 1)
    expect(t.diveFrom).toBe("station")
    await expect(page).toHaveURL(/\/experience$/)
    await pageOnScreen(page, 844)
    await stationInBand(page, "experience")

    // The "Back to map" pill: history back to "/" (popstate → the reverse trip).
    await page.getByRole("link", { name: "Back to map" }).click()
    const back = await tripEnded(page, 2)
    expect(names(back)).toEqual(["unfold", "undive"])
    await expect(page).toHaveURL(/\/$/)
  })
})
