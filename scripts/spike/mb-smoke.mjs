// Lane MB spike: smoke test of /dev/mapbox. Logs console warnings/errors and contacted HOSTNAMES only
// (never full URLs: Mapbox URLs carry the access token).
import { chromium } from "playwright"
const url = process.argv[2] ?? "http://localhost:3310/dev/mapbox"
const out = process.argv[3]
const b = await chromium.launch({ channel: "chromium", args: ["--use-angle=metal", "--ignore-gpu-blocklist", "--enable-gpu"] })
const p = await b.newPage({ viewport: { width: 1440, height: 900 } })
const hosts = new Set()
p.on("request", (r) => { try { hosts.add(new URL(r.url()).hostname) } catch {} })
p.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") console.log("[console]", m.type(), m.text().replace(/pk\.[A-Za-z0-9._-]+/g, "<token>").slice(0, 300)) })
p.on("pageerror", (e) => console.log("[pageerror]", e.message.slice(0, 300)))
await p.goto(url, { waitUntil: "load", timeout: 120000 })
await p.waitForFunction(() => window.__mb?.ready, null, { timeout: 60000 }).catch(() => console.log("not ready"))
await p.waitForTimeout(1500)
if (out) await p.screenshot({ path: out })
console.log("hosts:", [...hosts].join(", "))
await b.close()
