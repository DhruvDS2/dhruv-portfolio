// travelTo QA for the REALISM RUN navigation (lane R4, decision 68; replaces T4/C4's layer-split spec, which
// lives on as the dormant ?travel=split check at the end):
//   map → page        nav / zone click / keys → DIVE → STAIRS → REVEAL (one camera move down to the platform)
//   page → page       ARRIVE → DOORS → DOORCLIP (the train; the next platform grows out of its door)
//   page → map (Exit) CONCEAL → EXIT-STAIRS → PULLOUT (Esc, the platform's Exit sign, browser back, the phone pill)
//
//   BASE_URL=http://localhost:3174 npx playwright test tests/travel.spec.ts
//
// Reads the trips lib/travel.ts records on window.__travel (segments, planned duration, the doorway's origin,
// final URL) and probes the scene (window.__travel.probe(id).platform: the platform camera and the train as
// the scene last drew them). Durations are the master timeline's planned seconds, not wall time.
import { expect, test, type Page } from "@playwright/test"

interface Rect { x: number; y: number; width: number; height: number }
interface TripRecord {
  id: number
  mode: "platform" | "split"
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
interface PlatformStatus {
  id: string | null; dive: number; stairs: number; active: boolean; underground: boolean
  eye: [number, number, number] | null; inset: string | null
  cam: { lx: number; ly: number; lz: number; h: number; pitch: number; yaw: number; fov: number; u: number; s: number }
  train: { id: string | null; arrive: number; doors: number; routeId: string | null; destination: string | null }
}
interface TravelDebug {
  mode(): string
  ready(): boolean
  busy(): boolean
  rest(): string
  trips(): TripRecord[]
  last(): TripRecord | null
  openZone(id: string): void
  openProject(slug: string): void
  probe(id: string): { platform: PlatformStatus | null; door: Rect | null; source: string | null; stationRect: Rect | null; band: Rect | null }
}
type W = Window & { __travel?: TravelDebug }

// NAV (packages/city/src/constants.ts) + the page fades (lib/travel.ts REVEAL_S / CONCEAL_S).
const NAV = { dive: 1.2, stairs: 1.1, arrive: 1.9, doors: 0.55, doorClip: 0.75, exitStairs: 0.9, pullOut: 1.1, phone: 0.8 }
const REVEAL = 0.35, CONCEAL = 0.25

async function open(page: Page, path = "/") {
  await page.goto(path, { waitUntil: "commit" })
  await page.waitForFunction(() => (window as W).__travel?.ready() === true, null, { timeout: 180_000, polling: 250 })
}

async function tripEnded(page: Page, n: number): Promise<TripRecord> {
  await page.waitForFunction((k) => {
    const t = (window as W).__travel!.trips()
    return t.length >= k && t[k - 1]!.endedAt !== null && !(window as W).__travel!.busy()
  }, n, { timeout: 90_000, polling: 100 })
  return page.evaluate((k) => (window as W).__travel!.trips()[k - 1]!, n)
}

const status = (page: Page, id: string) => page.evaluate((i) => (window as W).__travel!.probe(i).platform!, id)

/** The camera stands on `id`'s platform (the scene's last frame): pose 1/1, drawn underground, no train. */
async function onPlatform(page: Page, id: string) {
  await expect.poll(async () => {
    const p = await status(page, id)
    return p && p.id === id && p.dive === 1 && p.stairs === 1 && p.active && p.underground && p.inset === null && p.train.id === null
      ? "on the platform" : JSON.stringify(p)
  }, { timeout: 20_000 }).toBe("on the platform")
}
/** Back on the map: pose 0/0 (the map's own camera: perspective, decision 77), no platform, no train. */
async function onMap(page: Page) {
  await expect.poll(async () => {
    const p = await status(page, "about")
    return p && p.id === null && !p.underground && p.cam.u === 0 && p.train.id === null ? "map" : JSON.stringify(p)
  }, { timeout: 20_000 }).toBe("map")
}

/** The page is on screen: #content fully shown (no fade, no clip), the h1 has focus. */
async function pageOnScreen(page: Page) {
  await expect.poll(() => page.evaluate(() => document.activeElement?.id)).toBe("station-h1")
  const st = await page.evaluate(() => { const c = getComputedStyle(document.getElementById("content")!); return [c.opacity, c.visibility, c.clipPath] })
  expect(st).toEqual(["1", "visible", "none"])
}

const sectionsNav = (page: Page) => page.getByRole("navigation", { name: "Sections" })
const names = (t: TripRecord) => t.segments.map((s) => s.name)
const seg = (t: TripRecord, name: string) => {
  const s = t.segments.find((x) => x.name === name)
  return s ? s.end - s.start : NaN
}

test.describe("platform navigation end to end (desktop 1440×900)", () => {
  test("nav, the keyboard zone layer and a zone click: the same move down to the platform", async ({ page }) => {
    await open(page)
    expect(await page.evaluate(() => (window as W).__travel!.mode())).toBe("platform")
    expect(await page.evaluate(() => (window as W).__travel!.probe("about").source)).not.toBeNull()

    // 1. The nav.
    await sectionsNav(page).getByRole("link", { name: "Experience" }).click()
    // Mid-move the camera is on its way: the dive, then the stairs (underground).
    await page.waitForFunction(() => document.documentElement.getAttribute("data-station-phase") === "stairs", null, { timeout: 30_000, polling: 30 })
    const mid = await status(page, "experience")
    expect(mid.id).toBe("experience")
    expect(mid.dive).toBe(1)
    expect(mid.active).toBe(true)
    const nav = await tripEnded(page, 1)
    await expect(page).toHaveURL(/\/experience$/)
    await pageOnScreen(page)
    await onPlatform(page, "experience")

    // 2. The keyboard zone layer (focus the key, Enter).
    await open(page)
    const key = page.getByRole("navigation", { name: "Map zones" }).getByRole("link", { name: "Experience" })
    await key.focus()
    await page.keyboard.press("Enter")
    const keys = await tripEnded(page, 1)
    await expect(page).toHaveURL(/\/experience$/)

    // 3. A zone click (the handler CityStage hands <City onSectionOpen>).
    await open(page)
    await page.evaluate(() => (window as W).__travel!.openZone("experience"))
    const zone = await tripEnded(page, 1)
    await expect(page).toHaveURL(/\/experience$/)
    await onPlatform(page, "experience")

    expect([nav.source, keys.source, zone.source]).toEqual(["nav", "keys", "zone"])
    for (const t of [nav, keys, zone]) {
      expect(t.mode).toBe("platform")
      expect(t.interrupted).toBeNull()
      expect(t.from).toBe("map:about")
      expect(t.url).toBe("/experience")
      expect(names(t)).toEqual(["dive", "stairs", "reveal"])
      expect(seg(t, "dive")).toBeCloseTo(NAV.dive, 3)
      expect(seg(t, "stairs")).toBeCloseTo(NAV.stairs, 3)
      expect(seg(t, "reveal")).toBeCloseTo(REVEAL, 3)
    }
    expect(keys.duration).toBe(nav.duration)
    expect(zone.duration).toBe(nav.duration)
    expect(nav.duration).toBeCloseTo(NAV.dive + NAV.stairs + REVEAL, 3)
  })

  test("platform → platform by train, Exit, back / forward and an interrupt", async ({ page }) => {
    await open(page)
    await sectionsNav(page).getByRole("link", { name: "About" }).click()
    await tripEnded(page, 1)
    await onPlatform(page, "about")

    // The train: About (Times Sq) → Projects (Union Sq) on the N. Mid-trip, the train stands at the platform
    // with its doors open and its signs set; then the next platform grows out of the door.
    await sectionsNav(page).getByRole("link", { name: "Projects" }).click()
    await page.waitForFunction(() => document.documentElement.getAttribute("data-station-phase") === "doorclip", null, { timeout: 30_000, polling: 20 })
    const during = await status(page, "about")
    expect(during.train.id).toBe("about")
    expect(during.train.arrive).toBe(1)
    expect(during.train.doors).toBe(1)
    expect(during.train.routeId).toBe("N")
    expect(during.train.destination).toBe("14 St-Union Sq")
    const train = await tripEnded(page, 2)
    expect(names(train)).toEqual(["arrive", "doors", "doorclip"])
    expect(seg(train, "arrive")).toBeCloseTo(NAV.arrive, 3)
    expect(seg(train, "doors")).toBeCloseTo(NAV.doors, 3)
    expect(seg(train, "doorclip")).toBeCloseTo(NAV.doorClip, 3)
    expect(train.path?.legs[0]).toBe("N: Times Sq-42 St → 14 St-Union Sq")
    // The doorway grew from the train's open door (a door-sized rect near the middle of the screen).
    expect(train.diveFrom).toBe("door")
    expect(train.diveRect!.width).toBeGreaterThan(20)
    expect(train.diveRect!.height).toBeGreaterThan(train.diveRect!.width)
    await expect(page).toHaveURL(/\/projects$/)
    await pageOnScreen(page)
    await onPlatform(page, "projects")

    // Exit (Esc) = up the stairs and out to the overview.
    await page.keyboard.press("Escape")
    const exit = await tripEnded(page, 3)
    expect(exit.source).toBe("esc")
    expect(names(exit)).toEqual(["conceal", "exit-stairs", "pullout"])
    expect(seg(exit, "exit-stairs") + seg(exit, "pullout")).toBeCloseTo(NAV.exitStairs + NAV.pullOut, 3)
    await expect(page).toHaveURL(/\/$/)
    await onMap(page)
    expect(await page.evaluate(() => (window as W).__travel!.rest())).toBe("map:projects")

    // Browser back = down to /projects again; forward = the Exit again.
    await page.goBack({ waitUntil: "commit" })
    const back = await tripEnded(page, 4)
    expect(back.source).toBe("popstate")
    expect(names(back)).toEqual(["dive", "stairs", "reveal"])
    await expect(page).toHaveURL(/\/projects$/)
    await onPlatform(page, "projects")
    await page.goForward({ waitUntil: "commit" })
    const fwd = await tripEnded(page, 5)
    expect(fwd.source).toBe("popstate")
    expect(names(fwd)).toEqual(["conceal", "exit-stairs", "pullout"])
    await expect(page).toHaveURL(/\/$/)
    await onMap(page)

    // Interrupt mid-dive: the camera turns back from where it IS (no jump) and dives to the new station.
    await sectionsNav(page).getByRole("link", { name: "Say hi" }).click()
    await page.waitForFunction(() => {
      const t = (window as W).__travel!
      return t.trips()[5] !== undefined && t.busy() && document.documentElement.getAttribute("data-station-phase") === "dive"
    }, null, { timeout: 30_000, polling: 20 })
    await page.waitForTimeout(500)
    const before = await status(page, "say-hi")
    expect(before.id).toBe("say-hi")
    expect(before.dive).toBeGreaterThan(0)
    await sectionsNav(page).getByRole("link", { name: "About" }).click()
    const cut = await tripEnded(page, 6)
    expect(cut.to).toBe("/say-hi")
    expect(["dive", "stairs"]).toContain(cut.interrupted)
    const retarget = await tripEnded(page, 7)
    expect(retarget.to).toBe("/about")
    expect(names(retarget)).toEqual(["pullout", "dive", "stairs", "reveal"])
    expect(retarget.from).toMatch(/^descent:say-hi/)
    await expect(page).toHaveURL(/\/about$/)
    await pageOnScreen(page)
    await onPlatform(page, "about")

    // The platform's own navigation (lane R3's DOM on the wall): an LED board row is a train trip ...
    const board = page.getByRole("navigation", { name: /^Next trains from/ })
    await expect(board).toBeVisible()
    const row = board.getByRole("link").first()
    const href = await row.getAttribute("href")
    await row.click()
    const boardTrip = await tripEnded(page, 8)
    expect(boardTrip.source).toBe("platform-board")
    expect(names(boardTrip)).toEqual(["arrive", "doors", "doorclip"])
    expect(boardTrip.url).toBe(href)
    // ... and the Exit sign goes up the stairs and out to the map.
    await page.getByRole("link", { name: /back to the map/ }).click()
    const exitSign = await tripEnded(page, 9)
    expect(exitSign.source).toBe("platform-exit")
    expect(names(exitSign)).toEqual(["conceal", "exit-stairs", "pullout"])
    await expect(page).toHaveURL(/\/$/)
    await onMap(page)
  })

  test("a project station goes down to the Projects platform; a deep link is the end state", async ({ page }) => {
    await open(page)
    await page.evaluate(() => (window as W).__travel!.openProject("faxtract"))
    const proj = await tripEnded(page, 1)
    expect(proj.source).toBe("zone")
    expect(names(proj)).toEqual(["dive", "stairs", "reveal"])
    await expect(page).toHaveURL(/\/projects\/faxtract$/)
    await pageOnScreen(page)
    await onPlatform(page, "projects")

    // Deep link: no trip, the camera already on the platform, the page as the server rendered it.
    await open(page, "/projects/faxtract")
    expect(await page.evaluate(() => (window as W).__travel!.trips().length)).toBe(0)
    expect(await page.evaluate(() => (window as W).__travel!.rest())).toBe("page:project:faxtract")
    await onPlatform(page, "projects")
    // Same platform, another page: no train, the page swaps in place.
    await sectionsNav(page).getByRole("link", { name: "Projects" }).click()
    const same = await tripEnded(page, 1)
    expect(names(same)).toEqual(["conceal", "reveal"])
    await expect(page).toHaveURL(/\/projects$/)
    await onPlatform(page, "projects")
  })

  test("reduced motion: one 200 ms crossfade, no camera flight, the camera cuts to the platform", async ({ page }) => {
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
    await onPlatform(page, "projects")
    await sectionsNav(page).getByRole("link", { name: "Life" }).click()
    const rm2 = await tripEnded(page, 2)
    expect(names(rm2)).toEqual(["fade"])
    await onPlatform(page, "life")
    await page.keyboard.press("Escape")
    const rm3 = await tripEnded(page, 3)
    expect(names(rm3)).toEqual(["fade"])
    await expect(page).toHaveURL(/\/$/)
    await onMap(page)
  })

  test("?travel=split keeps the city final run's layer split (dormant)", async ({ page }) => {
    await open(page, "/?travel=split")
    expect(await page.evaluate(() => (window as W).__travel!.mode())).toBe("split")
    await sectionsNav(page).getByRole("link", { name: "Experience" }).click()
    const t = await tripEnded(page, 1)
    expect(t.mode).toBe("split")
    expect(names(t)).toEqual(["separate", "ride", "rejoin", "dive", "fold"])
    await expect(page).toHaveURL(/\/experience$/)
  })
})

test.describe("platform navigation end to end (phone 390×844)", () => {
  test.use({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true })

  test("chip → down to the platform ×0.8 → train → the Back to map pill", async ({ page }) => {
    await open(page)
    const chip = page.getByRole("navigation", { name: "Stations" }).getByRole("link", { name: "Experience" })
    await chip.click()
    const t = await tripEnded(page, 1)
    expect(t.source).toBe("chip")
    expect(t.phone).toBe(true)
    expect(names(t)).toEqual(["dive", "stairs", "reveal"])
    expect(seg(t, "dive")).toBeCloseTo(NAV.dive * NAV.phone, 3)
    expect(seg(t, "stairs")).toBeCloseTo(NAV.stairs * NAV.phone, 3)
    expect(t.duration).toBeCloseTo((NAV.dive + NAV.stairs + REVEAL) * NAV.phone, 3)
    await expect(page).toHaveURL(/\/experience$/)
    await pageOnScreen(page)
    await onPlatform(page, "experience")

    // The train to Say hi (Wall St → South Ferry), phone timings.
    await page.evaluate(() => (window as W & { __travel: { start(p: string, o: object): Promise<unknown> } }).__travel.start("/say-hi", { source: "chip" }))
    const train = await tripEnded(page, 2)
    expect(names(train)).toEqual(["arrive", "doors", "doorclip"])
    expect(train.duration).toBeCloseTo((NAV.arrive + NAV.doors + NAV.doorClip) * NAV.phone, 3)
    expect(train.diveFrom).toBe("door")
    await expect(page).toHaveURL(/\/say-hi$/)
    await onPlatform(page, "say-hi")

    // The "Back to map" pill (S5's toMap): the previous entry is /experience, not "/", so it is travelToMap:
    // the Exit, up the stairs and out, at phone timings.
    await page.getByRole("link", { name: "Back to map" }).click()
    const back = await tripEnded(page, 3)
    expect(back.source).toBe("back")
    expect(names(back)).toEqual(["conceal", "exit-stairs", "pullout"])
    expect(back.duration).toBeCloseTo((CONCEAL + NAV.exitStairs + NAV.pullOut) * NAV.phone, 3)
    await expect(page).toHaveURL(/\/$/)
    await onMap(page)
  })
})
