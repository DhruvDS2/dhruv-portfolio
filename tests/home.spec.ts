// The one-screen home and the light/dark theme (lane C5; city final run, decisions 2 and 7).
//   - "/" is exactly the viewport: the document never scrolls (desktop 1440×900 and phone 390×844),
//     and nothing sits below the hero (sections live only on their own routes).
//   - Theme: the first visit follows prefers-color-scheme, the toggle (nav, phone sheet) flips it
//     and remembers it, <html data-theme> is set before the body parses (no flash), storage that
//     throws doesn't break anything, and without JS the tokens follow the OS.
import { expect, test, type Page } from "@playwright/test"
import { DESKTOP, PHONE, SECTION_ROUTES, waitForDrawn, watchPage } from "./helpers"

const KEY = "dp-theme"
const BG = { dark: "rgb(5, 6, 7)", light: "rgb(228, 232, 236)" } as const

const theme = (page: Page) => page.evaluate(() => document.documentElement.getAttribute("data-theme"))
const bodyBg = (page: Page) => page.evaluate(() => getComputedStyle(document.body).backgroundColor)
/** The client islands have hydrated (TravelRoot binds window.__travel in a layout effect). */
const hydrated = (page: Page) => page.waitForFunction(() => "__travel" in window, null, { timeout: 60_000 })

async function scrollMetrics(page: Page) {
  return page.evaluate(() => {
    const se = document.scrollingElement as HTMLElement
    window.scrollTo(0, 400)
    const y = window.scrollY
    return { scrollHeight: se.scrollHeight, scrollWidth: se.scrollWidth, innerHeight, innerWidth, y }
  })
}

test.describe("home: one screen", () => {
  for (const [name, vp] of [["desktop 1440×900", DESKTOP], ["phone 390×844", PHONE]] as const) {
    test(`${name}: the document is the viewport and never scrolls`, async ({ page }) => {
      await page.setViewportSize(vp)
      await page.goto("/", { waitUntil: "load" })
      const m = await scrollMetrics(page)
      expect(m.scrollHeight, JSON.stringify(m)).toBe(m.innerHeight)
      expect(m.scrollWidth, JSON.stringify(m)).toBe(m.innerWidth)
      expect(m.y, "window.scrollTo can't move it").toBe(0)
      await page.mouse.move(vp.width / 2, vp.height / 2)
      await page.mouse.wheel(0, 1200)
      await page.waitForTimeout(300)
      expect(await page.evaluate(() => window.scrollY)).toBe(0)
      // Still true once the map has drawn (the sheet, the zone keys and the canvas are all in).
      await waitForDrawn(page)
      const after = await scrollMetrics(page)
      expect(after.scrollHeight, JSON.stringify(after)).toBe(after.innerHeight)
    })
  }

  test("nothing below the hero: no section index, the sections are routes", async ({ page }) => {
    await page.goto("/", { waitUntil: "load" })
    await expect(page.locator("main[data-home] a[href]")).toHaveCount(0)
    await expect(page.locator(".sg-index, [data-variant='home']")).toHaveCount(0)
    await expect(page.locator("h1")).toHaveCount(1)
    const nav = page.getByRole("navigation", { name: "Sections" }).getByRole("link")
    expect(await nav.evaluateAll((as) => as.map((a) => a.getAttribute("href")))).toEqual([...SECTION_ROUTES])
    // A section route still scrolls (only "/" is locked).
    await page.goto("/experience", { waitUntil: "load" })
    const m = await page.evaluate(() => ({ h: document.scrollingElement!.scrollHeight, vh: innerHeight }))
    expect(m.h).toBeGreaterThan(m.vh)
  })
})

