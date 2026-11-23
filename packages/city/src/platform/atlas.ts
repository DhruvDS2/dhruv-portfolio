// Per-station canvas textures (lane R3), drawn once when a platform becomes active:
//   mosaicAtlas  the mosaic frieze (top 128 px, one 0.68 m period, tiled along the wall) and the name tablet (the
//                rest: the GTFS stop name in tesserae, framed in the station's line colour)
//   signAtlas    a white cell (flat-coloured panels tint it with vertex colours) + one route bullet per cell:
//                GTFS route_color disc, the letter white or #0B0B0B by contrast (@dhruv/ui ink rule, DESIGN.md §4)
// Text is drawn in Inter Tight (DESIGN.md's display face, loaded by the app through @fontsource); the canvas
// waits for it (document.fonts) and falls back to Helvetica Neue / Arial while it loads.
import { CanvasTexture, SRGBColorSpace } from "three"

export const MOSAIC = { width: 2048, bandH: 128, tabletH: 590, cell: 8 } as const
export const MOSAIC_HEIGHT = MOSAIC.bandH + MOSAIC.tabletH
/** UV rects (v up) inside the mosaic atlas. */
export const MOSAIC_UV = {
  band: { u0: 0, u1: 1, v0: 1 - MOSAIC.bandH / 1024, v1: 1 },
  tablet: { u0: 0, u1: 1, v0: 1 - MOSAIC_HEIGHT / 1024, v1: 1 - MOSAIC.bandH / 1024 },
} as const
export const SIGN_CELLS = 8 // cell 0 = white, cells 1–6 = bullets, cell 7 = the tactile edge tile
export const signCellUV = (k: number) => ({ u0: k / SIGN_CELLS + 0.002, u1: (k + 1) / SIGN_CELLS - 0.002, v0: 0.004, v1: 0.996 })
export const TACTILE_UV = signCellUV(SIGN_CELLS - 1)

const FONT = `"Inter Tight", "Helvetica Neue", Helvetica, Arial, sans-serif`

// Same rule as packages/ui/src/ink.ts (kept local: @dhruv/city doesn't depend on @dhruv/ui).
function lum(hex: string): number {
  const h = hex.replace("#", "")
  const ch = (i: number) => { const c = parseInt(h.slice(i, i + 2), 16) / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4 }
  return 0.2126 * ch(0) + 0.7152 * ch(2) + 0.0722 * ch(4)
}
export function bulletInk(color: string): string {
  const l = lum(color)
  const white = 1.05 / (l + 0.05), black = (l + 0.05) / (lum("#0B0B0B") + 0.05)
  return white >= black ? "#FFFFFF" : "#0B0B0B"
}

function mix(a: string, b: string, t: number): [number, number, number] {
  const p = (h: string) => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16))
  const A = p(a), B = p(b)
  return [0, 1, 2].map(i => Math.round(A[i] + (B[i] - A[i]) * t)) as [number, number, number]
}

// Deterministic per-cell jitter (no Math.random: the same station looks the same every visit).
function hash(x: number, y: number): number {
  let h = (x * 374761393 + y * 668265263) | 0
  h = (h ^ (h >>> 13)) * 1274126177
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295
}

function tesserae(g: CanvasRenderingContext2D, x0: number, y0: number, cols: number, rows: number, colorAt: (c: number, r: number) => [number, number, number]) {
  const s = MOSAIC.cell
  g.fillStyle = "#cfc6b2" // grout
  g.fillRect(x0, y0, cols * s, rows * s)
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const [R, G, B] = colorAt(c, r)
    const j = 0.92 + hash(c + x0, r + y0) * 0.14
    g.fillStyle = `rgb(${Math.min(255, R * j)},${Math.min(255, G * j)},${Math.min(255, B * j)})`
    g.fillRect(x0 + c * s + 0.5, y0 + r * s + 0.5, s - 1, s - 1)
  }
}

