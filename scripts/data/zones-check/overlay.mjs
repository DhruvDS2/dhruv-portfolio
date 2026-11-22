#!/usr/bin/env node
/**
 * zones-check/overlay.mjs — top-down proof that the zone edges sit on their streets
 * (zones v2, Lane D). Zone rendering (Lane E) isn't built yet, so this draws, north-up in the
 * shared projection:
 *   - every Manhattan building footprint (data-raw/buildings.geojson, 5zhs-2jue, true polygons)
 *   - the zone fills + edges from apps/web/public/data/zones.json (what the app will load)
 *   - the CSCL street centrelines each edge was built from (white dashes, from zones.mjs)
 *   - the Central Park property line (enfh-gkve M010, green dashes) and the ZONES anchors (dots)
 * and saves docs/screens/zd/overlay.png plus zoomed crops. Equivalent to ?gap=0 seen from above:
 * at gap 0 the street layer sits on the ground plane, and this is that plane without the camera.
 *
 *   node scripts/data/zones-check/overlay.mjs    (run from the repo root so `playwright` resolves)
 */
import { readFile, writeFile, mkdir } from "fs/promises"
import path from "path"
import { chromium } from "playwright"
import polygonClipping from "polygon-clipping"
import { project, LON0, LAT0, K, cosLat } from "../projection.mjs"
import { buildZones, loadZoneDefs, multiArea, pointInRing, PARK_RAW } from "../zones.mjs"

const ROOT = new URL("../../../", import.meta.url).pathname
const OUT = path.join(ROOT, "docs/screens/zd")

// Views: [south, west, north, east] lat/lon bounds and the image width; height follows.
const VIEWS = [
  { name: "overlay",        title: "Zones v2 over the building footprints (Battery → 112th St)", bounds: [40.6985, -74.0215, 40.8065, -73.9265], width: 1300 },
  { name: "crop-canal-chambers", title: "Canal St + Manhattan Bridge / Chambers St + Brooklyn Bridge (projects | buffer | experience)", bounds: [40.7035, -74.0165, 40.7270, -73.9870], width: 1500 },
  { name: "crop-59th-cpw",  title: "59th St, Columbus Circle, Central Park West, 5th Ave (about | interests | life)", bounds: [40.7600, -73.9935, 40.7760, -73.9570], width: 1600 },
  { name: "crop-battery",   title: "Battery Pl / State St (experience | say-hi)", bounds: [40.6995, -74.0200, 40.7095, -74.0075], width: 1200 },
  { name: "crop-uptown",    title: "96th St / 5th Ave and 110th St / CPW (life, interests north edges)", bounds: [40.7790, -73.9720, 40.8075, -73.9400], width: 1300 },
]
const ZONE_COLORS = { interests: "#EE352E", life: "#B933AD", about: "#FCCC0A", projects: "#00933C", experience: "#0039A6", "say-hi": "#FF6319" }

const zones = JSON.parse(await readFile(path.join(ROOT, "apps/web/public/data/zones.json"), "utf8"))
const { lines, coast } = await buildZones({ log: () => {} })
const defs = await loadZoneDefs()
const anchors = defs.map(d => ({ id: d.id, p: project(d.anchorLatLon[1], d.anchorLatLon[0]) }))
const park = JSON.parse(await readFile(PARK_RAW, "utf8")).features[0].geometry
const parkRings = (park.type === "Polygon" ? [park.coordinates] : park.coordinates).flatMap(p => p.map(r => r.map(([lon, lat]) => project(lon, lat))))

// Footprints → one Float32Array: [n, x0, z0, x1, z1, …] per ring (outer rings only).
const raw = JSON.parse(await readFile(path.join(ROOT, "data-raw/buildings.geojson"), "utf8"))
const flat = []
for (const f of raw.features) {
  const g = f.geometry
  if (!g) continue
  for (const poly of g.type === "Polygon" ? [g.coordinates] : g.coordinates) {
    const r = poly[0]
    flat.push(r.length)
    for (const [lon, lat] of r) { const [x, z] = project(lon, lat); flat.push(x, z) }
  }
}
const fp = Buffer.from(new Float32Array(flat).buffer).toString("base64")
console.log(`footprints: ${raw.features.length} features, ${(fp.length / 1e6).toFixed(1)} MB base64`)

