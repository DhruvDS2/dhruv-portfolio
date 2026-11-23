// Station platforms (REALISM RUN, lane R3). See layout.ts for the local frame and runtime.ts for the store.
export { Platforms } from "./Platforms"
export { PlatformScene } from "./PlatformScene"
export {
  PLATFORMS_URL, loadPlatforms, getPlatformDef, setActivePlatform, getActivePlatform, onPlatformChange, platformRect,
} from "./runtime"
export { platformView, platformEstablishingView, regionCorners, viewX, stairFootLocal, worldFromLocal, localFromWorld, wallLayout, isNarrow, columnXs, HANG_Z, L as PLATFORM_LAYOUT } from "./layout"
export type { PlatformRecord, PlatformRegion, PlatformView, PlatformScreenRect } from "./layout"
