#!/usr/bin/env node
/**
 * verify.mjs: the whole release check in one command (lane P3, TASKS M3).
 *
 *   node scripts/verify.mjs [options]          (root script once Lane I adds it: npm run verify)
 *
 *   1. typecheck                 npm run typecheck
 *   2. build                     npm run build (production)
 *   3. data checks, offline      packages/city/src/travel/selfcheck.mjs, scripts/data/check-orientation.mjs,
 *                                scripts/data/globe.mjs (rebuilt to a temp file, must match the committed
 *                                globe.bin byte for byte), scripts/data/travel.mjs (needs data-raw/gtfs; its
 *                                outputs are restored afterwards and travel.json must come out identical).
 *                                Every one runs with fetch() and outbound sockets disabled: no network.
 *   4. server                    `next start` on a free port (never 3200), under the shared lock
 *                                <repo>/.worktrees/.devserver.lock (one server across all lanes)
 *   5. Playwright                the whole tests/ suite against it (BASE_URL)
 *   6. Lighthouse                mobile preset (simulated 4× CPU, slow 4G), Playwright's Chromium:
 *                                "/" and "/about" (night theme, ?theme=dark) against the TASKS M3 budgets
 *                                (perf ≥ 85, a11y ≥ 95, best practices ≥ 95, SEO ≥ 95), and a11y ≥ 95 by day
 *                                on both (--lh-all: also every other section page in both themes)
 *   7. teardown                  stops the server by its port, removes the lock (only if it took it)
 *   8. summary                   one line per step; exit 1 if anything failed
 *
 * Options
 *   --skip-build        reuse apps/web/.next (steps 1–2 skipped)
 *   --skip-data         skip step 3
 *   --skip-tests        skip step 5          --grep <re>   only the Playwright tests matching <re>
 *   --skip-lighthouse   skip step 6          --lh-runs N   runs per route for the budgets (median; default 1,
 *                                                          and a perf miss on 1 run is re-run twice)
 *   --lh-all            Lighthouse a11y on every section page in both themes too
 *   --port N            server port (default: a free one; 3200 is refused)
 *   --owner NAME        written to <lock>/owner (default "verify")
 *   --have-lock         the caller already holds the lock: don't take or remove it
 *   --lock-wait S       seconds to wait for the lock (default 1800)
 *
 * Localhost only. Installs nothing. Writes only under node_modules/.cache/verify/ (git-ignored).
 */
import { spawn, spawnSync } from "node:child_process"
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import net from "node:net"
import os from "node:os"
import path from "node:path"

const ROOT = new URL("../", import.meta.url).pathname.replace(/\/$/, "")
const WEB = path.join(ROOT, "apps/web")
const BIN = path.join(ROOT, "node_modules/.bin")
const OUT = path.join(ROOT, "node_modules/.cache/verify")
mkdirSync(OUT, { recursive: true })

// ── options ──────────────────────────────────────────────────────────────────
const argv = process.argv.slice(2)
const flag = (n) => argv.includes(`--${n}`)
const opt = (n, d) => {
  const i = argv.indexOf(`--${n}`)
  return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[i + 1] : d
}
const PORT_ARG = opt("port", null)
const OWNER = opt("owner", "verify")
const LH_RUNS = Math.max(1, Number(opt("lh-runs", "1")) || 1)
const LOCK_WAIT_S = Number(opt("lock-wait", "1800")) || 1800
const BUDGET = { performance: 85, accessibility: 95, "best-practices": 95, seo: 95 }
// Themes (city final run, decision 7): the site follows prefers-color-scheme on a first visit and
// Lighthouse's Chrome reports "light", so each run names its theme with C5's one-visit `?theme=`
// override (never saved). Budgets run in the night look (the identity); a11y also runs by day.
const BUDGET_ROUTES = ["/", "/about"]
const A11Y_ROUTES = ["/projects", "/experience", "/interests", "/life", "/say-hi"]
const withTheme = (route, theme) => `${route}?theme=${theme}`

