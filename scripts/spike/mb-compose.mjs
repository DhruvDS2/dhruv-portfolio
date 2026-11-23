// Lane MB spike: compose two 1440×900 stills side by side with captions (browser-rendered, no image libs).
//   node scripts/spike/mb-compose.mjs <out.png> <a.png> "<caption a>" <b.png> "<caption b>"
import { chromium } from "playwright"
import { readFile } from "node:fs/promises"
const [out, a, ca, b, cb] = process.argv.slice(2)
const br = await chromium.launch()
const p = await br.newPage({ viewport: { width: 1440, height: 520 } })
const d = async (f) => (await readFile(f)).toString("base64")
await p.setContent(`<body style="margin:0;background:#0b0c0e;font:12px ui-monospace,monospace;color:#cfd3d8;display:flex">
${[[ca, await d(a)], [cb, await d(b)]].map(([t, x]) => `<figure style="margin:0;width:720px"><figcaption style="padding:8px 10px;height:20px;letter-spacing:.08em">${t}</figcaption>
<img style="width:720px;height:450px;display:block" src="data:image/png;base64,${x}"></figure>`).join("")}</body>`)
await p.waitForTimeout(200)
await p.screenshot({ path: out, fullPage: true })
await br.close()
