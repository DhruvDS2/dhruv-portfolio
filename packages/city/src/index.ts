export { City } from "./City"
export { project } from "./projection"
export * from "./constants"
export { themeUniforms, getTheme, setTheme, onTheme, palette } from "./theme"
export { LANDMARKS } from "./data/landmarks"
export * from "./platform" // R3: station platforms (PlatformScene, setActivePlatform, platformRect, platformView, …)
export type {
  CityProps, CityApi, SectionId, SectionDef, LandmarkDef, ZoneDef, ZoneRings, ProjectStation, TransitionPhase, ScreenRect,
  DivePose, TravelTarget, TravelLeg, TravelPath, RideStation, TravelData, RidePose, TripPose, ThemeName, ScopeBounds, PlatformDef, PlatformsData, PlatformPose, TrainPose,
  BuildingRecord, SubwayData, BoroughData,
} from "./types"