test.describe("theme", () => {
  test("first visit follows prefers-color-scheme: dark", async ({ browser }) => {
    const ctx = await browser.newContext({ colorScheme: "dark", viewport: DESKTOP })
    const page = await ctx.newPage()
    await page.goto("/", { waitUntil: "load" })
    expect(await theme(page)).toBe("dark")
    expect(await bodyBg(page)).toBe(BG.dark)
    await expect(page.getByRole("button", { name: "Light mode" })).toHaveAttribute("aria-pressed", "false")
    await ctx.close()
  })

  test("first visit follows prefers-color-scheme: light", async ({ browser }) => {
    const ctx = await browser.newContext({ colorScheme: "light", viewport: DESKTOP })
    const page = await ctx.newPage()
    await page.goto("/about", { waitUntil: "load" })
    expect(await theme(page)).toBe("light")
    expect(await bodyBg(page)).toBe(BG.light)
    await expect(page.getByRole("button", { name: "Light mode" })).toHaveAttribute("aria-pressed", "true")
    await ctx.close()
  })

  test("the attribute is set before the body parses (no flash)", async ({ browser }) => {
    const ctx = await browser.newContext({ colorScheme: "light", viewport: DESKTOP })
    // Runs before any page script: records whether <body> existed when data-theme first appeared.
    await ctx.addInitScript(() => {
      const w = window as Window & { __themeSetBeforeBody?: boolean | null }
      w.__themeSetBeforeBody = null
      new MutationObserver((_, mo) => {
        if (!document.documentElement.hasAttribute("data-theme")) return
        w.__themeSetBeforeBody = document.body === null
        mo.disconnect()
      }).observe(document, { attributes: true, subtree: true, attributeFilter: ["data-theme"] })
    })
    const page = await ctx.newPage()
    await page.goto("/", { waitUntil: "load" })
    expect(await page.evaluate(() => (window as Window & { __themeSetBeforeBody?: boolean | null }).__themeSetBeforeBody)).toBe(true)
    await ctx.close()
  })

  test("the nav toggle flips the theme, is remembered, and beats the OS setting", async ({ browser, baseURL }) => {
    const ctx = await browser.newContext({ colorScheme: "dark", viewport: DESKTOP })
    const page = await ctx.newPage()
    const w = watchPage(page, baseURL!)
    await page.goto("/", { waitUntil: "load" })
    await hydrated(page)
    const toggle = page.getByRole("button", { name: "Light mode" })
    await expect(toggle).toHaveAttribute("aria-pressed", "false")
    // Keyboard: Tab to it and press Space.
    await toggle.focus()
    await page.keyboard.press("Space")
    await expect(toggle).toHaveAttribute("aria-pressed", "true")
    expect(await theme(page)).toBe("light")
    expect(await bodyBg(page), "instant: no transition on the page colours").toBe(BG.light)
    expect(await page.evaluate((k) => localStorage.getItem(k), KEY)).toBe("light")
    expect(await page.evaluate(() => document.querySelector('meta[name="theme-color"]')?.getAttribute("content"))).toBe("#E4E8EC")
    // Remembered across documents, even though the OS still says dark.
    await page.goto("/experience", { waitUntil: "load" })
    expect(await theme(page)).toBe("light")
    await hydrated(page)
    await expect(page.getByRole("button", { name: "Light mode" })).toHaveAttribute("aria-pressed", "true")
    // And back.
    await page.getByRole("button", { name: "Light mode" }).click()
    expect(await theme(page)).toBe("dark")
    expect(await page.evaluate((k) => localStorage.getItem(k), KEY)).toBe("dark")
    expect(w.errors).toEqual([])
    await ctx.close()
  })

  test("until someone chooses, the site follows an OS change live", async ({ browser }) => {
    const ctx = await browser.newContext({ colorScheme: "dark", viewport: DESKTOP })
    const page = await ctx.newPage()
    await page.goto("/about", { waitUntil: "load" })
    await hydrated(page)
    expect(await theme(page)).toBe("dark")
    await page.emulateMedia({ colorScheme: "light" })
    await expect.poll(() => theme(page)).toBe("light")
    await ctx.close()
  })

  test("?theme= overrides for one visit without saving", async ({ browser }) => {
    const ctx = await browser.newContext({ colorScheme: "dark", viewport: DESKTOP })
    const page = await ctx.newPage()
    await page.goto("/?theme=light", { waitUntil: "load" })
    expect(await theme(page)).toBe("light")
    expect(await page.evaluate((k) => localStorage.getItem(k), KEY)).toBeNull()
    await ctx.close()
  })

  test("storage that throws: the theme still applies and the toggle still works", async ({ browser, baseURL }) => {
    const ctx = await browser.newContext({ colorScheme: "light", viewport: DESKTOP })
    await ctx.addInitScript(() => {
      const no = () => { throw new DOMException("blocked", "SecurityError") }
      Storage.prototype.getItem = no
      Storage.prototype.setItem = no
    })
    const page = await ctx.newPage()
    const w = watchPage(page, baseURL!)
    await page.goto("/", { waitUntil: "load" })
    expect(await theme(page)).toBe("light")
    await hydrated(page)
    await page.getByRole("button", { name: "Light mode" }).click()
    expect(await theme(page)).toBe("dark")
    expect(w.errors).toEqual([])
    await ctx.close()
  })

  test("phone: the toggle is the last row of the open sheet", async ({ browser }) => {
    const ctx = await browser.newContext({ colorScheme: "dark", viewport: PHONE, hasTouch: true, isMobile: true })
    const page = await ctx.newPage()
    await page.goto("/", { waitUntil: "load" })
    await hydrated(page)
    await page.getByRole("button", { name: "Show all stations" }).click()
    const sheet = page.locator("#phone-stations")
    const toggle = sheet.getByRole("button", { name: "Light mode" })
    await expect(toggle).toBeVisible()
    const box = (await toggle.boundingBox())!
    expect(box.height).toBeGreaterThanOrEqual(44) // touch target
    await toggle.click()
    expect(await theme(page)).toBe("light")
    await expect(toggle).toHaveAttribute("aria-pressed", "true")
    // Still one screen after the switch.
    const m = await page.evaluate(() => ({ h: document.scrollingElement!.scrollHeight, vh: innerHeight }))
    expect(m.h).toBe(m.vh)
    await ctx.close()
  })

  test("reduced motion: the switch is an instant cut", async ({ browser }) => {
    const ctx = await browser.newContext({ colorScheme: "dark", reducedMotion: "reduce", viewport: DESKTOP })
    const page = await ctx.newPage()
    await page.goto("/about", { waitUntil: "load" })
    await hydrated(page)
    await page.getByRole("button", { name: "Light mode" }).click()
    expect(await bodyBg(page)).toBe(BG.light)
    expect(await page.evaluate(() => getComputedStyle(document.querySelector('[data-shell="panel"]')!).backgroundColor)).toBe(BG.light)
    await ctx.close()
  })
})

