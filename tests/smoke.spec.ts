// Smoke test per route (lane P3): 200, exactly one h1, no console errors, no external requests.
// Routes come from /sitemap.xml (every section and project page) plus /now and /uses, and a 404.
// WebGL is on (GPU Chromium, playwright.config.ts), so map routes wait for the scene to draw: the
// scene's own errors and data requests count too.
import { expect, test } from "@playwright/test"
import { MAP_ROUTES, publicRoutes, trackRequests, waitForDrawn, watchPage } from "./helpers"

test.describe("smoke: every route", () => {
  test("200, one h1, no console errors, no external requests", async ({ page, baseURL }) => {
    test.setTimeout(600_000)
    const quiet = trackRequests(page)
    const routes = await publicRoutes(page)
    expect(routes).toEqual(expect.arrayContaining([...MAP_ROUTES]))
    const failures: string[] = []
    for (const route of routes) {
      const w = watchPage(page, baseURL!)
      const res = await page.goto(route, { waitUntil: "load" })
      const status = res?.status() ?? 0
      if ((MAP_ROUTES as readonly string[]).includes(route) || route.startsWith("/projects/")) {
        await waitForDrawn(page).catch(() => failures.push(`${route}: the map never drew (html[data-city="drawn"])`))
      }
      const stuck = await quiet() // http(s) only: a blob: worker's script never "finishes" (helpers.ts)
      for (const u of stuck) failures.push(`${route}: request never finished ${u}`)
      const h1s = await page.locator("h1").count()
      if (status !== 200) failures.push(`${route}: HTTP ${status}`)
      if (h1s !== 1) failures.push(`${route}: ${h1s} <h1> elements`)
      for (const e of w.errors) failures.push(`${route}: ${e}`)
      for (const u of w.external) failures.push(`${route}: external request ${u}`)
      page.removeAllListeners("console")
      page.removeAllListeners("pageerror")
      page.removeAllListeners("request")
    }
    expect(failures, failures.join("\n")).toEqual([])
  })

  test("an unknown path is a 404 with one h1 and a way back", async ({ page, baseURL }) => {
    // The browser itself logs the document's 404 status; that line is expected here.
    const w = watchPage(page, baseURL!, { allowConsole: [/status of 404/] })
    const res = await page.goto("/no-such-page-p3", { waitUntil: "load" })
    expect(res?.status()).toBe(404)
    await expect(page.locator("h1")).toHaveCount(1)
    await expect(page.getByRole("link", { name: "Back to the map" })).toHaveAttribute("href", "/")
    expect(w.errors).toEqual([])
    expect(w.external).toEqual([])
  })
})
