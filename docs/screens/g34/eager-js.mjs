#!/usr/bin/env node
// Eager JS for a prerendered route (lane G3/G4): sums the gzip size of every <script src> chunk
// in .next/server/app/<route>.html and checks whether three.js is among them.
//   node docs/screens/g34/eager-js.mjs about   (after `npm run build`)
import { readFileSync, existsSync } from "node:fs"
import { gzipSync } from "node:zlib"
import path from "node:path"

const ROOT = new URL("../../../", import.meta.url).pathname
const route = process.argv[2] ?? "about"
const NEXT = path.join(ROOT, "apps/web/.next")
const html = readFileSync(path.join(NEXT, "server/app", `${route}.html`), "utf8")
const srcs = [...new Set([...html.matchAll(/<script[^>]+src="([^"]+)"/g)].map((m) => m[1]))]
let raw = 0
let gz = 0
let three = []
for (const s of srcs) {
  const f = path.join(NEXT, s.replace(/^\/_next\//, ""))
  if (!existsSync(f)) continue
  const buf = readFileSync(f)
  raw += buf.length
  gz += gzipSync(buf).length
  const txt = buf.toString("utf8")
  // three.js markers: its REVISION export and WebGLRenderer
  if (/WebGLRenderer|REVISION\s*=\s*"\d+"/.test(txt)) three.push(path.basename(f))
}
console.log(JSON.stringify({ route, scripts: srcs.length, rawKB: +(raw / 1024).toFixed(1), gzipKB: +(gz / 1024).toFixed(1), threeInEager: three }, null, 2))
