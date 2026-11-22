// travelTo QA (lane T4; docs/RIDE-RUN.md QA): every entry point is the same subway trip.
//
//   BASE_URL=http://localhost:3117 npx playwright test tests/travel.spec.ts
//
// Reads the trips lib/travel.ts records on window.__travel (path, planned timeline duration,
// segments, final URL). Durations are the master timeline's planned seconds, not wall time, so a
// slow dev compile can't make them differ.
import { expect, test, type Page } from "@playwright/test"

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
  url: string | null
}
interface TravelDebug {
  ready(): boolean
  busy(): boolean
  rest(): string
  trips(): TripRecord[]
  last(): TripRecord | null
  openZone(id: string): void
}
type W = Window & { __travel?: TravelDebug }

/** "/" with the live map: the CityApi, gsap and travel.json are in. */
async function openMap(page: Page) {
  await page.goto("/", { waitUntil: "commit" })
  await page.waitForFunction(() => (window as W).__travel?.ready() === true, null, { timeout: 180_000, polling: 250 })
}

/** Waits for trip number `n` (1-based count of trips in this document) to end; returns it. */
async function tripEnded(page: Page, n: number): Promise<TripRecord> {
  await page.waitForFunction((k) => {
    const t = (window as W).__travel!.trips()
    return t.length >= k && t[k - 1]!.endedAt !== null && !(window as W).__travel!.busy()
  }, n, { timeout: 90_000, polling: 100 })
  return page.evaluate((k) => (window as W).__travel!.trips()[k - 1]!, n)
}

const sectionsNav = (page: Page) => page.getByRole("navigation", { name: "Sections" })

test.describe("travelTo: one trip for every entry point", () => {
  test("nav, the keyboard zone layer and a zone click give the same path, duration and URL", async ({ page }) => {
    // 1. The nav (SiteNav).
    await openMap(page)
    await sectionsNav(page).getByRole("link", { name: "Experience" }).click()
    const nav = await tripEnded(page, 1)
    await expect(page).toHaveURL(/\/experience$/)
    await expect.poll(() => page.evaluate(() => document.activeElement?.id)).toBe("station-h1")
    // The page is really on screen: "/"'s fade is gone and the panel sits under the band.
    expect(await page.evaluate(() => getComputedStyle(document.getElementById("content")!).opacity)).toBe("1")
    const panelTop = await page.evaluate(() => document.querySelector('[data-shell="panel"]')!.getBoundingClientRect().top)
    expect(panelTop).toBeGreaterThan(0)
    expect(panelTop).toBeLessThan(900 * 0.5)

    // 2. The keyboard zone layer (ZoneKeys): focus the key, Enter.
    await openMap(page)
    const key = page.getByRole("navigation", { name: "Map zones" }).getByRole("link", { name: "Experience" })
    await key.focus()
    await page.keyboard.press("Enter")
    const keys = await tripEnded(page, 1)
    await expect(page).toHaveURL(/\/experience$/)

    // 3. A zone click: the same handler CityStage hands <City onSectionOpen> (the raycast itself
    //    can't be aimed without a label rect until S1's getLabelRect lands).
    await openMap(page)
    await page.evaluate(() => (window as W).__travel!.openZone("experience"))
    const zone = await tripEnded(page, 1)
    await expect(page).toHaveURL(/\/experience$/)

    expect([nav.source, keys.source, zone.source]).toEqual(["nav", "keys", "zone"])
    for (const t of [nav, keys, zone]) {
      expect(t.interrupted).toBeNull()
      expect(t.from).toBe("map:about")
      expect(t.url).toBe("/experience")
      expect(t.segments.map((s) => s.name)).toEqual(["descend", "ride", "dive", "fold"])
    }
    expect(nav.path).not.toBeNull()
    expect(keys.path).toEqual(nav.path)
    expect(zone.path).toEqual(nav.path)
    expect(keys.duration).toBe(nav.duration)
    expect(zone.duration).toBe(nav.duration)
    // About → Experience on the 2 (T1/T2): descend 0.5 + ride 1.75 + ENTER 2.24 s.
    expect(nav.path!.legs).toEqual(["2: Times Sq-42 St → Wall St"])
    expect(nav.duration).toBeGreaterThan(4)
    expect(nav.duration).toBeLessThan(5)
  })

  test("back / forward, page → page and an interrupt", async ({ page }) => {
    await openMap(page)
    await sectionsNav(page).getByRole("link", { name: "Experience" }).click()
    await tripEnded(page, 1)
    await expect(page).toHaveURL(/\/experience$/)

    // Browser back = the reverse trip (UNFOLD → UNDIVE), then "/".
    await page.goBack({ waitUntil: "commit" })
    const back = await tripEnded(page, 2)
    expect(back.source).toBe("popstate")
    expect(back.segments.map((s) => s.name)).toEqual(["unfold", "undive"])
    await expect(page).toHaveURL(/\/$/)
    // "You are here": the next trip leaves from Wall St, so forward to /experience needs no ride.
    expect(await page.evaluate(() => (window as W).__travel!.rest())).toBe("map:experience")

    await page.goForward({ waitUntil: "commit" })
    const fwd = await tripEnded(page, 3)
    expect(fwd.source).toBe("popstate")
    expect(fwd.segments.map((s) => s.name)).toEqual(["dive", "fold"])
    await expect(page).toHaveURL(/\/experience$/)

    // Page → page: UNFOLD → out of the dive and down → ride → DIVE → FOLD.
    await sectionsNav(page).getByRole("link", { name: "Life" }).click()
    const p2p = await tripEnded(page, 4)
    expect(p2p.segments.map((s) => s.name)).toEqual(["unfold", "leave", "ride", "dive", "fold"])
    expect(p2p.path?.from).toBe("experience")
    await expect(page).toHaveURL(/\/life$/)

    // Interrupt: a click during the ride finishes the current phase, then retargets from there.
    await sectionsNav(page).getByRole("link", { name: "Say hi" }).click()
    await page.waitForFunction(() => (window as W).__travel!.trips()[4]?.segments !== undefined &&
      document.documentElement.getAttribute("data-station-phase") === "ride" &&
      (window as W).__travel!.busy(), null, { timeout: 30_000, polling: 50 })
    await sectionsNav(page).getByRole("link", { name: "About" }).click()
    const cut = await tripEnded(page, 5)
    expect(cut.to).toBe("/say-hi")
    expect(["leave", "ride"]).toContain(cut.interrupted)
    const retarget = await tripEnded(page, 6)
    expect(retarget.to).toBe("/about")
    expect(retarget.segments[0]!.name).toBe("ride")
    expect(retarget.path?.from).toBe(cut.interrupted === "ride" ? "say-hi" : "life")
    await expect(page).toHaveURL(/\/about$/)
  })

  test("reduced motion: one 200 ms crossfade, no ride", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" })
    await openMap(page)
    await sectionsNav(page).getByRole("link", { name: "Projects" }).click()
    const rm = await tripEnded(page, 1)
    expect(rm.reducedMotion).toBe(true)
    expect(rm.path).toBeNull()
    expect(rm.segments.map((s) => s.name)).toEqual(["fade"])
    expect(rm.duration).toBeCloseTo(0.2, 3)
    await expect(page).toHaveURL(/\/projects$/)
    await expect(page.locator("[data-ride-hud]")).toHaveCount(0)
  })
})
