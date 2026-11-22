// The CityApi <City> exposes through its ref (React 19 ref-as-prop + useImperativeHandle).
//
//   real (T2)     getTravelPath, setRidePose, resetView, flyTo("home")
//   stubs (S1)    getLabelRect → null, frameBand → resolved, setRenderRegion / setDivePose → no-op
//   stubs (T4)    travelTo → resolved, flyTo(section) → resolved (travelTo replaces every flyTo)
//   stub (E/F)    setFocus → no-op (the zone focus is still the `focus` prop)
// Every stub is marked "STUB(<lane>)" so the lane that owns it finds it.
import type { RefObject } from "react"
import type { CityApi, ProjectStation, SubwayData } from "../types"
import { getTravelPath, type TravelIndex } from "./data"
import { setRidePose, type RideState } from "./RideLayer"

export interface CityApiDeps {
  ride: RideState
  travel: RefObject<TravelIndex | null>
  subway: RefObject<SubwayData | null>
  projects: RefObject<readonly ProjectStation[] | null | undefined>
}

const resetView = () => window.dispatchEvent(new CustomEvent("city:reset-view"))

export function createCityApi({ ride, travel, subway, projects }: CityApiDeps): CityApi {
  return {
    flyTo(id) {
      if (id === "home") resetView()
      return Promise.resolve() // STUB(T4): travelTo replaces flyTo for sections
    },
    setFocus() { /* STUB(E/F): zone focus still comes from the `focus` prop */ },
    resetView,
    getLabelRect() { return null },                  // STUB(S1)
    frameBand() { return Promise.resolve() },        // STUB(S1)
    setRenderRegion() { /* STUB(S1): scissor + 30 fps cap; hook into RideLayer's LayerRenderer */ },
    setDivePose() { /* STUB(S1) */ },
    getTravelPath(from, to) {
      return getTravelPath(travel.current, from, to, { subway: subway.current, projects: projects.current })
    },
    setRidePose(path, pose) { setRidePose(ride, path, pose) },
    travelTo() { return Promise.resolve() },         // STUB(T4): the one master timeline
  }
}
