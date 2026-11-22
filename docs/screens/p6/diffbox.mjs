// Bounding box + heat image of differing pixels between two PNGs (via a Playwright page).
import { chromium } from "playwright"
import { readFileSync, writeFileSync } from "node:fs"
const [a, b, out] = process.argv.slice(2)
const br = await chromium.launch()
const p = await br.newPage()
const du = f => `data:image/png;base64,${readFileSync(f).toString("base64")}`
const r = await p.evaluate(async ([da, db]) => {
  const load = s => new Promise(r => { const i = new Image(); i.onload = () => r(i); i.src = s })
  const [ia, ib] = await Promise.all([load(da), load(db)])
  const c = document.createElement("canvas"); c.width = ia.width; c.height = ia.height
  const x = c.getContext("2d"); x.drawImage(ia, 0, 0); const A = x.getImageData(0, 0, c.width, c.height)
  x.drawImage(ib, 0, 0); const B = x.getImageData(0, 0, c.width, c.height)
  let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1, n = 0, maxD = 0, big = 0
  const rows = new Map()
  for (let i = 0; i < A.data.length; i += 4) {
    const d = Math.abs(A.data[i] - B.data[i]) + Math.abs(A.data[i + 1] - B.data[i + 1]) + Math.abs(A.data[i + 2] - B.data[i + 2])
    const px = (i / 4) % c.width, py = Math.floor(i / 4 / c.width)
    if (d > maxD) maxD = d
    if (d > 6) big++
    if (d > 0) { n++; x0 = Math.min(x0, px); x1 = Math.max(x1, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py); const k = Math.floor(py / 50) * 50; rows.set(k, (rows.get(k) || 0) + 1)
      B.data[i] = 255; B.data[i + 1] = 0; B.data[i + 2] = 255 }
  }
  x.putImageData(B, 0, 0)
  return { n, maxChannelSum: maxD, over6: big, box: [x0, y0, x1, y1], rows: [...rows].sort((p, q) => p[0] - q[0]), png: c.toDataURL("image/png") }
}, [du(a), du(b)])
if (out) writeFileSync(out, Buffer.from(r.png.split(",")[1], "base64"))
delete r.png
console.log(JSON.stringify(r))
await br.close()
