// Ride HUD (Lane T3). docs/TRAVEL-HUD.md has the API and the integration notes.
// Import from "@dhruv/ui/travel" once the integrator adds that subpath (handoff t3-to-i #1).
export { RideHud, RIDE_HUD_LABELS, RIDE_HUD_MOTION } from "./RideHud"
export type { RideHudHandle, RideHudLabels, RideHudProps } from "./RideHud"
export { hudStateAt, legRanges, locateRide, routeSign, stopCounter, tripLengthM, tripStops } from "./state"
export type { HudState, LegRange, RidePosition, RouteSign, TripStop } from "./state"
