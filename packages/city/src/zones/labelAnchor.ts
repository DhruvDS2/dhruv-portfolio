// Zone label slabs: where they stand and how big they are. PURE (no three.js, no React), so lane S1's
// travel/dive.ts can import it for CityApi.getLabelRect and get exactly the rect the scene draws.
//
// A label slab is a screen-space sign (constant CSS px at every zoom, like the landmark labels): a
// teal top face holding the zone's route bullet, its name and its subtitle, a dark side band under
// it (the slab's thickness), and a 1px stem down to the zone's ZONES anchor at street level.
//
//   anchor   the ZONES anchor (shared projection) at STREET LEVEL: L2-local (x, 0, z), world (x, gap, z).
//            No verticalScale: the slab is lifted in screen px, not in metres.
//   rect     relative to the anchor's projected point (canvas CSS px, y down): the default placement
//            stands the slab centred above the anchor, `standPx` up, at rest (no hover lift).
//            Desktop shows the "full" slab (bullet + name + subtitle), phones the "compact" one
//            (bullet + name). When two slabs would overlap, the scene may move one to another
//            placement or a smaller mode (zones/labels.ts); getLabelRect keeps the designed rect.
import type { ScreenRect, SectionId, ZoneDef } from "../types"
import { FRAMING, ZONES, ZONE_STYLE } from "../constants"
import { project } from "../projection"

/** JetBrains Mono (the self-hosted map font): every glyph advances 0.6 em; cap height and descender. */
export const MONO = { advanceEm: 0.6, capEm: 0.73, descentEm: 0.3 } as const

/** "full" = bullet + name + subtitle, "compact" = bullet + name, "bullet" = the route bullet only. */
export type SlabMode = "full" | "compact" | "bullet"
export const SLAB_MODES: readonly SlabMode[] = ["full", "compact", "bullet"]

interface ModeStyle {
  padX: number; padY: number
  bulletPx: number     // route bullet diameter
  letterPx: number     // bullet letter
  gapPx: number        // bullet → name
  namePx: number
  subPx: number
  rowGapPx: number     // name row → subtitle row
}
interface SizeStyle {
  full: ModeStyle; compact: ModeStyle; bullet: ModeStyle
  bandPx: number       // the dark side band under the top face (slab thickness) at rest
  standPx: number      // stem: anchor → the slab's near edge
  stemInsetPx: number  // stem x from the slab's edge in the left/right placements
}

const DESKTOP_TEXT: ModeStyle = { padX: 8, padY: 6, bulletPx: 16, letterPx: 11, gapPx: 6, namePx: 13, subPx: 11, rowGapPx: 4 }
const PHONE_TEXT: ModeStyle = { padX: 6, padY: 5, bulletPx: 14, letterPx: 10, gapPx: 5, namePx: 11, subPx: 10, rowGapPx: 3 }

/** The look (CSS px). Map text ≥ 10px (DESIGN.md §3); the name is ink, the subtitle ink at subOpacity. */
export const ZONE_LABEL = {
  desktop: {
    full: DESKTOP_TEXT, compact: DESKTOP_TEXT,
    bullet: { ...DESKTOP_TEXT, padX: 4, padY: 4 },
    bandPx: 4, standPx: 14, stemInsetPx: 12,
  } satisfies SizeStyle,
  phone: {
    full: PHONE_TEXT, compact: PHONE_TEXT,
    bullet: { ...PHONE_TEXT, padX: 3, padY: 3 },
    bandPx: 3, standPx: 10, stemInsetPx: 10,
  } satisfies SizeStyle,
  /** Modes each size may use, best first. Phones never show the subtitle on the map. */
  modes: { desktop: ["full", "compact", "bullet"], phone: ["compact", "bullet"] } as const,
  /** Canvas edges a slab keeps off: the desktop nav bar (HTML over the canvas top) and the phone
   *  bottom sheet (FRAMING.phoneSheetPx). The hero copy is FRAMING's keep-out, like the landmark labels. */
  marginPx: { desktop: { top: 72, bottom: 0 }, phone: { top: 0, bottom: FRAMING.phoneSheetPx } },
  liftPx: ZONE_STYLE.labelLiftPx,
  subOpacity: 0.95,     // 4.8:1 on the teal top (#EDEDED on #2E6E5E is 5.1:1; at 0.9 it would be 4.48)
  phoneBreakpointPx: FRAMING.mobileBreakpointPx,
} as const

export const isPhoneWidth = (width: number) => width < ZONE_LABEL.phoneBreakpointPx

/** One slab's layout in CSS px, relative to its top face's top-left corner (y down). */
export interface SlabLayout {
  mode: SlabMode
  w: number; h: number                         // top face
  bulletX: number; bulletY: number; bulletR: number
  letterPx: number; letterBaseline: number     // letter centred on bulletX
  namePx: number; nameX: number; nameBaseline: number   // namePx 0 = no name
  subPx: number; subX: number; subBaseline: number      // subPx 0 = no subtitle
}

const textW = (s: string, px: number) => Math.ceil(s.length * MONO.advanceEm * px)

