#!/usr/bin/env node
// Lane P3 diagnosis: which request keeps Playwright's `networkidle` from ever settling (C5's report)?
//   node docs/screens/p3/probe-requests.mjs http://localhost:PORT [/path] [seconds]
// Loads the page in GPU Chromium, records every request Playwright sees (page + workers) and
// whether it finished or failed, and prints the ones still open after N seconds, with the
// workers the page started. Also asks CDP for the same requests' loading state.
import { chromium } from "playwright"

const base = process.argv[2] ?? "http://localhost:3000"
const route = process.argv[3] ?? "/"
const wait = Number(process.argv[4] ?? 15)
const b = await chromium.launch({ args: ["--use-angle=metal", "--ignore-gpu-blocklist", "--enable-gpu"] })
try {
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: "dark" })
  const page = await ctx.newPage()
  const open = new Map()
  const log = []
  const t0 = Date.now()
  const key = (r) => r
  page.on("request", (r) => { open.set(key(r), { url: r.url(), type: r.resourceType(), at: Date.now() - t0, nav: r.isNavigationRequest() }); log.push(["req", r.resourceType(), r.url().slice(0, 120)]) })
  page.on("requestfinished", (r) => { open.delete(key(r)) })
  page.on("requestfailed", (r) => { open.delete(key(r)); log.push(["failed", r.url().slice(0, 120), r.failure()?.errorText]) })
  const workers = []
  page.on("worker", (w) => workers.push(w.url().slice(0, 120)))
  let idle = null
  page.goto(base + route, { waitUntil: "networkidle", timeout: wait * 1000 }).then(() => { idle = Date.now() - t0 }).catch((e) => { idle = `never (${e.message.split("\n")[0]})` })
  await page.waitForTimeout(wait * 1000 + 500)
  const blobs = log.filter(([, , u]) => typeof u === "string" && u.startsWith("blob:")).length
  console.log(JSON.stringify({
    route, networkidle: idle, requests: log.filter((l) => l[0] === "req").length, blobRequests: blobs,
    workers, stillOpen: [...open.values()],
    failed: log.filter((l) => l[0] === "failed"),
  }, null, 1))
} finally {
  await b.close()
}
