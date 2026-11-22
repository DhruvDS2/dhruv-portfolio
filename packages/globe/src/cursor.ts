// Cursor trail for the land's lift (no React, no allocation per frame).
// Slot 0 is where the cursor is now (strength 1 while it's over the globe). While it moves, a
// sample is kept every CURSOR.sampleMs; each one fades from its strength to 0 over
// CURSOR.easeMs (ease-in-out), so points the cursor left ease back down over 600 ms.
import type * as THREE from "three"
import { CURSOR } from "./constants"

interface Sample { x: number; y: number; z: number; t: number; s: number }

const ease = (k: number) => k * k * (3 - 2 * k)

export class CursorTrail {
  private trail: Sample[] = Array.from({ length: CURSOR.samples - 1 }, () => ({ x: 0, y: 0, z: 1, t: -1e9, s: 0 }))
  private head = 0
  private lastPush = -1e9
  private cur: { x: number; y: number; z: number } | null = null

  /** The cursor is over the globe at this globe-local unit vector. `now` in ms. */
  move(x: number, y: number, z: number, now: number): void {
    if (!this.cur) this.cur = { x, y, z }
    else { this.cur.x = x; this.cur.y = y; this.cur.z = z }
    if (now - this.lastPush >= CURSOR.sampleMs) this.push(x, y, z, now)
  }

  /** The cursor left the globe (or the canvas). Its last spot keeps easing out. */
  leave(now: number): void {
    if (this.cur) this.push(this.cur.x, this.cur.y, this.cur.z, now)
    this.cur = null
  }

  clear(): void {
    this.cur = null
    for (const s of this.trail) s.s = 0
  }

  private push(x: number, y: number, z: number, now: number): void {
    const s = this.trail[this.head]!
    s.x = x; s.y = y; s.z = z; s.t = now; s.s = 1
    this.head = (this.head + 1) % this.trail.length
    this.lastPush = now
  }

  /** Writes the uniform array (length CURSOR.samples). Returns true while a trail sample is
   *  still fading (frames are needed); a cursor resting in one place needs none. */
  write(out: THREE.Vector4[], now: number): boolean {
    let active = false
    const c = this.cur
    out[0]!.set(c ? c.x : 0, c ? c.y : 0, c ? c.z : 1, c ? 1 : 0)
    for (let i = 0; i < this.trail.length; i++) {
      const s = this.trail[i]!
      const k = Math.min(1, Math.max(0, (now - s.t) / CURSOR.easeMs))
      const w = s.s * (1 - ease(k))
      out[i + 1]!.set(s.x, s.y, s.z, w)
      if (w > 0.001) active = true
    }
    return active
  }
}
