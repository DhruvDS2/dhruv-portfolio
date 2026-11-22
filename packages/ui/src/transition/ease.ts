// CSS cubic-bezier(x1, y1, x2, y2) as a plain function of t, usable as a gsap `ease` and by the
// row stagger. Same method as browsers (WebKit UnitBezier): Newton–Raphson on x(t), with a
// bisection fallback, then y(t). No gsap plugin, no registration side effects.
import { TRANSITION } from "@dhruv/city/constants"

export type EaseFn = (progress: number) => number

export function cubicBezier(x1: number, y1: number, x2: number, y2: number): EaseFn {
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx
  const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by
  const x = (t: number) => ((ax * t + bx) * t + cx) * t
  const y = (t: number) => ((ay * t + by) * t + cy) * t
  const dx = (t: number) => (3 * ax * t + 2 * bx) * t + cx
  const EPS = 1e-7

  const solveT = (target: number): number => {
    let t = target
    for (let i = 0; i < 8; i++) {
      const err = x(t) - target
      if (Math.abs(err) < EPS) return t
      const d = dx(t)
      if (Math.abs(d) < 1e-6) break
      t -= err / d
    }
    let lo = 0, hi = 1
    t = target
    for (let i = 0; i < 64 && hi - lo > EPS; i++) {
      const v = x(t)
      if (Math.abs(v - target) < EPS) return t
      if (v < target) lo = t
      else hi = t
      t = (lo + hi) / 2
    }
    return t
  }

  return (p) => (p <= 0 ? 0 : p >= 1 ? 1 : y(solveT(p)))
}

/** DIVE / FOLD / UNFOLD / UNDIVE: cubic-bezier(.76, 0, .24, 1). */
export const easeInOut: EaseFn = cubicBezier(...TRANSITION.easeInOut)
/** Row stagger: cubic-bezier(.22, 1, .36, 1). */
export const easeOut: EaseFn = cubicBezier(...TRANSITION.easeOut)

export const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v)
export const smoothstep = (a: number, b: number, v: number) => {
  const t = clamp01((v - a) / (b - a))
  return t * t * (3 - 2 * t)
}
