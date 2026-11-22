// Ride HUD state (Lane T3, docs/TRAVEL-HUD.md). Pure functions, no React, no DOM: safe to call
// every frame from the master timeline and to share with T2's camera so both agree on where
// the train is.
//
// Progress model (docs/RIDE-RUN.md, decisions.md #22): `ride` is 0..1 along the whole trip,
// with the legs laid end to end by their `lengthM`. A leg owns the half-open stretch
// (start, end], and leg 0 also owns 0: at a transfer boundary the train has ARRIVED at the
// transfer station and is still on the leg that brought it there. T4's transfer pause holds
// `ride` exactly there, so the HUD shows the transfer for the whole pause.
import type { TravelLeg, TravelPath } from "@dhruv/city"
import { bulletInk } from "../ink"

/** Where a leg sits on the trip: metres and ride fraction of its start and end. */
export interface LegRange { start: number; end: number; ride0: number; ride1: number }

/** Metres within this distance of a leg boundary count as the boundary (float noise from ride × total). */
const SNAP_M = 0.01

/** Total trip length: the legs' lengthM summed (the concatenation `ride` is measured on). */
export function tripLengthM(path: Pick<TravelPath, "legs">): number {
  let total = 0
  for (const leg of path.legs) total += Math.max(0, leg.lengthM)
  return total
}

/** Each leg's stretch of the trip, in metres and in ride fraction. T2/T4 can use ride0/ride1 for the transfer pauses. */
export function legRanges(path: Pick<TravelPath, "legs">): LegRange[] {
  const total = tripLengthM(path)
  let start = 0
  return path.legs.map((leg) => {
    const end = start + Math.max(0, leg.lengthM)
    const r = { start, end, ride0: total > 0 ? start / total : 0, ride1: total > 0 ? end / total : 1 }
    start = end
    return r
  })
}

export interface RidePosition {
  legIndex: number
  /** Metres along legs[legIndex] (0 … leg.lengthM). */
  m: number
  /** Metres along the whole trip (0 … totalM). */
  s: number
  totalM: number
}

/** ride (0..1, clamped) → which leg the train is on and how far along it. null for a path without legs. */
export function locateRide(path: Pick<TravelPath, "legs">, ride: number): RidePosition | null {
  const legs = path.legs
  if (legs.length === 0) return null
  const totalM = tripLengthM(path)
  const r = Number.isFinite(ride) ? Math.min(1, Math.max(0, ride)) : 0
  const s = r * totalM
  let start = 0
  for (let i = 0; i < legs.length; i++) {
    const end = start + Math.max(0, legs[i]!.lengthM)
    // (start, end]; leg 0 also owns 0. A boundary within SNAP_M belongs to the arriving leg.
    if (s <= end + SNAP_M || i === legs.length - 1) {
      return { legIndex: i, m: Math.min(Math.max(0, s - start), end - start), s, totalM }
    }
    start = end
  }
  return null // unreachable: the loop returns on the last leg
}

/** What the HUD shows at one moment. `key` changes exactly when the visible content changes. */
export interface HudState {
  legIndex: number
  /** The leg the train is on. */
  leg: TravelLeg
  /** Index into leg.stationNames of the stop shown: the first stop at or ahead of the train
   *  (never the boarding stop), or the final stop on arrival. */
  stopIndex: number
  /** GTFS stop_name of that stop. */
  nextStop: string
  /** The shown stop is where this leg ends and another begins: show both bullets. */
  transfer: boolean
  /** The leg transferred to while `transfer`, else null. */
  toLeg: TravelLeg | null
  /** ride ≥ 1: the train is at the final stop. */
  arrived: boolean
  /** 1-based position of the shown stop among all stops after the origin (a transfer station counts once). */
  stopNumber: number
  /** Number of stops after the origin. */
  stopCount: number
  key: string
}

const EPS_M = 1e-6

/**
 * The HUD at `ride` (0..1 along the whole trip, legs concatenated by lengthM).
 * Next stop = the first stop at or ahead of the train on the current leg (stationM ≥ m), never
 * the boarding stop; at a station the sign still reads that station until the train leaves it.
 * A transfer is under way from leaving the stop before a leg's last stop until leaving that
 * station on the next leg. Returns null for a path without legs.
 */
