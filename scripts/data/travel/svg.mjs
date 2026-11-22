// docs/screens/t1/paths.svg: top-down QA drawing of travel.json over the borough outlines.
// Left: all 30 paths overlaid. Right: a from × to matrix, one path per cell (row = from,
// column = to). Scene axes as drawn by the city: +x east, +z south, so north is up.

const BG = "#050607", LAND = "#111417", LAND_LINE = "#3A3F47", INK = "#EDEDED", INK2 = "#7C828C"
const FONT = "JetBrains Mono, ui-monospace, monospace"
const r0 = v => Math.round(v)
const esc = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")

function bounds(paths, stations, marginM) {
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity
  const add = (x, z) => { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z) }
  for (const p of paths) for (const l of p.legs) for (const [x, z] of l.points) add(x, z)
  for (const s of stations) add(s.x, s.z)
  return { minX: minX - marginM, maxX: maxX + marginM, minZ: minZ - marginM, maxZ: maxZ + marginM }
}

const poly = pts => pts.map(([x, z]) => `${r0(x)},${r0(z)}`).join(" ")

/** One path drawn in scene units (inside a scaled group). `px` = scene units per screen pixel. */
function drawPath(p, px, width) {
  let out = ""
  p.legs.forEach((l, i) => {
    out += `<polyline points="${poly(l.points)}" fill="none" stroke="${l.color}" stroke-width="${width}" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/>`
    const next = p.legs[i + 1]
    if (next) {
      const [ax, az] = l.points.at(-1), [bx, bz] = next.points[0]
      if (Math.hypot(bx - ax, bz - az) > 1) // walk between two parent stations
        out += `<line x1="${r0(ax)}" y1="${r0(az)}" x2="${r0(bx)}" y2="${r0(bz)}" stroke="${INK2}" stroke-width="1" stroke-dasharray="2 2" vector-effect="non-scaling-stroke"/>`
      out += `<circle cx="${r0(bx)}" cy="${r0(bz)}" r="${(2.5 * px).toFixed(1)}" fill="${BG}" stroke="${INK}" stroke-width="1" vector-effect="non-scaling-stroke"/>`
    }
  })
  return out
}

export function renderPathsSvg({ boroughs, stations, paths, order, title, rows }) {
  const b = bounds(paths, stations, 450)
  const W = b.maxX - b.minX, H = b.maxZ - b.minZ
  const land = boroughs.boroughs.flatMap(bo => bo.rings.map(ring =>
    `<path vector-effect="non-scaling-stroke" d="M${ring.map(([x, z]) => `${r0(x)} ${r0(z)}`).join("L")}Z"/>`)).join("")

  // Layout (px).
  const pad = 24, head = 56, mainH = 1400, mainS = mainH / H, mainW = W * mainS
  const cellW = 120, cellS = cellW / W, cellH = H * cellS, capH = 34, gap = 10, n = order.length
  const gridX = pad + mainW + 40, gridY = head + 22
  const totalW = gridX + n * (cellW + gap) + pad
  const totalH = Math.max(head + mainH + pad, gridY + n * (cellH + capH + gap) + pad)

  const scene = (x, y, s) => `transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${s.toFixed(6)}) translate(${r0(-b.minX)} ${r0(-b.minZ)})"`
  const landUse = `<use href="#land" fill="${LAND}" stroke="${LAND_LINE}" stroke-width="1"/>`
  const stationOf = Object.fromEntries(stations.map(s => [s.id, s]))

  let s = `<svg xmlns="http://www.w3.org/2000/svg" width="${r0(totalW)}" height="${r0(totalH)}" viewBox="0 0 ${r0(totalW)} ${r0(totalH)}" font-family="${FONT}">`
  s += `<defs><g id="land">${land}</g>`
  s += `<clipPath id="clip" clipPathUnits="userSpaceOnUse"><rect x="${r0(b.minX)}" y="${r0(b.minZ)}" width="${r0(W)}" height="${r0(H)}"/></clipPath></defs>`
  s += `<rect width="100%" height="100%" fill="${BG}"/>`
  s += `<text x="${pad}" y="${pad + 8}" fill="${INK}" font-size="15">${esc(title)}</text>`
  s += `<text x="${pad}" y="${pad + 28}" fill="${INK2}" font-size="11">North up, scene x/z (projection.mjs). Lines = TravelLeg.points in route colour; ring = transfer; dashed = walk between parent stations. Right: row = from, column = to.</text>`

  // Main overlay.
  const mx = pad, my = head
  s += `<g ${scene(mx, my, mainS)} clip-path="url(#clip)">${landUse}`
  for (const p of paths) s += drawPath(p, 1 / mainS, 2)
  for (const st of stations) s += `<circle cx="${r0(st.x)}" cy="${r0(st.z)}" r="${(5 / mainS).toFixed(1)}" fill="${INK}"/>`
  s += `</g>`
  for (const st of stations) {
    const x = mx + (st.x - b.minX) * mainS, y = my + (st.z - b.minZ) * mainS
    s += `<text x="${(x + 9).toFixed(1)}" y="${(y + 4).toFixed(1)}" fill="${INK}" font-size="12">${esc(st.id)} · ${esc(st.name)} (${esc(st.stopId)})</text>`
  }
  s += `<rect x="${mx}" y="${my}" width="${mainW.toFixed(1)}" height="${mainH}" fill="none" stroke="${LAND_LINE}"/>`

  // Matrix.
  order.forEach((id, c) => {
    s += `<text x="${(gridX + c * (cellW + gap) + cellW / 2).toFixed(1)}" y="${gridY - 8}" fill="${INK2}" font-size="10" text-anchor="middle">to ${esc(id)}</text>`
  })
  order.forEach((from, r) => order.forEach((to, c) => {
    const x = gridX + c * (cellW + gap), y = gridY + r * (cellH + capH + gap)
    if (from === to) {
      s += `<rect x="${x}" y="${y.toFixed(1)}" width="${cellW}" height="${(cellH + capH).toFixed(1)}" fill="none" stroke="${LAND_LINE}" stroke-dasharray="3 3"/>`
      s += `<text x="${x + cellW / 2}" y="${(y + (cellH + capH) / 2).toFixed(1)}" fill="${INK}" font-size="11" text-anchor="middle">from ${esc(from)}</text>`
      s += `<text x="${x + cellW / 2}" y="${(y + (cellH + capH) / 2 + 15).toFixed(1)}" fill="${INK2}" font-size="9" text-anchor="middle">${esc(stationOf[from].name)}</text>`
      return
    }
    const p = paths.find(q => q.from === from && q.to === to), row = rows.find(q => q.from === from && q.to === to)
    s += `<g ${scene(x, y, cellS)} clip-path="url(#clip)">${landUse}${drawPath(p, 1 / cellS, 1.6)}`
    for (const st of [stationOf[from], stationOf[to]]) s += `<circle cx="${r0(st.x)}" cy="${r0(st.z)}" r="${(3 / cellS).toFixed(1)}" fill="${INK}"/>`
    s += `</g><rect x="${x}" y="${y.toFixed(1)}" width="${cellW}" height="${cellH.toFixed(1)}" fill="none" stroke="${LAND_LINE}"/>`
    s += `<text x="${x}" y="${(y + cellH + 13).toFixed(1)}" fill="${INK}" font-size="10">${esc(row.routes)}</text>`
    s += `<text x="${x}" y="${(y + cellH + 26).toFixed(1)}" fill="${INK2}" font-size="9">${row.stops} st · ${row.transfers} tr · ${(row.lengthM / 1000).toFixed(2)} km</text>`
  }))
  return s + `</svg>\n`
}
