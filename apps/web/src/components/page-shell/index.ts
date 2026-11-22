// Page shell (Lane S3): the band, the panel's footer, the h1 focus island and the DOM/event
// contract for the station-dive timeline. Composed in app/(sections)/layout.tsx.
export { ShellBand } from "./ShellBand"
export { ShellFooter } from "./ShellFooter"
export { StationFocus } from "./StationFocus"
export {
  SHELL_SELECTORS, STATION_H1_ID, FOLD_END_EVENT, PHASE_ATTR, FOCUS_FALLBACK_MS, BAND_HEIGHT,
  focusStationHeading, getBandRect,
} from "./contract"
