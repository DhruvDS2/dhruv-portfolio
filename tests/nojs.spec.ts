// No JavaScript (RULES 11, lane P3): the server HTML alone. Every route renders its content and its
// one h1, the links are ordinary links that load the next document, and the <noscript> poster
// stands in for the map.
import { expect, test } from "@playwright/test"
import { PHONE, publicRoutes, SECTION_ROUTES } from "./helpers"

test.use({ javaScriptEnabled: false })

test.describe("no JavaScript", () => {
  test("every route has its h1 and its content", async ({ page }) => {
    test.setTimeout(300_000)
    const routes = await publicRoutes(page)
    const failures: string[] = []
    for (const route of routes) {
      const res = await page.goto(route, { waitUntil: "load" })
      if (res?.status() !== 200) failures.push(`${route}: HTTP ${res?.status()}`)
      const h1 = await page.locator("h1").count()
      if (h1 !== 1) failures.push(`${route}: ${h1} <h1>`)
      const text = (await page.locator("main").first().innerText().catch(() => "")).trim()
      if (text.length < 80) failures.push(`${route}: only ${text.length} characters in <main>`)
    }
    expect(failures, failures.join("\n")).toEqual([])
  })

  test("links are real links: nav, the home index and the way back", async ({ page }) => {
    await page.goto("/", { waitUntil: "load" })
    await expect(page.locator("canvas")).toHaveCount(0)
    // Skip link → #content.
    await expect(page.getByRole("link", { name: "Skip to content" })).toHaveAttribute("href", "#content")

    // The home index: one "Open the … page" link per section, in nav order.
    const open = page.locator(".sg-index__open")
    await expect(open).toHaveCount(SECTION_ROUTES.length)
    expect(await open.evaluateAll((as) => as.map((a) => a.getAttribute("href")))).toEqual([...SECTION_ROUTES])

    // The nav loads the page as a new document.
    await page.getByRole("navigation", { name: "Sections" }).getByRole("link", { name: "Projects" }).click()
    await expect(page).toHaveURL(/\/projects$/)
    await expect(page.locator("#station-h1")).toContainText("Projects")
    // Project filter: inert without JS, every project listed.
    const filter = page.locator('[data-filter="all"]')
    if (await filter.count()) await expect(filter.locator("button").first()).toBeDisabled()

    await page.getByRole("contentinfo").getByRole("link", { name: "Back to the map" }).click()
    await expect(page).toHaveURL(/\/$/)
  })

  test("phone: the sheet's station links work without JS", async ({ page }) => {
    await page.setViewportSize(PHONE)
    await page.goto("/", { waitUntil: "load" })
    const sheet = page.getByRole("navigation", { name: "Stations" })
    await expect(sheet.getByRole("link")).toHaveCount(SECTION_ROUTES.length)
    await sheet.getByRole("link", { name: "Say hi" }).click()
    await expect(page).toHaveURL(/\/say-hi$/)
    await expect(page.locator("#station-h1")).toContainText("Say hi")
  })
})
