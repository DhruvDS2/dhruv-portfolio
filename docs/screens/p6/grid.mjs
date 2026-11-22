#!/usr/bin/env node
// Contact sheet: node docs/screens/p6/grid.mjs <out.png> <title> <rowLabel>=<png>,<png>... [<rowLabel>=...]
import { chromium } from "playwright"
import { readFileSync } from "node:fs"
import path from "node:path"
const [out, title, ...rows] = process.argv.slice(2)
const uri = f => `data:image/png;base64,${readFileSync(f).toString("base64")}`
let html = `<html><body style="margin:0;background:#111;color:#ddd;font:12px ui-monospace,Menlo,monospace"><h1 style="font-size:14px;padding:8px 8px 0;margin:0">${title}</h1>`
for (const r of rows) {
  const k = r.indexOf("="), label = r.slice(0, k), files = r.slice(k + 1)
  html += `<div style="white-space:nowrap;padding:8px"><div style="padding:0 0 4px">${label}</div>`
  for (const f of files.split(",")) html += `<figure style="margin:0 8px 0 0;display:inline-block;vertical-align:top"><img src="${uri(f)}" style="height:${/mobile|phone/.test(f) ? 380 : 260}px"/><figcaption>${path.basename(f, ".png")}</figcaption></figure>`
  html += `</div>`
}
const b = await chromium.launch()
const p = await b.newPage({ viewport: { width: 800, height: 600 } })
await p.setContent(html + "</body></html>", { waitUntil: "load" })
await p.screenshot({ path: out, fullPage: true })
await b.close()
