// The trip (T2's ride data + C4's layer-split choreography): the pure half, for the app's master
// timeline (apps/web/src/lib/travel.ts) and the HUD. No three.js here: the canvas half (TripLayer.tsx,
// camera.ts) is mounted by <City>.
export { TRAVEL_URL, PROJECT_LEG_ROUTE, PROJECT_LEG_COLOR, loadTravel, indexTravel, travelRange, parseTarget, getTravelPath, isSectionId } from "./data"
export type { TravelIndex, TravelRange, TravelContext } from "./data"
export { tripSchedule, scheduleFor, rideCursor, nextStop, rideSeconds, legProfile, legSpeed, ACCEL_SHARE } from "./schedule"
export type { TripSchedule, TripScheduleOptions, RideLegTiming, RideTransferTiming, RideCursor } from "./schedule"
export { RIDE_VIEW } from "./pose"
export type { CamParams, TripFrame } from "./pose"
export {
  deepLinkDive, defaultBandRect, hasDiveExtras, projectPoint, slabRect, DIVE_REGION_FPS,
} from "./dive"
export type { CityDiveExtras } from "./dive"
export { SPLIT as PLATFORM_SPLIT, PLATFORM_EASE_BEZIER, pathS, poseAt, hasPlatformExtras } from "./platformPose"
export type { CityPlatformExtras, PlatformStatus } from "./platformPose"
