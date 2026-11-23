// Station dive page layer (Lane S2). docs/TRANSITIONS.md has the API and the integration notes.
export { StationLayer, StationOverlay, StationPanel } from "./StationLayer"
export type {
  StationLayerHandle, StationLayerProps, StationOverlayHandle, StationOverlayProps, StationPanelHandle, StationPanelProps,
} from "./StationLayer"
export {
  buildStationTimeline, finishPhase, phaseAt, sequenceTo, ENTER, BACK, PAGE_TO_PAGE, PHASE_DURATION,
} from "./timeline"
export {
  applyStationState, applyOverlayState, applyPanelState, STATE_AFTER, POSE_OF, type ApplyStateOptions,
} from "./state"
export { createStubCamera, type StubCamera, type StubCameraOptions, type StubCameraCall } from "./stubCamera"
export { STATION_STYLE, bandRect, bandVh, centreRect } from "./style"
export { growInset, growRect } from "./clip"
export { cubicBezier, easeInOut, easeOut, type EaseFn } from "./ease"
export type {
  BuildStationOptions, DivePose, Gsap, PhaseEdge, StationCamera, StationLayerElements, StationOverlayElements,
  StationPanelElements, StationState,
} from "./types"