export function hudStateAt(path: Pick<TravelPath, "legs">, ride: number): HudState | null {
  const pos = locateRide(path, ride)
  if (!pos) return null
  const legs = path.legs
  const leg = legs[pos.legIndex]!
  const names = leg.stationNames
  const last = Math.max(0, names.length - 1)

  let stopIndex = last
  for (let k = 1; k < names.length; k++) {
    const at = leg.stationM[k] ?? leg.lengthM
    if (at >= pos.m - EPS_M) { stopIndex = k; break }
  }
  if (names.length === 1) stopIndex = 0

  const isLastLeg = pos.legIndex === legs.length - 1
  const transfer = !isLastLeg && stopIndex === last
  const arrived = isLastLeg && Number.isFinite(ride) && ride >= 1

  let before = 0
  let stopCount = 0
  legs.forEach((l, i) => {
    const n = Math.max(0, l.stationNames.length - 1)
    if (i < pos.legIndex) before += n
    stopCount += n
  })

  return {
    legIndex: pos.legIndex,
    leg,
    stopIndex,
    nextStop: names[stopIndex] ?? "",
    transfer,
    toLeg: transfer ? legs[pos.legIndex + 1]! : null,
    arrived,
    stopNumber: Math.max(1, before + stopIndex),
    stopCount: Math.max(1, stopCount),
    key: `${pos.legIndex}:${stopIndex}:${transfer ? "t" : ""}${arrived ? "a" : ""}`,
  }
}

// ── Route signs ─────────────────────────────────────────────────────────────
// From data-raw/gtfs/routes.txt (feed 20261028): route_short_name for the ids whose bullet
// isn't the id itself (GS, FS, H → "S"; SI → "SIR"). Express variants (6X, 7X, FX; short names
// "6X" etc.) print the base letter; MTA's diamond bullet is not drawn (TRAVEL-HUD.md §4).
// The letter colour is not GTFS route_text_color (FFFFFF on every route but N Q R W, which fails
// 4.5:1 on the 4 5 6, B D F M, G and L/S fills) but the shared contrast rule (../ink.ts, lane P3).
const SHORT_NAME: Readonly<Record<string, string>> = { GS: "S", FS: "S", H: "S", SI: "SIR" }

export interface RouteSign {
  /** Letter or number printed in the bullet. */
  letter: string
  /** Bullet fill: the leg's colour (what the map draws). */
  color: string
  /** Letter colour: white or #0B0B0B, whichever contrasts more with `color` (../ink.ts). */
  ink: string
  /** An express variant (6X, 7X, FX). */
  express: boolean
}

export function routeSign(leg: Pick<TravelLeg, "routeId" | "color">): RouteSign {
  const id = leg.routeId
  const express = /^(6X|7X|FX)$/.test(id)
  const letter = SHORT_NAME[id] ?? (express ? id.slice(0, -1) : id)
  return { letter, color: leg.color, ink: bulletInk(leg.color), express }
}

/** Stop counter text, zero-padded to the width of the total ("03/07", "12/18"). */
export function stopCounter(state: Pick<HudState, "stopNumber" | "stopCount">): string {
  const w = Math.max(2, String(state.stopCount).length)
  return `${String(state.stopNumber).padStart(w, "0")}/${String(state.stopCount).padStart(w, "0")}`
}

/** Every stop of the trip on one line (transfer stations once), for the desktop strip map. */
export interface TripStop { name: string; ride: number; legIndex: number; transfer: boolean }

export function tripStops(path: Pick<TravelPath, "legs">): TripStop[] {
  const ranges = legRanges(path)
  const total = tripLengthM(path)
  const out: TripStop[] = []
  path.legs.forEach((leg, i) => {
    const r = ranges[i]!
    leg.stationNames.forEach((name, k) => {
      if (i > 0 && k === 0) return // the transfer station was the previous leg's last stop
      const at = r.start + (leg.stationM[k] ?? (k === 0 ? 0 : leg.lengthM))
      const last = k === leg.stationNames.length - 1
      out.push({ name, ride: total > 0 ? at / total : 0, legIndex: i, transfer: last && i < path.legs.length - 1 })
    })
  })
  return out
}
