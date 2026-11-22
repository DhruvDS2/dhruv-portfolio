// The subway ride (lane T2): the pure half, for the app's master timeline (T4) and the HUD (T3).
// No three.js here: the canvas half (RideLayer.tsx) is mounted by <City>.
//
// Not yet exported from the package (index.ts / package.json are Lane I's): see
// docs/handoffs/t2-to-i.md #1 for the `./travel` subpath export. Until then the app's dev route
// imports this file by relative path.
export { TRAVEL_URL, PROJECT_LEG_ROUTE, PROJECT_LEG_COLOR, loadTravel, indexTravel, travelRange, parseTarget, getTravelPath, isSectionId } from "./data"
export type { TravelIndex, TravelRange, TravelContext } from "./data"
export { rideSchedule, scheduleFor, rideCursor, nextStop, movingSeconds, legProfile, legSpeed, ACCEL_SHARE } from "./schedule"
export type { RideSchedule, RideScheduleOptions, RideLegTiming, RideTransferTiming, RideCursor } from "./schedule"
export { RIDE_VIEW } from "./pose"
export type { CamParams, RideFrame } from "./pose"
export {
  deepLinkDive, defaultBandRect, hasDiveExtras, labelSlabCorners, projectPoint, slabRect, LABEL_SLAB, DIVE_REGION_FPS,
} from "./dive"
export type { CityDiveExtras } from "./dive"
