#!/usr/bin/env node
// Lighthouse (the repo's lighthouse 13.6.0 from @lhci/cli) on a running server, mobile preset
// (simulated 4× CPU, slow 4G), Playwright's Chromium (headless). Writes <outDir>/lh-<route>.json
// (the summary below) and prints it.   node docs/screens/p6/lh.mjs <baseUrl> <outDir> / /about
import { execFileSync } from "node:child_process"
import { readFileSync, writeFileSync, mkdirSync, rmSync } from "node:fs"
import path from "node:path"
import { chromium } from "playwright"
const [base, outDir, ...routes] = process.argv.slice(2)
mkdirSync(outDir, { recursive: true })
const ROOT = new URL("../../../", import.meta.url).pathname
for (const r of routes.length ? routes : ["/"]) {
  const name = r === "/" ? "home" : r.replace(/\//g, "_").replace(/^_/, "")
  const raw = path.join(outDir, `lh-${name}.raw.json`)
  execFileSync(path.join(ROOT, "node_modules/.bin/lighthouse"), [base + r, "--only-categories=performance", "--output=json", `--output-path=${raw}`, "--quiet", "--chrome-flags=--headless=new"], { env: { ...process.env, CHROME_PATH: chromium.executablePath() }, stdio: "inherit" })
  const j = JSON.parse(readFileSync(raw, "utf8"))
  const a = j.audits
  const items = id => a[id]?.details?.items ?? []
  const sum = {
    url: r, lighthouse: j.lighthouseVersion, formFactor: j.configSettings.formFactor, throttling: j.configSettings.throttlingMethod,
    cpuSlowdown: j.configSettings.throttling.cpuSlowdownMultiplier,
    performance: Math.round(j.categories.performance.score * 100),
    fcp: a["first-contentful-paint"].displayValue, lcp: a["largest-contentful-paint"].displayValue,
    tbt: a["total-blocking-time"].displayValue, si: a["speed-index"].displayValue, cls: a["cumulative-layout-shift"].displayValue,
    tti: a.interactive?.displayValue ?? null,
    longTasks: items("long-tasks").map(t => ({ url: String(t.url).replace(base, ""), start: Math.round(t.startTime), duration: Math.round(t.duration) })),
    mainThread: items("mainthread-work-breakdown").map(t => [t.groupLabel ?? t.group, Math.round(t.duration)]),
    bootup: items("bootup-time").slice(0, 6).map(t => ({ url: String(t.url).replace(base, ""), total: Math.round(t.total), scripting: Math.round(t.scripting), parse: Math.round(t.scriptParseCompile) })),
  }
  writeFileSync(path.join(outDir, `lh-${name}.json`), JSON.stringify(sum, null, 1) + "\n")
  rmSync(raw)
  console.log(JSON.stringify({ ...sum, longTasks: `${sum.longTasks.length} tasks, Σ ${sum.longTasks.reduce((s, t) => s + t.duration, 0)} ms` }))
}