// ── output ───────────────────────────────────────────────────────────────────
const results = [] // { step, ok, detail, ms }
const t0 = Date.now()
const log = (...a) => console.log("[verify]", ...a)
function record(step, ok, detail, started) {
  results.push({ step, ok, detail, ms: Date.now() - started })
  log(`${ok ? "PASS" : ok === null ? "SKIP" : "FAIL"}  ${step}${detail ? `: ${detail}` : ""}`)
}

/** Runs a command with inherited output; resolves to its exit code. */
function run(cmd, args, { cwd = ROOT, env = {} } = {}) {
  return new Promise((resolve) => {
    const p = spawn(cmd, args, { cwd, env: { ...process.env, ...env }, stdio: "inherit" })
    p.on("exit", (code, sig) => resolve(code ?? (sig ? 128 : 1)))
    p.on("error", () => resolve(127))
  })
}

// Offline guard for the data scripts: fetch() throws and sockets may only reach localhost.
const OFFLINE = "data:text/javascript," + encodeURIComponent(`
import net from "node:net";
globalThis.fetch = async (u) => { throw new Error("verify: network is off (fetch " + u + ")") };
const connect = net.Socket.prototype.connect;
net.Socket.prototype.connect = function (...a) {
  const o = typeof a[0] === "object" && a[0] !== null ? a[0] : { port: a[0], host: typeof a[1] === "string" ? a[1] : "localhost" };
  const h = o.path ? "localhost" : (o.host ?? "localhost");
  if (!["localhost", "127.0.0.1", "::1"].includes(h)) throw new Error("verify: network is off (" + h + ")");
  return connect.apply(this, a);
};`)
const node = (script, args = []) => run(process.execPath, ["--import", OFFLINE, script, ...args])
/** Like node(), but tees stderr so a missing git-ignored raw input (data-raw/…) can be told from a failure. */
function nodeTee(script, args = []) {
  return new Promise((resolve) => {
    let err = ""
    const p = spawn(process.execPath, ["--import", OFFLINE, script, ...args], { cwd: ROOT, stdio: ["ignore", "inherit", "pipe"] })
    p.stderr.on("data", (b) => { err += b; process.stderr.write(b) })
    p.on("exit", (code) => resolve({ code: code ?? 1, err }))
    p.on("error", () => resolve({ code: 127, err }))
  })
}
const missingRaw = (err) => err.match(/(data-raw\/[\w./-]+) missing/)?.[1] ?? null

// ── the lock ─────────────────────────────────────────────────────────────────
function lockPath() {
  const r = spawnSync("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"], { cwd: ROOT, encoding: "utf8" })
  const common = r.status === 0 ? r.stdout.trim() : path.join(ROOT, ".git")
  return path.join(path.dirname(common), ".worktrees", ".devserver.lock")
}
const LOCK = lockPath()
let lockTaken = false
async function takeLock() {
  if (flag("have-lock")) return true
  mkdirSync(path.dirname(LOCK), { recursive: true })
  const until = Date.now() + LOCK_WAIT_S * 1000
  let said = false
  for (;;) {
    try {
      mkdirSync(LOCK)
      writeFileSync(path.join(LOCK, "owner"), `${OWNER}\n`)
      writeFileSync(path.join(LOCK, "since"), `${Math.floor(Date.now() / 1000)}\n`)
      lockTaken = true
      return true
    } catch {
      if (!said) {
        let who = "?"
        try { who = readFileSync(path.join(LOCK, "owner"), "utf8").trim() } catch {}
        log(`waiting for the server lock (held by ${who}): ${LOCK}`)
        said = true
      }
      if (Date.now() > until) return false
      await new Promise((r) => setTimeout(r, 500))
    }
  }
}
function releaseLock() {
  if (!lockTaken) return
  rmSync(LOCK, { recursive: true, force: true })
  lockTaken = false
}

