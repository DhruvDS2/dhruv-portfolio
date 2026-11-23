// The CityApi <City> exposes through its ref (React 19 ref-as-prop + useImperativeHandle).
//
//   real (T2)     getTravelPath, resetView, flyTo("home")
//   real (C4)     setTripPose (travel/TripLayer.tsx: layer split, ride, rejoin + swoop); setRidePose is a
//                 deprecated no-op (T2's descend/ride camera was replaced, docs/CITY-FINAL-RUN.md)
//   real (S1)     getLabelRect, frameBand, setRenderRegion, setDivePose (travel/dive.ts), plus two extras
//                 not in the frozen CityApi yet (CityDiveExtras: getStationRect, setDiveStation;
//                 docs/handoffs/s1-to-i.md #1)
//   real (R4)     setPlatformPose (travel/platform.ts: map ↔ entrance ↔ stairs ↔ platform camera), setTrainPose
//                 (train/state.ts), plus extras not in the frozen CityApi yet (CityPlatformExtras: setPlatformClip,
//                 getTrainDoorRect, setTrainSign, platformSource; docs/handoffs/r4-to-i.md)
//   stubs (T4)    travelTo → resolved, flyTo(section) → resolved (travelTo replaces every flyTo)
//   stub (E/F)    setFocus → no-op (the zone focus is still the `focus` prop)
// Every stub is marked "STUB(<lane>)" so the lane that owns it finds it.
import type { RefObject } from "react"
import type { CityApi, ProjectStation, SubwayData } from "../types"
import { getTravelPath, type TravelIndex } from "./data"
import { setTripPose, type TripState } from "./TripLayer"
import { insetPlatformRect, setPlatformClip, setPlatformPose, type PlatformState } from "./platform"
import type { CityPlatformExtras } from "./platformPose"
import { setTrainPose, setTrainSign, trainDoorRect, type TrainState } from "../train/state"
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
  platform: PlatformState
  train: TrainState
}

const resetView = () => window.dispatchEvent(new CustomEvent("city:reset-view"))

export function createCityApi({ trip, dive, travel, subway, projects, platform, train }: CityApiDeps): CityApi & CityDiveExtras & CityPlatformExtras {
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
    setPlatformPose(id, pose) { setPlatformPose(platform, id, pose) },
    setTrainPose(id, pose) {
      setTrainPose(train, id, pose)
      // The framing: to R3's along view (the platform photo's) over the first 35% of the arrival, and there while
      // the train stops, the doors open and the next platform grows out of the door at the middle of the frame.
      const a = Number.isFinite(pose.arrive) ? Math.min(1, Math.max(0, pose.arrive / 0.35)) : 0
      platform.trainView = train.id && train.id === platform.id ? a * a * (3 - 2 * a) : 0
    },
    setPlatformClip(id, rect) { setPlatformClip(platform, id, rect) },
    getTrainDoorRect(id) { return trainDoorRect(train, platform, id) },
    setTrainSign(sign) { setTrainSign(train, sign) },
    platformSource() { return platform.source },
    platformStatus() {
      const c = platform.active ? platform.camera.position : null
      return {
        id: platform.id, dive: platform.dive, stairs: platform.stairs, active: platform.active, underground: platform.underground,
        eye: c ? [c.x, c.y, c.z] : null, inset: platform.inset?.id ?? null, cam: { ...platform.applied },
        train: { id: train.id, arrive: train.arrive, doors: train.doors, routeId: train.sign?.routeId ?? null, destination: train.sign?.destination ?? null },
      }
    },
    getPlatformRect(id, region) { return platformRect(id, region) ?? insetPlatformRect(platform, id, region) }, // R3 (runtime.ts); R4: the doorway's next platform, through the inset camera
    travelTo() { return Promise.resolve() },         // STUB(T4): the one master timeline
  }
}
