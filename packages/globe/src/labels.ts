// Stop labels: placement only (no React). Every visible stop shows its two-digit number; the
// active stop and its neighbours also show their city name. Labels sit beside the dot (right
// preferred), vertically centred on it, snapped to whole CSS px. Greedy collision in priority
// order (active, its neighbours, then by distance along the line): a label that would overlap
// a placed label or another dot tries the other side, then drops its name, then hides.
// Visibility uses Cloudflare's facing hysteresis (appear above 0.12, stay above 0.02).
import * as THREE from "three"
import { GLOBE_COLORS, LABELS as L, STOPS } from "./constants"
import type { TroikaText } from "./troika"

type Box = [number, number, number, number] // x0, y0, x1, y1 in CSS px, y down

const hit = (a: Box, b: Box) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1]

// troika reads a member's colour as sRGB hex bytes, unpacks them as LINEAR values, and the
// material then encodes to sRGB, so pass the linear components to land the token on screen
// (same as the city's labels).
function batchHex(css: string): number {
  const c = new THREE.Color(css)
  const b = (v: number) => Math.min(255, Math.round(v * 256))
  return (b(c.r) << 16) | (b(c.g) << 8) | b(c.b)
}
const INK = batchHex(GLOBE_COLORS.label)
const INK2 = batchHex(GLOBE_COLORS.label2)
const BG = batchHex(GLOBE_COLORS.bg)

export interface LabelState {
  vis: Uint8Array        // hysteresis state per stop
  alpha: Float32Array    // 2 per stop: number, name
  side: Uint8Array       // 0 right, 1 left
  x0: Float32Array       // last placed baseline-left, CSS px
  base: Float32Array
  withName: Uint8Array   // last placement included the name
  order: number[]
  boxes: Box[]
  dots: (Box | null)[]
}

export function createLabelState(n: number): LabelState {
  return {
    vis: new Uint8Array(n), alpha: new Float32Array(n * 2), side: new Uint8Array(n),
    x0: new Float32Array(n), base: new Float32Array(n), withName: new Uint8Array(n),
    order: [], boxes: [], dots: new Array<Box | null>(n).fill(null),
  }
}

export interface LabelFrame {
  n: number
  active: number
  now: number             // index of the "now" stop (−1: none)
  width: number           // canvas, CSS px
  height: number
  zoom: number            // ortho zoom (CSS px per world unit)
  camX: number
  camY: number
  sx: Float32Array        // stop centres, CSS px, y down
  sy: Float32Array
  facing: Float32Array
  reached: Float32Array   // 1 once the line has been drawn to the stop
  names: readonly string[]
  members: readonly (TroikaText | null)[] // 2 per stop: number, name
  step: number            // fade step this frame (1 = instant)
}

const memberWidth = (m: TroikaText | null, chars: number) => {
  const bb = m?.textRenderInfo?.blockBounds
  return bb ? bb[2] - bb[0] : chars * L.advanceEm * L.fontPx
}