export function slabLayout(zone: ZoneDef, mode: SlabMode, phone: boolean): SlabLayout {
  const size = phone ? ZONE_LABEL.phone : ZONE_LABEL.desktop
  const t = size[mode]
  const r = t.bulletPx / 2
  const bulletX = t.padX + r, bulletY = t.padY + r
  const letterBaseline = Math.round(bulletY + (MONO.capEm * t.letterPx) / 2)
  const base = { mode, bulletX, bulletY, bulletR: r, letterPx: t.letterPx, letterBaseline }
  if (mode === "bullet") {
    return { ...base, w: t.padX * 2 + t.bulletPx, h: t.padY * 2 + t.bulletPx,
      namePx: 0, nameX: 0, nameBaseline: 0, subPx: 0, subX: 0, subBaseline: 0 }
  }
  const textX = t.padX + t.bulletPx + t.gapPx
  const nameBaseline = Math.round(bulletY + (MONO.capEm * t.namePx) / 2)
  const nameW = textW(zone.label, t.namePx)
  if (mode === "compact") {
    return { ...base, w: textX + nameW + t.padX, h: t.padY * 2 + t.bulletPx,
      namePx: t.namePx, nameX: textX, nameBaseline, subPx: 0, subX: 0, subBaseline: 0 }
  }
  const subTop = t.padY + t.bulletPx + t.rowGapPx
  const subBaseline = subTop + Math.round(MONO.capEm * t.subPx)
  const h = subBaseline + Math.round(MONO.descentEm * t.subPx) + t.padY
  const w = textX + Math.max(nameW, textW(zone.subtitle, t.subPx)) + t.padX
  return { ...base, w, h, namePx: t.namePx, nameX: textX, nameBaseline, subPx: t.subPx, subX: textX, subBaseline }
}

/** Placements around the anchor, best first: [vertical (−1 above, +1 below), horizontal (0 centred,
 *  +1 slab to the right of the stem, −1 to the left)]. */
export const PLACEMENTS: readonly (readonly [number, number])[] = [
  [-1, 0], [-1, 1], [-1, -1], [1, 0], [1, 1], [1, -1],
]

/** A placed slab (CSS px, canvas space, y down). `face` lifts by `lift`; the band grows to stay on its base. */
export interface SlabBoxes {
  faceX: number; faceY: number; faceW: number; faceH: number
  bandY0: number; bandY1: number                 // band under the face: [faceY + faceH, bandY1]
  stemX: number; stemY0: number; stemY1: number  // 1px stem, y0 < y1
}

/** Place a slab of size w × h at the (snapped) anchor point ax, ay. */
export function placeSlab(ax: number, ay: number, w: number, h: number, place: number, phone: boolean, lift: number, out: SlabBoxes): SlabBoxes {
  const size = phone ? ZONE_LABEL.phone : ZONE_LABEL.desktop
  const [v, hz] = PLACEMENTS[place] ?? PLACEMENTS[0]
  const band = size.bandPx, stand = size.standPx
  const x = hz === 0 ? ax - Math.floor(w / 2) : hz > 0 ? ax - size.stemInsetPx : ax - w + size.stemInsetPx
  // The block (face + band at rest) sits `stand` above or below the anchor; its base (band bottom) is fixed.
  const base = v < 0 ? ay - stand : ay + stand + h + band
  out.faceX = x; out.faceW = w; out.faceH = h
  out.faceY = base - band - h - lift
  out.bandY0 = out.faceY + h
  out.bandY1 = base
  out.stemX = ax
  if (v < 0) { out.stemY0 = base; out.stemY1 = ay }
  else { out.stemY0 = ay; out.stemY1 = out.faceY }
  return out
}

// ── The anchor and the designed rect (lane S1: CityApi.getLabelRect) ─────────────────────────────

const ANCHORS = new Map<SectionId, [number, number]>(
  ZONES.map(z => [z.id, project(z.anchorLatLon[1], z.anchorLatLon[0])]))
export const zoneDef = (id: SectionId) => ZONES.find(z => z.id === id)

/** The zone's label anchor in WORLD space: the ZONES anchor at street level, y = the layer gap. */
export function zoneLabelAnchor(id: SectionId, gap: number, out: [number, number, number] = [0, 0, 0]): [number, number, number] | null {
  const a = ANCHORS.get(id)
  if (!a) return null
  out[0] = a[0]; out[1] = gap; out[2] = a[1]
  return out
}

const _boxes: SlabBoxes = { faceX: 0, faceY: 0, faceW: 0, faceH: 0, bandY0: 0, bandY1: 0, stemX: 0, stemY0: 0, stemY1: 0 }

/**
 * The label slab's designed rect (top face + side band, no stem, at rest) for an anchor projected to
 * (ax, ay) in canvas CSS px (y down). `phone` = canvas width < FRAMING.mobileBreakpointPx. Matches
 * what the scene draws in its default placement (centred above the anchor) to the pixel.
 */
export function zoneLabelRect(id: SectionId, ax: number, ay: number, phone: boolean): ScreenRect | null {
  const zone = zoneDef(id)
  if (!zone) return null
  const mode = phone ? ZONE_LABEL.modes.phone[0] : ZONE_LABEL.modes.desktop[0]
  const l = slabLayout(zone, mode, phone)
  const b = placeSlab(Math.round(ax), Math.round(ay), l.w, l.h, 0, phone, 0, _boxes)
  return { x: b.faceX, y: b.faceY, width: b.faceW, height: b.bandY1 - b.faceY }
}
