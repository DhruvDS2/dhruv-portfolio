// The CityApi <City> exposes through its ref (React 19 ref-as-prop + useImperativeHandle).
//
//   real (T2)     getTravelPath, resetView, flyTo("home")
//   real (C4)     setTripPose (travel/TripLayer.tsx: layer split, ride, rejoin + swoop); setRidePose is a
//                 deprecated no-op (T2's descend/ride camera was replaced, docs/CITY-FINAL-RUN.md)
//   real (S1)     getLabelRect, frameBand, setRenderRegion, setDivePose (travel/dive.ts), plus two extras
//                 not in the frozen CityApi yet (CityDiveExtras: getStationRect, setDiveStation;
//                 docs/handoffs/s1-to-i.md #1)
//   stubs (T4)    travelTo → resolved, flyTo(section) → resolved (travelTo replaces every flyTo)
//   stub (E/F)    setFocus → no-op (the zone focus is still the `focus` prop)
// Every stub is marked "STUB(<lane>)" so the lane that owns it finds it.
import type { RefObject } from "react"
import type { CityApi, ProjectStation, SubwayData } from "../types"
import { getTravelPath, type TravelIndex } from "./data"
import { setTripPose, type TripState } from "./TripLayer"
import { platformRect } from "../platform/runtime"
import {
  frameBand, labelRect, setDivePose, setDiveStation, setRenderRegion, stationRect, type CityDiveExtras, type DiveState,
} from "./dive"

export interface CityApiDeps {
  trip: TripState
  dive: DiveState
  travel: RefObject<TravelIndex | null>
  subway: RefObject<SubwayData | null>
  projects: RefObject<readonly ProjectStation[] | null | undefined>
}

const resetView = () => window.dispatchEvent(new CustomEvent("city:reset-view"))

export function createCityApi({ trip, dive, travel, subway, projects }: CityApiDeps): CityApi & CityDiveExtras {
  return {
    flyTo(id) {
      if (id === "home") resetView()
      return Promise.resolve() // STUB(T4): travelTo replaces flyTo for sections
    },
    setFocus() { /* STUB(E/F): zone focus still comes from the `focus` prop */ },
    resetView,
    // Station dive (S1): pose setters only, no tween or timer; evaluated in the next frame.
    getLabelRect(id) { return labelRect(dive, id) },
    frameBand(id, rect) { frameBand(dive, id, rect); return Promise.resolve() },
    setRenderRegion(rect) { setRenderRegion(dive, rect) },
    setDivePose(id, pose) { setDivePose(dive, id, pose) },
    getStationRect(id) { return stationRect(dive, id) },
    setDiveStation(target) { setDiveStation(dive, target) },
    getTravelPath(from, to) {
      return getTravelPath(travel.current, from, to, { subway: subway.current, projects: projects.current })
    },
    setRidePose() { /* deprecated (city final run): T2's descend/ride camera is gone; use setTripPose */ },
    setTripPose(path, pose) { setTripPose(trip, path, pose) },
    setPlatformPose() {},                             // STUB(R4): realism run map ↔ platform
    setTrainPose() {},                                // STUB(R4): realism run train arrival
    getPlatformRect(id, region) { return platformRect(id, region) }, // R3: platform/runtime.ts (null unless id's platform is drawn)
    travelTo() { return Promise.resolve() },         // STUB(T4): the one master timeline
  }
}