test.describe("theme without JavaScript", () => {
  test.use({ javaScriptEnabled: false })

  for (const scheme of ["dark", "light"] as const) {
    test(`tokens follow prefers-color-scheme (${scheme}); the toggle is an inert button`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme })
      await page.goto("/", { waitUntil: "load" })
      expect(await theme(page)).toBeNull()
      expect(await bodyBg(page)).toBe(BG[scheme])
      const toggle = page.getByRole("button", { name: "Light mode" })
      await expect(toggle).toHaveAttribute("type", "button")
      await toggle.click()
      await expect(page).toHaveURL(/\/$/)
      const m = await page.evaluate(() => ({ h: document.scrollingElement!.scrollHeight, vh: innerHeight }))
      expect(m.h).toBe(m.vh)
    })
  }
})

// Lines hidden at rest (city final run, decision 3; C4): on "/" at rest the subway network, the
// trains and the entrances are not drawn. Checked by pixels: the map at rest is grayscale apart
// from the teal zones/markers, the red "you are here" ring and the yellow notice badge, so a
// count of saturated blue, purple, orange and lime pixels (the hues of the A C E, 7, B D F M, J Z
// and G lines) must be ~0 at rest. Positive control: the same count mid-ride, when the network
// shows at 45% and the route draws itself, must be far higher (else the detector proves nothing).
type TravelHook = { start(p: string, o: object): Promise<{ segments: { name: string; start: number; end: number }[] } | null>; seek(s: number): void; play(): void }
async function linePixels(page: Page, clip: { x: number; y: number; width: number; height: number }) {
  const png = (await page.screenshot({ clip })).toString("base64")
  return page.evaluate(async (b64) => {
    const img = new Image()
    img.src = `data:image/png;base64,${b64}`
    await img.decode()
    const c = document.createElement("canvas")
    c.width = img.width
    c.height = img.height
    const g = c.getContext("2d")!
    g.drawImage(img, 0, 0)
    const d = g.getImageData(0, 0, c.width, c.height).data
    let n = 0
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i]! / 255, gr = d[i + 1]! / 255, b = d[i + 2]! / 255
      const max = Math.max(r, gr, b), min = Math.min(r, gr, b), delta = max - min
      if (max < 0.2 || delta / max < 0.5) continue // dark or not saturated
      let h = 0
      if (max === r) h = 60 * (((gr - b) / delta) % 6)
      else if (max === gr) h = 60 * ((b - r) / delta + 2)
      else h = 60 * ((r - gr) / delta + 4)
      if (h < 0) h += 360
      // blue (A C E), purple (7), orange/brown (B D F M, J Z), lime (G). Teal, red, yellow excluded.
      if ((h >= 200 && h <= 228) || (h >= 280 && h <= 310) || (h >= 18 && h <= 34) || (h >= 70 && h <= 95)) n++
    }
    return { n, total: d.length / 4 }
  }, png)
}

test.describe("home: the subway is hidden at rest", () => {
  test("no subway pixels at rest on \"/\"; the network and the route appear mid-ride", async ({ page }) => {
    await page.goto("/", { waitUntil: "load" })
    await page.waitForFunction(() => (window as unknown as { __travel?: { ready(): boolean } }).__travel?.ready() === true, null, { timeout: 120_000 })
    await waitForDrawn(page)
    await page.waitForTimeout(3000) // idle-loaded trains would be in by now if they were drawn
    // The map right of the hero copy, under the nav band.
    const clip = { x: 520, y: 90, width: 1440 - 520, height: 900 - 90 - 10 }
    const rest = await linePixels(page, clip)
    const rec = await page.evaluate(() => (window as unknown as { __travel: TravelHook }).__travel.start("/experience", { paused: true, source: "rest-check" }))
    expect(rec).not.toBeNull()
    const ride = rec!.segments.find((s) => s.name === "ride")!
    await page.evaluate((t) => (window as unknown as { __travel: TravelHook }).__travel.seek(t), (ride.start + ride.end) / 2)
    await page.waitForTimeout(600)
    const mid = await linePixels(page, { x: 0, y: 90, width: 1440, height: 900 - 90 - 10 })
    const msg = `rest ${rest.n}/${rest.total} px, mid-ride ${mid.n}/${mid.total} px`
    expect(rest.n / rest.total, msg).toBeLessThan(0.0005)
    expect(mid.n, msg).toBeGreaterThan(Math.max(200, rest.n * 10))
    await page.evaluate(() => (window as unknown as { __travel: TravelHook }).__travel.play())
  })
})
