// The hero copy's keep-out band on phones (part 6, s5-to-i §3.2).
//
// Labels must not land under the copy or its fade. Until part 6 the band was a fixed share
// of the screen (FRAMING.mobileCopyFrac = the top 45%), which hid labels well below the copy's
// real height. The page now marks the element that covers the map (the copy's own fade, see
// apps/web HeroCopy + `.sg-hero-copy__fade`) with `data-city-keepout`, and this measures it:
// the band is the top of the canvas down to that element's bottom edge, in CSS px. No marked
// element (section pages, any page without the hero copy) = no band, so labels may use the
// page's transparent header band.
//
// Cost: one getBoundingClientRect pair every MEASURE_EVERY frames, and only while asked (phones).
// Desktop keeps FRAMING.desktopCopyPx (the left column), unchanged.

export const KEEP_OUT_SELECTOR = "[data-city-keepout]"
const MEASURE_EVERY = 20 // frames (~3 per second at 60fps): picks up font swaps, resizes and route changes

export interface KeepOutProbe {
  /** CSS px from the canvas top to the bottom of the marked element (0 when there is none). */
  topBandPx(canvas: HTMLCanvasElement): number
}

export function createKeepOutProbe(): KeepOutProbe {
  let frame = 0
  let band = 0
  let el: Element | null = null
  return {
    topBandPx(canvas) {
      if (frame++ % MEASURE_EVERY !== 0) return band
      if (!el || !el.isConnected) el = document.querySelector(KEEP_OUT_SELECTOR)
      if (!el) return (band = 0)
      const r = el.getBoundingClientRect()
      // display:none (desktop) has an empty box: no band.
      band = r.height > 0 ? Math.max(0, r.bottom - canvas.getBoundingClientRect().top) : 0
      return band
    },
  }
}