/** The mosaic band + the name tablet for one station. */
export function mosaicAtlas(name: string, lineColor: string): CanvasTexture {
  const c = document.createElement("canvas")
  c.width = MOSAIC.width; c.height = 1024
  const g = c.getContext("2d")!
  const cream = mix("#E8DFC8", "#E8DFC8", 0), dark = mix("#2F241D", "#2F241D", 0)
  const line = mix(lineColor, "#5A3B28", 0.35), lineLight = mix(lineColor, "#E8DFC8", 0.45)

  // Band: 256 × 16 cells, period 32 cells (a stepped meander between two dark rules), tiles horizontally.
  const bandCols = MOSAIC.width / MOSAIC.cell, bandRows = MOSAIC.bandH / MOSAIC.cell
  tesserae(g, 0, 0, bandCols, bandRows, (col, r) => {
    if (r === 0 || r === bandRows - 1) return dark
    if (r === 1 || r === bandRows - 2) return lineLight
    const p = col % 32, y = r - 2 // 0..11
    // meander: a key pattern 12 rows tall, 32 cells wide
    const key = (p < 2 || (p >= 14 && p < 16) || (y < 2 && p < 16) || (y >= 10 && p >= 2 && p < 14) || (y >= 4 && y < 6 && p >= 6 && p < 14) || (p >= 6 && p < 8 && y >= 4 && y < 10))
    const key2 = ((p >= 16 && p < 18) || (p >= 30) || (y >= 10 && p >= 16) || (y < 2 && p >= 18 && p < 30) || (y >= 6 && y < 8 && p >= 18 && p < 26) || (p >= 24 && p < 26 && y >= 2 && y < 8))
    return key || key2 ? line : cream
  })

  // Tablet: 256 × 74 cells: dark outline, line-colour frame, cream field, the name in dark tesserae.
  const tCols = MOSAIC.width / MOSAIC.cell, tRows = Math.floor(MOSAIC.tabletH / MOSAIC.cell)
  const text = document.createElement("canvas")
  text.width = tCols; text.height = tRows
  const tg = text.getContext("2d")!
  const label = name.toUpperCase()
  let size = 40
  tg.font = `700 ${size}px ${FONT}`
  const maxW = tCols - 30
  while (tg.measureText(label).width > maxW && size > 16) { size -= 1; tg.font = `700 ${size}px ${FONT}` }
  tg.fillStyle = "#000"
  tg.textAlign = "center"; tg.textBaseline = "middle"
  tg.fillText(label, tCols / 2, tRows / 2 + 2)
  const ink = tg.getImageData(0, 0, tCols, tRows).data
  tesserae(g, 0, MOSAIC.bandH, tCols, tRows, (col, r) => {
    const edge = Math.min(col, r, tCols - 1 - col, tRows - 1 - r)
    if (edge < 1) return dark
    if (edge < 5) return (col + r) % 4 < 2 ? line : lineLight
    if (edge < 6) return dark
    return ink[(r * tCols + col) * 4 + 3] > 110 ? dark : cream
  })
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  t.anisotropy = 8
  return t
}

/** White cell + one bullet per route (label + GTFS colour). */
export function signAtlas(bullets: readonly { label: string; color: string }[]): CanvasTexture {
  const c = document.createElement("canvas")
  const cell = 128
  c.width = cell * SIGN_CELLS; c.height = cell
  const g = c.getContext("2d")!
  g.fillStyle = "#ffffff"; g.fillRect(0, 0, cell, cell)
  // The tactile edge tile (0.54 m square on the platform): safety yellow with 10 × 10 truncated domes ~5 cm apart,
  // their relief baked in (lit top-left, shaded bottom-right), and a little wear.
  {
    const x0 = (SIGN_CELLS - 1) * cell, n = 10, step = cell / n
    g.fillStyle = "#E8B800"; g.fillRect(x0, 0, cell, cell)
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const cx = x0 + (i + 0.5) * step, cy = (j + 0.5) * step, r = step * 0.33
      g.fillStyle = "rgba(60, 40, 0, 0.35)"; g.beginPath(); g.arc(cx + 1.2, cy + 1.2, r, 0, Math.PI * 2); g.fill()
      g.fillStyle = "#F2C61A"; g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fill()
      g.fillStyle = "rgba(255, 245, 200, 0.55)"; g.beginPath(); g.arc(cx - r * 0.3, cy - r * 0.3, r * 0.38, 0, Math.PI * 2); g.fill()
    }
    g.fillStyle = "rgba(70, 55, 20, 0.10)"
    for (let k = 0; k < 40; k++) { const h1 = hash(k, 7), h2 = hash(k, 11); g.fillRect(x0 + h1 * cell, h2 * cell, 3 + h1 * 6, 2) }
  }
  bullets.slice(0, SIGN_CELLS - 2).forEach((b, i) => {
    const x = (i + 1) * cell
    g.fillStyle = "#000000"; g.fillRect(x, 0, cell, cell) // the sign's black around the disc
    g.fillStyle = b.color
    g.beginPath(); g.arc(x + cell / 2, cell / 2, cell / 2 - 3, 0, Math.PI * 2); g.fill()
    g.fillStyle = bulletInk(b.color)
    g.font = `700 ${b.label.length > 1 ? 62 : 84}px ${FONT}`
    g.textAlign = "center"; g.textBaseline = "middle"
    g.fillText(b.label, x + cell / 2, cell / 2 + 5)
  })
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  t.anisotropy = 8
  return t
}

/** Resolves when the sign font is ready for canvas drawing (or after 1.5 s; the fallback face is fine). */
export function signFontReady(): Promise<void> {
  if (typeof document === "undefined" || !document.fonts) return Promise.resolve()
  const load = document.fonts.load(`700 64px "Inter Tight"`).then(() => undefined, () => undefined)
  return Promise.race([load, new Promise<void>(r => setTimeout(r, 1500))])
}
