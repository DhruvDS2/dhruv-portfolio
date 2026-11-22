"use client"
import { useEffect } from "react"
import { Leva, useControls } from "leva"
import { LAYERS, VERTICAL } from "../constants"

// The ?tune panel (A2). This module is the ONLY importer of leva, and <City> loads it
// with a dynamic import only in development and only when ?tune is in the URL, so
// visitors never download leva (it is a devDependency of apps/web).
export interface TuneValues {
  verticalScale: number
  layerGap: number
  pitchDeg: number
  yawDeg: number
  planeColor: string
  planeOpacity: number
  gridColor: string
  gridL1: number
  gridL2: number
  boroughLineL1: number
  boroughLine: number
}

export default function TunePanel({ initial, onChange }: { initial: TuneValues; onChange: (v: TuneValues) => void }) {
  const v = useControls("city", {
    verticalScale: { value: initial.verticalScale, min: VERTICAL.min, max: VERTICAL.max, step: 0.5 },
    layerGap: { value: initial.layerGap, min: LAYERS.gapMin, max: LAYERS.gapMax, step: 10 },
    pitchDeg: { value: initial.pitchDeg, min: -80, max: -10, step: 1 },
    yawDeg: { value: initial.yawDeg, min: -90, max: 90, step: 1 },
    planeColor: initial.planeColor,
    planeOpacity: { value: initial.planeOpacity, min: 0, max: 1, step: 0.01 },
    gridColor: initial.gridColor,
    gridL1: { value: initial.gridL1, min: 0, max: 0.3, step: 0.001 },
    gridL2: { value: initial.gridL2, min: 0, max: 0.3, step: 0.001 },
    boroughLineL1: { value: initial.boroughLineL1, min: 0, max: 0.6, step: 0.01 },
    boroughLine: { value: initial.boroughLine, min: 0, max: 0.6, step: 0.01 },
  })

  useEffect(() => {
    onChange(v)
  }, [v.verticalScale, v.layerGap, v.pitchDeg, v.yawDeg, v.planeColor, v.planeOpacity, v.gridColor, v.gridL1, v.gridL2, v.boroughLineL1, v.boroughLine]) // eslint-disable-line react-hooks/exhaustive-deps

  return <Leva collapsed={false} titleBar={{ title: "?tune" }} />
}
