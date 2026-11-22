#!/usr/bin/env node
// Offline attribution of long tasks: node docs/screens/p6/attribute.mjs <x.cpuprofile> <apps/web/.next/static/chunks> [minMs]
// The profile comes from probe.mjs's longtasks suite (it carries p6.offsetMs + the long-task list).
// For every long task: total samples, then the functions of the scene chunk with the most
// inclusive time inside it (React's own frames are left out), each with a source snippet so the
// minified names can be read back to our modules.
import { readFileSync } from "node:fs"
const [file, chunkDir, minArg] = process.argv.slice(2)
const MIN = Number(minArg ?? 50)
const p = JSON.parse(readFileSync(file, "utf8"))
const { offsetMs, longtasks } = p.p6
const byId = new Map(p.nodes.map(n => [n.id, n]))
const parent = new Map(); for (const n of p.nodes) for (const c of n.children || []) parent.set(c, n.id)
let ts = p.startTime
const samples = p.samples.map((id, i) => { ts += p.timeDeltas[i]; return [ts / 1000 + offsetMs, id] })
const src = new Map()
const snippet = cf => {
  if (!cf.url.includes("/chunks/")) return ""
  const f = `${chunkDir}/${cf.url.replace(/^.*\/chunks\//, "")}`
  if (!src.has(f)) { try { src.set(f, readFileSync(f, "utf8").split("\n")) } catch { src.set(f, []) } }
  const line = src.get(f)[cf.lineNumber] || ""
  return line.slice(cf.columnNumber, cf.columnNumber + 110).replace(/\s+/g, " ")
}
// The biggest chunk is the scene (three + r3f + ours); the framework chunk is React.
for (const [start, dur] of longtasks.filter(([, d]) => d >= MIN)) {
  const inWin = samples.filter(([t]) => t >= start && t <= start + dur)
  const incl = new Map(), self = new Map()
  for (const [, id] of inWin) {
    const leaf = byId.get(id).callFrame
    const sk = leaf.url ? `${leaf.functionName || "(anon)"}@${leaf.url.replace(/^.*\/chunks\//, "")}:${leaf.lineNumber}:${leaf.columnNumber}` : leaf.functionName
    self.set(sk, [(self.get(sk)?.[0] || 0) + 0.1, leaf])
    const seen = new Set()
    for (let q = id; q !== undefined; q = parent.get(q)) {
      const cf = byId.get(q).callFrame
      if (!cf.url.includes("/chunks/")) continue
      const k = `${cf.functionName || "(anon)"}@${cf.url.replace(/^.*\/chunks\//, "")}:${cf.lineNumber}:${cf.columnNumber}`
      if (seen.has(k)) continue
      seen.add(k)
      incl.set(k, [(incl.get(k)?.[0] || 0) + 0.1, cf])
    }
  }
  console.log(`\n### task @${start} ms, ${dur} ms (${(inWin.length / 10).toFixed(0)} ms sampled)`)
  console.log("self:", [...self].sort((a, b) => b[1][0] - a[1][0]).slice(0, 6).map(([k, [v]]) => `${k.split("@")[0]} ${v.toFixed(0)}`).join(" · "))
  for (const [k, [v, cf]] of [...incl].sort((a, b) => b[1][0] - a[1][0]).slice(0, 40)) {
    if (v < dur * 0.04) continue
    console.log(`${v.toFixed(0).padStart(5)} ${k.padEnd(48)} | ${snippet(cf)}`)
  }
}