// Buildings a zone edge cuts through: footprint area on land split between two zones (or a zone
// and non-zone land: buffer, Central Park, scenery) with no side holding ≥ 90%. Water is ignored
// (piers past the coastline aren't a split). Written to docs/screens/zd/split-buildings.txt.
const close = (r) => (r[0][0] === r.at(-1)[0] && r[0][1] === r.at(-1)[1] ? r : [...r, r[0]])
const zoneClip = zones.map(z => ({ id: z.id, mp: z.rings.map(r => [close(r)]), bbox: bboxOf(z.rings.flat()) }))
const coastMp = [[close(coast)]]
function bboxOf(pts) { let a = Infinity, b = -Infinity, c = Infinity, d = -Infinity; for (const [x, z] of pts) { a = Math.min(a, x); b = Math.max(b, x); c = Math.min(c, z); d = Math.max(d, z) } return [a, b, c, d] }
const which = (x, z) => { for (const zc of zoneClip) for (const r of zc.mp) if (pointInRing(x, z, r[0])) return zc.id; return "" }
const splits = []
for (const f of raw.features) {
  const g = f.geometry
  if (!g) continue
  for (const poly of g.type === "Polygon" ? [g.coordinates] : g.coordinates) {
    const ring = poly[0].map(([lon, lat]) => project(lon, lat))
    const cls = new Set(ring.map(([x, z]) => which(x, z)))
    if (cls.size < 2) continue
    const land = multiArea(polygonClipping.intersection([ring], coastMp))
    if (land < 150) continue
    const bb = bboxOf(ring)
    const shares = {}
    for (const zc of zoneClip) {
      if (bb[1] < zc.bbox[0] || bb[0] > zc.bbox[1] || bb[3] < zc.bbox[2] || bb[2] > zc.bbox[3]) continue
      const a = multiArea(polygonClipping.intersection([ring], zc.mp))
      if (a > 0.5) shares[zc.id] = a / land
    }
    const inZones = Object.values(shares).reduce((a, b) => a + b, 0)
    if (inZones < 0.995) shares["(no zone)"] = 1 - inZones
    if (Math.max(...Object.values(shares)) >= 0.9) continue
    const [cx, cz] = [(bb[0] + bb[1]) / 2, (bb[2] + bb[3]) / 2]
    splits.push({ bin: f.properties.bin, name: f.properties.name ?? "", area: land, h: Number(f.properties.height_roof) * 0.3048,
      at: `${(LAT0 - cz / K).toFixed(5)}, ${(cx / (cosLat * K) + LON0).toFixed(5)}`, shares })
  }
}
splits.sort((a, b) => b.area - a.area)
const splitTxt = [`Buildings split by a zone edge (land area ≥ 150 m², no side ≥ 90%): ${splits.length}`,
  ...splits.map(s => `  BIN ${s.bin} ${s.name ? `"${s.name}" ` : ""}${s.area.toFixed(0)} m², ${s.h.toFixed(0)} m tall, at ${s.at}: ` +
    Object.entries(s.shares).map(([k, v]) => `${k} ${(v * 100).toFixed(0)}%`).join(" / "))].join("\n")

