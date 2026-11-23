// Lane MB spike: probe our trip on the running preview (3200): segments of the About → Experience trip.
import { chromium } from "playwright"
const b = await chromium.launch({ channel: "chromium", args: ["--use-angle=metal", "--ignore-gpu-blocklist", "--enable-gpu"] })
const p = await b.newPage({ viewport: { width: 1440, height: 900 } })
await p.goto("http://localhost:3200/", { waitUntil: "load", timeout: 120000 })
await p.waitForTimeout(6000)
await p.screenshot({ path: process.argv[2] })
await p.evaluate(() => window.__travel.start("/experience", { paused: true }))
await p.waitForTimeout(800)
console.log(JSON.stringify(await p.evaluate(() => window.__travel.trips().slice(-1)[0]), null, 0))
await b.close()