/** Places and fades the labels. Returns true while a fade is still running. */
export function placeLabels(f: LabelFrame, s: LabelState): boolean {
  const { n, active, sx, sy } = f
  const cap = L.capEm * L.fontPx
  const desc = L.descentEm * L.fontPx

  // Priority: active, its neighbours, then by distance along the line.
  const order = s.order
  order.length = 0
  for (let i = 0; i < n; i++) order.push(i)
  order.sort((a, b) => Math.abs(a - active) - Math.abs(b - active) || a - b)

  // Visibility (hysteresis) and the dots as obstacles.
  for (let i = 0; i < n; i++) {
    const fc = f.facing[i]!
    const reached = f.reached[i]! > 0.5
    if (reached && fc > L.facingIn) s.vis[i] = 1
    else if (!reached || fc < L.facingOut) s.vis[i] = 0
    const r = dotRadius(i, f) + 1
    s.dots[i] = s.vis[i] ? [sx[i]! - r, sy[i]! - r, sx[i]! + r, sy[i]! + r] : null
  }

  s.boxes.length = 0
  let animating = false
  for (const i of order) {
    const numM = f.members[i * 2] ?? null
    const nameM = f.members[i * 2 + 1] ?? null
    const name = f.names[i] ?? ""
    let wantNum = 0
    let wantName = 0
    if (s.vis[i]) {
      const r = (i === f.now ? STOPS.nowRing + STOPS.nowRingWidth / 2 : dotRadius(i, f)) + L.offsetPx
      const numW = memberWidth(numM, 2)
      const nameW = memberWidth(nameM, name.length)
      const named = Math.abs(i - active) <= 1 && name.length > 0
      // Tries: [withName, side]; the last used side first.
      const pref = s.side[i]!
      // The active stop's label always shows with its name: if both sides are taken, it takes
      // its preferred side anyway. Others may drop the name, then hide.
      const force = i === active
      const tries: [number, number][] = force
        ? [[named ? 1 : 0, pref], [named ? 1 : 0, 1 - pref]]
        : named
          ? [[1, pref], [1, 1 - pref], [0, pref], [0, 1 - pref]]
          : [[0, pref], [0, 1 - pref]]
      for (let t = 0; t < tries.length + (force ? 1 : 0); t++) {
        const last = t === tries.length
        const [withName, side] = last ? [named ? 1 : 0, pref] : tries[t]!
        const W = numW + (withName ? L.gapPx + nameW : 0)
        const x0 = Math.round(side === 0 ? sx[i]! + r : sx[i]! - r - W)
        const base = Math.round(sy[i]! + cap / 2)
        const box: Box = [x0 - L.padPx, base - cap - L.padPx, x0 + W + L.padPx, base + desc + L.padPx]
        if (!last && (box[0] < 0 || box[2] > f.width || box[1] < 0 || box[3] > f.height)) continue
        let clear = !last
        for (const b of s.boxes) if (hit(box, b)) { clear = false; break }
        if (clear) for (let j = 0; j < n; j++) {
          const d = s.dots[j]
          if (j !== i && d && hit(box, d)) { clear = false; break }
        }
        if (!clear && !last) continue
        s.boxes.push(box)
        s.side[i] = side
        s.x0[i] = x0
        s.base[i] = base
        s.withName[i] = withName
        wantNum = 1
        wantName = withName
        break
      }
    }
    // Fade toward the targets; keep the last spot while fading out.
    for (let k = 0; k < 2; k++) {
      const want = k === 0 ? wantNum : wantName
      const j = i * 2 + k
      let a = s.alpha[j]!
      a += (want - a) * f.step
      if (Math.abs(want - a) < 0.01) a = want
      else animating = true
      s.alpha[j] = a
    }
    // Members: baseline-left in world units (1 local unit = 1 CSS px after scale 1/zoom).
    const numW = memberWidth(numM, 2)
    const toWorld = (m: TroikaText, x: number, y: number) => {
      m.position.set((x - f.width / 2) / f.zoom + f.camX, (f.height / 2 - y) / f.zoom + f.camY, 0)
      m.scale.setScalar(1 / f.zoom)
    }
    if (numM) {
      toWorld(numM, s.x0[i]!, s.base[i]!)
      numM.color = INK2
      numM.outlineColor = BG
      numM.fillOpacity = numM.outlineOpacity = s.alpha[i * 2]!
    }
    if (nameM) {
      toWorld(nameM, s.x0[i]! + numW + L.gapPx, s.base[i]!)
      nameM.color = i === active ? INK : INK2
      nameM.outlineColor = BG
      nameM.fillOpacity = nameM.outlineOpacity = s.alpha[i * 2 + 1]! * (s.withName[i] ? 1 : 0)
    }
  }
  return animating
}

function dotRadius(i: number, f: LabelFrame): number {
  return i === f.active ? STOPS.activeRadius : STOPS.radius
}
