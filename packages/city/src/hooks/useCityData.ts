import { useEffect, useRef, useState } from "react"
import type { SubwayData, BoroughData } from "../types"
import { loadSubway, loadBoroughs, loadCity2, type CityData } from "../loaders"

export interface CityDataState {
  city: CityData | null
  subway: SubwayData | null
  boroughs: BoroughData | null
  settled: boolean // all three requests finished (loaded or failed)
}

// Loads the three data files and reports 0..1 progress. Each file is one third;
// city.bin's third streams with its content-length when the server sends one,
// otherwise it steps 0 → 1 like the JSON files. Progress only moves forward and
// reaches exactly 1 once all three have settled (a failed file counts as settled,
// so the loading screen never hangs).
export function useCityData(
  urls: { city: string; subway: string; boroughs: string },
  onProgress?: (p: number) => void,
): CityDataState {
  const [state, setState] = useState<CityDataState>({ city: null, subway: null, boroughs: null, settled: false })
  const progressRef = useRef(onProgress)
  useEffect(() => { progressRef.current = onProgress })

  useEffect(() => {
    let cancelled = false
    const part = { city: 0, subway: 0, boroughs: 0 }
    const done = { city: false, subway: false, boroughs: false }
    let last = -1
    const emit = () => {
      if (cancelled) return
      const p = (part.city + part.subway + part.boroughs) / 3
      if (p > last) { last = p; progressRef.current?.(p) }
    }
    setState({ city: null, subway: null, boroughs: null, settled: false })
    emit()

    const finish = <K extends keyof typeof done>(key: K, value: CityDataState[K]) => {
      if (cancelled) return
      part[key] = 1
      done[key] = true
      emit()
      const settled = done.city && done.subway && done.boroughs
      setState(s => ({ ...s, [key]: value, settled }))
    }

    loadCity2(urls.city, f => { if (f !== null) { part.city = Math.max(part.city, f); emit() } })
      .then(d => finish("city", d), () => finish("city", null))
    loadSubway(urls.subway).then(d => finish("subway", d), () => finish("subway", null))
    loadBoroughs(urls.boroughs).then(d => finish("boroughs", d), () => finish("boroughs", null))

    return () => { cancelled = true }
  }, [urls.city, urls.subway, urls.boroughs])

  return state
}