// ── the server ───────────────────────────────────────────────────────────────
function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer()
    s.unref()
    s.on("error", reject)
    s.listen(0, "127.0.0.1", () => {
      const { port } = s.address()
      s.close(() => resolve(port))
    })
  })
}
let server = null
let serverPort = 0
async function startServer() {
  serverPort = PORT_ARG ? Number(PORT_ARG) : await freePort()
  while (serverPort === 3200) serverPort = await freePort()
  if (Number(PORT_ARG) === 3200) throw new Error("port 3200 is reserved")
  server = spawn(path.join(BIN, "next"), ["start", "-p", String(serverPort)], {
    cwd: WEB, env: { ...process.env, NODE_ENV: "production" }, stdio: ["ignore", "pipe", "pipe"], detached: true,
  })
  const logFile = path.join(OUT, "server.log")
  writeFileSync(logFile, "")
  const append = (b) => { try { writeFileSync(logFile, b, { flag: "a" }) } catch {} }
  server.stdout.on("data", append)
  server.stderr.on("data", append)
  const base = `http://localhost:${serverPort}`
  const until = Date.now() + 60_000
  while (Date.now() < until) {
    if (server.exitCode !== null) throw new Error(`next start exited (${server.exitCode}); see ${logFile}`)
    try {
      const r = await fetch(base + "/", { redirect: "manual" })
      if (r.status === 200) return base
    } catch {}
    await new Promise((r) => setTimeout(r, 500))
  }
  throw new Error(`no answer on ${base} after 60 s; see ${logFile}`)
}
function pidsOnPort(port) {
  const r = spawnSync("lsof", ["-ti", `tcp:${port}`, "-sTCP:LISTEN"], { encoding: "utf8" })
  return r.status === 0 ? r.stdout.split(/\s+/).filter(Boolean).map(Number) : []
}
async function stopServer() {
  if (!serverPort) return
  // By the port only (never by process name): the listener, then whatever we spawned.
  for (const pid of pidsOnPort(serverPort)) { try { process.kill(pid, "SIGTERM") } catch {} }
  if (server && server.exitCode === null) { try { process.kill(-server.pid, "SIGTERM") } catch {} }
  for (let i = 0; i < 20 && pidsOnPort(serverPort).length; i++) await new Promise((r) => setTimeout(r, 250))
  for (const pid of pidsOnPort(serverPort)) { try { process.kill(pid, "SIGKILL") } catch {} }
  serverPort = 0
  server = null
}

let tornDown = false
async function teardown() {
  if (tornDown) return
  tornDown = true
  await stopServer()
  releaseLock()
}
for (const sig of ["SIGINT", "SIGTERM"]) {
  process.on(sig, async () => {
    log(`${sig}: tearing down`)
    await teardown()
    process.exit(130)
  })
}