const html = `<!doctype html><html><head><meta charset="utf-8"><style>
html,body{margin:0;background:#050607;color:#EDEDED;font:13px/1.35 "JetBrains Mono",ui-monospace,monospace}
#t{padding:10px 14px 6px}#k{padding:0 14px 10px;color:#7C828C}canvas{display:block}
</style></head><body><div id="t"></div><div id="k"></div><canvas id="c"></canvas><script>
const ZONES=${JSON.stringify(zones)}, LINES=${JSON.stringify(lines)}, COAST=${JSON.stringify(coast)}
const PARK=${JSON.stringify(parkRings)}, ANCHORS=${JSON.stringify(anchors)}, COLORS=${JSON.stringify(ZONE_COLORS)}
const b=atob("${fp}"), u8=new Uint8Array(b.length); for(let i=0;i<b.length;i++)u8[i]=b.charCodeAt(i)
const FP=new Float32Array(u8.buffer)
window.render=function(v){
  const [x0,z1]=v.sw, [x1,z0]=v.ne            // north = −z
  const W=v.width, s=W/(x1-x0), H=Math.round((z1-z0)*s)
  const c=document.getElementById("c"); c.width=W; c.height=H
  document.getElementById("t").textContent=v.title
  document.getElementById("k").textContent=(1/s).toFixed(2)+" m/px · fills/solid edges = zones.json · white dashes = CSCL centrelines (inkn-q76z) · green dashes = Central Park (enfh-gkve M010) · dots = ZONES anchors · north up"
  const g=c.getContext("2d"), X=x=>(x-x0)*s, Z=z=>(z-z0)*s
  g.fillStyle="#0B0D10"; g.fillRect(0,0,W,H)
  const path=(r)=>{g.beginPath();r.forEach((p,i)=>i?g.lineTo(X(p[0]),Z(p[1])):g.moveTo(X(p[0]),Z(p[1])));g.closePath()}
  path(COAST); g.fillStyle="#14171B"; g.fill()
  for(const z of ZONES){g.fillStyle=COLORS[z.id]+"55"; for(const r of z.rings){path(r);g.fill()}}
  g.fillStyle="rgba(150,156,166,0.78)"
  for(let i=0;i<FP.length;){const n=FP[i++]; g.beginPath(); for(let k=0;k<n;k++,i+=2){const x=X(FP[i]),y=Z(FP[i+1]); k?g.lineTo(x,y):g.moveTo(x,y)} g.fill()}
  g.lineWidth=1; g.strokeStyle="#7C828C"; g.setLineDash([]); path(COAST); g.stroke()
  g.lineWidth=v.width/(x1-x0)>0.5?2:1.5
  for(const z of ZONES){g.strokeStyle=COLORS[z.id]; for(const r of z.rings){path(r);g.stroke()}}
  g.setLineDash([6,5]); g.strokeStyle="#2FBF71"; g.lineWidth=1.5; for(const r of PARK){path(r);g.stroke()}
  g.setLineDash([4,4]); g.strokeStyle="#FFFFFF"; g.lineWidth=1
  for(const l of Object.values(LINES)){g.beginPath();l.forEach((p,i)=>i?g.lineTo(X(p[0]),Z(p[1])):g.moveTo(X(p[0]),Z(p[1])));g.stroke()}
  g.setLineDash([])
  for(const a of ANCHORS){g.fillStyle="#FFFFFF";g.beginPath();g.arc(X(a.p[0]),Z(a.p[1]),4,0,7);g.fill();g.fillStyle=COLORS[a.id];g.beginPath();g.arc(X(a.p[0]),Z(a.p[1]),2.5,0,7);g.fill()}
  g.font="bold 14px ui-monospace,monospace"; g.textAlign="center"
  for(const z of ZONES){const r=z.rings[0];let A=0,cx=0,cz=0;for(let i=0,j=r.length-1;i<r.length;j=i++){const f=r[j][0]*r[i][1]-r[i][0]*r[j][1];A+=f;cx+=(r[j][0]+r[i][0])*f;cz+=(r[j][1]+r[i][1])*f}
    const x=X(cx/(3*A)),y=Z(cz/(3*A)); if(x<0||y<0||x>W||y>H)continue; g.fillStyle="#000a";g.fillRect(x-48,y-11,96,20);g.fillStyle=COLORS[z.id];g.fillText(z.id,x,y+4)}
  return {W,H}
}
</script></body></html>`

await mkdir(OUT, { recursive: true })
await writeFile(path.join(OUT, "split-buildings.txt"), splitTxt + "\n")
console.log(splitTxt)
const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1700, height: 1000 }, deviceScaleFactor: 1 })
await page.setContent(html, { waitUntil: "load", timeout: 120_000 })
for (const v of VIEWS) {
  const [s, w, n, e] = v.bounds
  const { W, H } = await page.evaluate((args) => window.render(args), { title: v.title, width: v.width, sw: project(w, s), ne: project(e, n) })
  await page.setViewportSize({ width: W, height: H + 60 })
  const file = path.join(OUT, `${v.name}.png`)
  await page.screenshot({ path: file, fullPage: true })
  console.log(`  ${path.relative(ROOT, file)} (${W}×${H + 60})`)
}
await browser.close()
