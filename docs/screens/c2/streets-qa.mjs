// QA drawing of streets.bin (lane C2): street lights (amber squares) and car runs (white one-way, mint two-way halves; red dot = the driving direction's end).
//   node docs/screens/c2/streets-qa.mjs <streets.bin> <bounds.json> <out.svg> <out.png> [minX,minZ,maxX,maxZ]
import { readFileSync, writeFileSync } from "fs"
import { chromium } from "playwright"
const [bin, boundsPath, outSvg, outPng, crop] = process.argv.slice(2)
const b = readFileSync(bin)
const n = b.readUInt32LE(4), m = b.readUInt32LE(8)
const i16 = (o) => b.readInt16LE(o)
const lx = [], lz = []
for (let i = 0; i < n; i++) { lx.push(i16(12 + 2 * i)); lz.push(i16(12 + 2 * n + 2 * i)) }
const base = 12 + 4 * n
const runs = []
for (let i = 0; i < m; i++) runs.push({ ax: i16(base + 2 * i), az: i16(base + 2 * m + 2 * i), bx: i16(base + 4 * m + 2 * i), bz: i16(base + 6 * m + 2 * i), lanes: b[base + 8 * m + i], half: b[base + 9 * m + i] })
const bounds = JSON.parse(readFileSync(boundsPath, "utf8"))
let [x0, z0, x1, z1] = crop ? crop.split(",").map(Number) : [bounds.bbox.minX, bounds.bbox.minZ, bounds.bbox.maxX, bounds.bbox.maxZ]
const W = 1400, s = W / (x1 - x0), H = Math.round((z1 - z0) * s)
const P = (x, z) => `${((x - x0) * s).toFixed(1)},${((z - z0) * s).toFixed(1)}`
let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><rect width="100%" height="100%" fill="#050607"/>`
svg += `<polygon points="${bounds.clip.map(([x, z]) => P(x, z)).join(" ")}" fill="#0C0E10" stroke="#4FD1B5" stroke-width="1"/>`
const r = Math.max(0.6, s * 3)
for (let i = 0; i < n; i++) if (lx[i] >= x0 && lx[i] <= x1 && lz[i] >= z0 && lz[i] <= z1) svg += `<rect x="${((lx[i] - x0) * s - r / 2).toFixed(1)}" y="${((lz[i] - z0) * s - r / 2).toFixed(1)}" width="${r}" height="${r}" fill="#E8A33D"/>`
for (const q of runs) {
  const col = q.half ? "#9fd" : "#fff"
  svg += `<line x1="${P(q.ax, q.az).split(",")[0]}" y1="${P(q.ax, q.az).split(",")[1]}" x2="${P(q.bx, q.bz).split(",")[0]}" y2="${P(q.bx, q.bz).split(",")[1]}" stroke="${col}" stroke-width="${crop ? 1.5 : 0.8}" opacity="0.8"/>`
  if (crop) { const mx = (q.ax + q.bx) / 2, mz = (q.az + q.bz) / 2, dx = q.bx - q.ax, dz = q.bz - q.az, l = Math.hypot(dx, dz); svg += `<circle cx="${P(q.bx - dx / l * 15, q.bz - dz / l * 15).split(",")[0]}" cy="${P(q.bx - dx / l * 15, q.bz - dz / l * 15).split(",")[1]}" r="3" fill="red"/>` }
}
svg += `</svg>`
writeFileSync(outSvg, svg)
const br = await chromium.launch(); const pg = await br.newPage({ viewport: { width: W, height: H } })
await pg.setContent(svg); await pg.screenshot({ path: outPng }); await br.close()
console.log(n, m, W, H)