// ── Lighthouse ───────────────────────────────────────────────────────────────
async function chromePath() {
  const { chromium } = await import("playwright")
  return chromium.executablePath()
}
async function lighthouse(base, route, categories, tag) {
  const name = (route.split("?")[0] === "/" ? "home" : route.split("?")[0].replace(/\//g, "_").replace(/^_/, "")) + (route.includes("theme=light") ? "-light" : "")
  const file = path.join(OUT, `lh-${name}-${tag}.json`)
  // Machine load next to every number (simulated throttling still shifts with a busy CPU).
  const load = os.loadavg()[0].toFixed(1)
  const code = await run(path.join(BIN, "lighthouse"), [
    base + route, `--only-categories=${categories.join(",")}`, "--output=json", `--output-path=${file}`, "--quiet",
    "--chrome-flags=--headless=new",
  ], { env: { CHROME_PATH: await chromePath() } })
  if (code !== 0 || !existsSync(file)) return null
  const j = JSON.parse(readFileSync(file, "utf8"))
  const scores = Object.fromEntries(Object.entries(j.categories).map(([k, v]) => [k, Math.round((v.score ?? 0) * 100)]))
  const failed = Object.values(j.categories)
    .filter((c) => c.id === "accessibility")
    .flatMap((c) => c.auditRefs.filter((r) => r.weight > 0 && j.audits[r.id]?.score === 0).map((r) => r.id))
  return { route, scores, failedA11y: failed, tbt: j.audits["total-blocking-time"]?.displayValue, lcp: j.audits["largest-contentful-paint"]?.displayValue, load }
}
const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s[Math.floor(s.length / 2)] }

// ── main ─────────────────────────────────────────────────────────────────────
async function main() {
  // 1–2. typecheck + build
  if (flag("skip-build")) {
    record("typecheck", null, "--skip-build", Date.now())
    record("build", null, "--skip-build", Date.now())
  } else {
    let s = Date.now()
    record("typecheck", (await run("npm", ["run", "typecheck"])) === 0, "", s)
    s = Date.now()
    record("build", (await run("npm", ["run", "build"])) === 0, "", s)
  }

  // 3. data checks (offline)
  if (flag("skip-data")) record("data checks", null, "--skip-data", Date.now())
  else {
    let s = Date.now()
    record("data: travel selfcheck", (await node("packages/city/src/travel/selfcheck.mjs")) === 0, "", s)
    s = Date.now()
    const co = await nodeTee("scripts/data/check-orientation.mjs")
    const raw = co.code !== 0 ? missingRaw(co.err) : null
    if (raw) record("data: check-orientation", null, `${raw} not present (git-ignored raw data; copy it from a checkout that ran npm run data)`, s)
    else record("data: check-orientation", co.code === 0, co.code ? `exit ${co.code}` : "", s)
    s = Date.now()
    const tmpGlobe = path.join(os.tmpdir(), `verify-globe-${process.pid}.bin`)
    const g = await node("scripts/data/globe.mjs", ["--out", tmpGlobe, "--quiet"])
    const same = g === 0 && existsSync(tmpGlobe) && readFileSync(tmpGlobe).equals(readFileSync(path.join(WEB, "public/data/globe.bin")))
    rmSync(tmpGlobe, { force: true })
    record("data: globe.mjs", g === 0 && same, g !== 0 ? `exit ${g}` : same ? "rebuilt globe.bin is identical" : "rebuilt globe.bin differs from the committed one", s)
    s = Date.now()
    if (!existsSync(path.join(ROOT, "data-raw/gtfs/stops.txt"))) {
      record("data: travel.mjs", null, "data-raw/gtfs not present (git-ignored raw feed)", s)
    } else {
      const outs = ["apps/web/public/data/travel.json", "docs/screens/t1/summary.txt", "docs/screens/t1/paths.svg"].map((f) => path.join(ROOT, f))
      const before = outs.map((f) => (existsSync(f) ? readFileSync(f) : null))
      const code = await node("scripts/data/travel.mjs")
      const after = existsSync(outs[0]) ? readFileSync(outs[0]) : null
      const identical = !!before[0] && !!after && before[0].equals(after)
      outs.forEach((f, i) => { if (before[i]) writeFileSync(f, before[i]); else rmSync(f, { force: true }) })
      record("data: travel.mjs", code === 0 && identical, code !== 0 ? `exit ${code}` : identical ? "travel.json reproduces byte for byte (outputs restored)" : "travel.json differs from the committed one (outputs restored)", s)
    }
  }

  const buildOk = results.filter((r) => r.step === "build").every((r) => r.ok !== false)
  if (!buildOk) { record("server", false, "no build", Date.now()); return }
  if (flag("skip-tests") && flag("skip-lighthouse")) return

  // 4. server under the lock
  let s = Date.now()
  if (!(await takeLock())) { record("server", false, `lock still held after ${LOCK_WAIT_S} s: ${LOCK}`, s); return }
  let base
  try {
    base = await startServer()
    record("server", true, `${base} (next start, lock ${lockTaken ? `taken as "${OWNER}"` : "held by caller"})`, s)
  } catch (e) {
    record("server", false, e.message, s)
    return
  }

  // 5. Playwright
  if (flag("skip-tests")) record("playwright", null, "--skip-tests", Date.now())
  else {
    s = Date.now()
    const json = path.join(OUT, "playwright.json")
    const grep = opt("grep", null)
    const code = await run(path.join(BIN, "playwright"), ["test", "--reporter=list,json", ...(grep ? ["--grep", grep] : [])], {
      env: { BASE_URL: base, PLAYWRIGHT_JSON_OUTPUT_NAME: json },
    })
    let detail = `exit ${code}`
    try {
      const st = JSON.parse(readFileSync(json, "utf8")).stats
      detail = `${st.expected} passed, ${st.unexpected} failed, ${st.flaky} flaky, ${st.skipped} skipped`
      const failedTitles = []
      const walk = (suite, trail) => {
        for (const sp of suite.specs ?? []) for (const t of sp.tests ?? []) if (t.status === "unexpected") failedTitles.push([...trail, sp.title].filter(Boolean).join(" › "))
        for (const sub of suite.suites ?? []) walk(sub, [...trail, sub.title])
      }
      for (const su of JSON.parse(readFileSync(json, "utf8")).suites ?? []) walk(su, [])
      if (failedTitles.length) detail += `\n        ✗ ${failedTitles.join("\n        ✗ ")}`
    } catch {}
    record("playwright", code === 0, detail, s)
  }

  // 6. Lighthouse
  if (flag("skip-lighthouse")) record("lighthouse", null, "--skip-lighthouse", Date.now())
  else {
    for (const route of BUDGET_ROUTES) {
      s = Date.now()
      const cats = Object.keys(BUDGET)
      const runs = []
      const url = withTheme(route, "dark")
      for (let i = 0; i < LH_RUNS; i++) { const r = await lighthouse(base, url, cats, `run${i + 1}`); if (r) runs.push(r) }
      if (runs.length === 1 && runs[0].scores.performance < BUDGET.performance) {
        log(`${route}: performance ${runs[0].scores.performance} on one run; two more for the median`)
        for (let i = 1; i < 3; i++) { const r = await lighthouse(base, url, cats, `run${i + 1}`); if (r) runs.push(r) }
      }
      if (!runs.length) { record(`lighthouse ${route}`, false, "lighthouse did not run", s); continue }
      const med = Object.fromEntries(cats.map((c) => [c, median(runs.map((r) => r.scores[c]))]))
      const miss = cats.filter((c) => med[c] < BUDGET[c])
      const a11yFails = [...new Set(runs.flatMap((r) => r.failedA11y))]
      record(`lighthouse ${route} (dark)`, miss.length === 0,
        `perf ${med.performance} · a11y ${med.accessibility} · BP ${med["best-practices"]} · SEO ${med.seo}` +
        ` (${runs.length} run${runs.length > 1 ? "s, median" : ""}; TBT ${runs.map((r) => r.tbt).join("/")}; load ${runs.map((r) => r.load).join("/")} on ${os.cpus().length} cores)` +
        (miss.length ? ` · under budget: ${miss.join(", ")}` : "") + (a11yFails.length ? ` · a11y audits failing: ${a11yFails.join(", ")}` : ""), s)
    }
    // By default only the day look of the budget routes; --lh-all adds every other section in both
    // themes (the Playwright a11y suite already runs axe on all of them in both themes).
    const a11yRuns = [
      ...BUDGET_ROUTES.map((r) => [r, "light"]),
      ...(flag("lh-all") ? A11Y_ROUTES.flatMap((r) => [[r, "dark"], [r, "light"]]) : []),
    ]
    for (const [route, theme] of a11yRuns) {
      s = Date.now()
      const r = await lighthouse(base, withTheme(route, theme), ["accessibility"], "a11y")
      const step = `lighthouse a11y ${route} (${theme})`
      if (!r) { record(step, false, "lighthouse did not run", s); continue }
      record(step, r.scores.accessibility >= BUDGET.accessibility,
        `a11y ${r.scores.accessibility}${r.failedA11y.length ? ` · failing: ${r.failedA11y.join(", ")}` : ""}`, s)
    }
  }
}

let crashed = null
try { await main() } catch (e) { crashed = e }
await teardown()
if (crashed) record("verify", false, crashed.stack ?? String(crashed), Date.now())

// 8. summary
const failed = results.filter((r) => r.ok === false)
const lines = results.map((r) => `  ${r.ok ? "PASS" : r.ok === null ? "SKIP" : "FAIL"}  ${r.step.padEnd(38)} ${(r.ms / 1000).toFixed(1).padStart(6)} s  ${r.detail ?? ""}`)
console.log(`\n[verify] summary (${((Date.now() - t0) / 1000).toFixed(0)} s)\n${lines.join("\n")}\n[verify] ${failed.length ? `${failed.length} FAILED` : "ALL PASSED"}`)
writeFileSync(path.join(OUT, "summary.json"), JSON.stringify({ at: new Date().toISOString(), results }, null, 1) + "\n")
process.exit(failed.length ? 1 : 0)
