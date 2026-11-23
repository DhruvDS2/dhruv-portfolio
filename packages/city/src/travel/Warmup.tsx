"use client"
// Warm-up (lane R4): the first trip down to a platform used to stall for ~0.6 s at its start (lane R3's platform
// materials compiling, its station environment and textures loading) and the first train for ~0.4 s (the car's
// materials). Once the map has settled and the page is idle, this compiles those programs off the critical path
// (WebGLRenderer.compileAsync with the scene's own lights, KHR_parallel_shader_compile where available) on small
// stand-in meshes, then drops the meshes. Draws nothing; no per-frame work.
import { useEffect } from "react"
import { useThree } from "@react-three/fiber"
import * as THREE from "three"
import { platformMaterials } from "../platform/materials"
import { whenIdle } from "../scene/landmarks/state"
import { carUniforms, createCarMaterial } from "../train/material"

export function PlatformWarmup({ ready }: { ready: boolean }) {
  const gl = useThree(s => s.gl)
  const scene = useThree(s => s.scene)
  const camera = useThree(s => s.camera)
  useEffect(() => {
    if (!ready) return
    let live = true
    const cancel = whenIdle(() => {
      if (!live) return
      const mats = platformMaterials(gl) // also starts the platform textures loading
      // The sign / mosaic materials carry a per-station atlas on uv channel 1 when drawn: compile them that way.
      const stand = new THREE.CanvasTexture(document.createElement("canvas"))
      stand.channel = 1
      const prevSign = mats.sign.map, prevMosaic = mats.mosaic.map
      if (!prevSign) mats.sign.map = stand
      if (!prevMosaic) mats.mosaic.map = stand
      const group = new THREE.Group()
      const plane = new THREE.PlaneGeometry(1, 1)
      plane.setAttribute("uv1", plane.getAttribute("uv"))
      for (const m of [mats.tile, mats.concrete, mats.ballast, mats.steel, mats.column, mats.tube, mats.sign, mats.mosaic]) group.add(new THREE.Mesh(plane, m))
      const u = carUniforms()
      const car = [createCarMaterial(u, false), createCarMaterial(u, true)]
      for (const m of car) { m.envMap = mats.env; m.envMapRotation = mats.envRotation; group.add(new THREE.InstancedMesh(plane, m, 1)) }
      group.position.set(0, -1e5, 0) // never seen
      const done = () => {
        if (mats.sign.map === stand) mats.sign.map = prevSign
        if (mats.mosaic.map === stand) mats.mosaic.map = prevMosaic
        plane.dispose(); stand.dispose()
        for (const m of car) m.dispose()
      }
      gl.compileAsync(group, camera, scene).then(done, done)
    }, 4000)
    return () => { live = false; cancel() }
  }, [ready, gl, scene, camera])
  return null
}
