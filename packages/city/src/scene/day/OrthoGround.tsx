"use client"
// The day ground (lane R2, REALISM RUN): NYC's 2018 orthoimagery (public/ortho, scripts/data/ortho.mjs;
// © City of New York (OTI), CC BY 4.0) draped on the street layer under the buildings, so parks, streets,
// piers and water by day are the real ones. Night: not drawn (R1's look).
//
// Tiled with LOD by zoom, in ONE draw call:
//   - the tiles are Web Mercator XYZ z14–z17 (index.json says which exist: no request ever 404s);
//   - every frame the camera's ground footprint (view.ts) and its metres per CSS pixel pick the target zoom
//     (the coarsest whose texel ≤ DAY.ortho.texelPerCssPx CSS px), and the tiles of that zoom and of every
//     coarser one under the footprint are wanted; coarser tiles are drawn below finer ones (a small lift per
//     zoom wins the depth test), so a view never has holes while the finer tiles stream in;
//   - tiles load lazily (fetch → createImageBitmap, off the main thread; ≤ DAY.ortho.maxLoads at once,
//     coarse and central first) into the layers of ONE THREE.DataArrayTexture (256² sRGB, LRU-evicted when
//     the layers run out). Each layer carries its own mip chain, made off the main thread by createImageBitmap's
//     resize and uploaded level by level: no bleeding between tiles, and no generateMipmap over the whole
//     array per upload (a long task in software GL and on phones);
//   - one instanced quad per drawn tile (rect in scene metres from the tile's exact corners through the
//     shared projection, layer, zoom) on three's MeshStandardMaterial: the morning sun, the soft shadows of
//     the buildings and the fog land on the imagery like on everything else.
// Textured roofs (roofProjection.ts): an unlit copy of the same quads (layer ROOF_PROJ_LAYER) is rendered
// top-down into a render target over the view's ground box whenever the drawn tiles or the view change;
// the day building material projects it onto the roofs.
// The first tiles are requested only after this mounts (City.tsx mounts it at build stage 1, by day):
// nothing here blocks the first paint.
import { useEffect, useMemo, useRef } from "react"
import { useFrame, useThree } from "@react-three/fiber"
import * as THREE from "three"
import { K, LAT0, LON0, cosLat as COS0, project } from "../../projection"
import { themeUniforms } from "../../theme"
import { DAY } from "./config"
import { groundRect, metresPerCssPx, type GroundRect } from "./view"
import { pxPerUnitAt, viewCamera, viewIsPerspective } from "../../view" // R4's shared view scale (decision 78)
import { ROOF_PROJ_LAYER, ROOF_PROJ_SIZE, roofProjection } from "./roofProjection"

interface ZoomIndex { x0: number; y0: number; cols: number; rows: number; count: number; mask: string }
interface OrthoIndex { tileSize: number; zooms: Record<string, ZoomIndex>; attribution: string }
interface Zoom { z: number; x0: number; y0: number; cols: number; rows: number; bits: Uint8Array }
interface Slot { key: string; z: number; rect: [number, number, number, number]; used: number }

const TILE = 256
const EARTH = 2 * Math.PI * 6378137

function lonOf(x: number, z: number) { return (x / 2 ** z) * 360 - 180 }
function latOf(y: number, z: number) { return (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / 2 ** z))) * 180) / Math.PI }
function tileX(lon: number, z: number) { return ((lon + 180) / 360) * 2 ** z }
function tileY(lat: number, z: number) {
  const r = (lat * Math.PI) / 180
  return ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z
}
// Scene → lon/lat: the inverse of projection.ts (x = (lon − LON0) cosLat K, z = −(lat − LAT0) K).
const lonFromX = (x: number) => x / (COS0 * K) + LON0
const latFromZ = (z: number) => LAT0 - z / K

const VERT_PARS = /* glsl */ `
  attribute vec4 aRect;   // x0 (west), z0 (north), x1, z1: scene metres
  attribute vec2 aTile;   // texture-array layer, zoom
  uniform float uZoomLift;
  uniform float uGroundY;
  varying vec3 vOrthoUv;
`
const FRAG_PARS = /* glsl */ `
  uniform sampler2DArray uOrtho;
  uniform float uOrthoGain;
  uniform float uOrthoSat;
  varying vec3 vOrthoUv;
`

export function OrthoGround({ url = DAY.ortho.url }: { url?: string }) {
  const { gl, size, scene } = useThree()
  const invalidate = useThree(s => s.invalidate)
  const phone = size.width < 768
  const slots = phone ? DAY.ortho.slotsPhone : DAY.ortho.slots

  const built = useMemo(() => {
    const array = new THREE.DataArrayTexture(null, TILE, TILE, slots)
    array.format = THREE.RGBAFormat
    array.type = THREE.UnsignedByteType
    array.colorSpace = THREE.SRGBColorSpace
    array.generateMipmaps = true    // allocates the mip levels (texStorage3D) …
    array.mipmapsAutoUpdate = false // … which the uploads fill per layer (no whole-array generateMipmap)
    array.minFilter = THREE.LinearMipmapLinearFilter
    array.magFilter = THREE.LinearFilter
    array.wrapS = array.wrapT = THREE.ClampToEdgeWrapping
    array.anisotropy = Math.min(4, gl.capabilities.getMaxAnisotropy())
    array.source.dataReady = false // allocate the layers on the GPU without uploading any pixels
    array.needsUpdate = true

    // A unit quad in xz (x east 0..1, z south 0..1), normal up; one instance per drawn tile.
    const geo = new THREE.InstancedBufferGeometry()
    geo.setAttribute("position", new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 0, 1, 1, 0, 1], 3))
    geo.setAttribute("normal", new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3))
    geo.setIndex([0, 2, 1, 1, 2, 3])
    const rect = new THREE.InstancedBufferAttribute(new Float32Array(slots * 4), 4)
    const tile = new THREE.InstancedBufferAttribute(new Float32Array(slots * 2), 2)
    rect.setUsage(THREE.DynamicDrawUsage)
    tile.setUsage(THREE.DynamicDrawUsage)
    geo.setAttribute("aRect", rect)
    geo.setAttribute("aTile", tile)
    geo.instanceCount = 0

    const uniforms = {
      uOrtho: { value: array },
      uZoomLift: { value: DAY.ortho.zoomLift },
      uGroundY: { value: DAY.ortho.y },
      uOrthoGain: { value: DAY.ortho.gain },
      uOrthoSat: { value: DAY.ortho.saturation },
    }
    const material = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, transparent: true })
    material.toneMapped = false
    material.onBeforeCompile = shader => {
      Object.assign(shader.uniforms, uniforms)
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", `#include <common>\n${VERT_PARS}`)
        .replace("#include <begin_vertex>", /* glsl */ `
          vec3 transformed = vec3(mix(aRect.x, aRect.z, position.x), uGroundY + (aTile.y - 14.0) * uZoomLift, mix(aRect.y, aRect.w, position.z));
          // Half-texel inset: bilinear filtering stays inside the tile's own layer at its edges.
          vOrthoUv = vec3((0.5 + position.xz * 255.0) / 256.0, aTile.x);`)
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", `#include <common>\n${FRAG_PARS}`)
        .replace("#include <map_fragment>", /* glsl */ `
          vec4 orthoTexel = texture(uOrtho, vOrthoUv);
          vec3 oc = orthoTexel.rgb * uOrthoGain;
          float ol = dot(oc, vec3(0.2126, 0.7152, 0.0722));
          diffuseColor *= vec4(max(mix(vec3(ol), oc, uOrthoSat), 0.0), orthoTexel.a);`)
    }
    material.customProgramCacheKey = () => "r2-ortho-ground-1"
    const mesh = new THREE.Mesh(geo, material)
    mesh.frustumCulled = false
    mesh.receiveShadow = true
    mesh.renderOrder = -3 // after the land / water fills (−10…−4), which it covers
    mesh.matrixAutoUpdate = false
    mesh.visible = false

    // The unlit top-down copy for the roof projection (linear out; the sRGB render target encodes it).
    const projMaterial = new THREE.ShaderMaterial({
      uniforms: { uOrtho: uniforms.uOrtho, uOrthoGain: uniforms.uOrthoGain, uOrthoSat: uniforms.uOrthoSat },
      vertexShader: /* glsl */ `
        attribute vec4 aRect;
        attribute vec2 aTile;
        varying vec3 vOrthoUv;
        void main() {
          vec3 p = vec3(mix(aRect.x, aRect.z, position.x), (aTile.y - 14.0) * 0.08, mix(aRect.y, aRect.w, position.z));
          vOrthoUv = vec3((0.5 + position.xz * 255.0) / 256.0, aTile.x);
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        precision highp sampler2DArray;
        uniform sampler2DArray uOrtho;
        uniform float uOrthoGain;
        uniform float uOrthoSat;
        varying vec3 vOrthoUv;
        void main() {
          vec4 t = texture(uOrtho, vOrthoUv);
          vec3 c = t.rgb * uOrthoGain;
          float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
          gl_FragColor = vec4(max(mix(vec3(l), c, uOrthoSat), 0.0), t.a);
        }`,
    })
    const projMesh = new THREE.Mesh(geo, projMaterial)
    projMesh.frustumCulled = false
    projMesh.matrixAutoUpdate = false
    projMesh.layers.set(ROOF_PROJ_LAYER)
    const projSize = phone ? ROOF_PROJ_SIZE.phone : ROOF_PROJ_SIZE.desktop
    const projRT = new THREE.WebGLRenderTarget(projSize, projSize, { depthBuffer: false })
    projRT.texture.colorSpace = THREE.SRGBColorSpace
    projRT.texture.generateMipmaps = false
    projRT.texture.minFilter = THREE.LinearFilter
    const projCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 6000)
    projCam.up.set(0, 0, -1) // north up: the image's top row is the box's minZ
    projCam.layers.set(ROOF_PROJ_LAYER)
    return { array, geo, rect, tile, material, mesh, projMaterial, projMesh, projRT, projCam }
  }, [gl, slots, phone])

  useEffect(() => () => {
    built.array.dispose(); built.geo.dispose(); built.material.dispose(); built.projMaterial.dispose(); built.projRT.dispose()
    roofProjection.uRoofProjOn.value = 0
    roofProjection.uRoofProj.value = null
  }, [built])

  // The tile index (which tiles exist per zoom), fetched once on mount.
  const index = useRef<Zoom[] | null>(null)
  useEffect(() => {
    let live = true
    fetch(`${url}/index.json`).then(r => (r.ok ? r.json() : null)).then((j: OrthoIndex | null) => {
      if (!live || !j) return
      index.current = Object.entries(j.zooms).map(([z, v]) => ({
        z: Number(z), x0: v.x0, y0: v.y0, cols: v.cols, rows: v.rows,
        bits: Uint8Array.from(atob(v.mask), c => c.charCodeAt(0)),
      })).sort((a, b) => a.z - b.z)
      invalidate()
    }).catch(() => {})
    return () => { live = false }
  }, [url, invalidate])

  const st = useRef({
    slots: [] as (Slot | null)[],
    byKey: new Map<string, number>(),
    loading: new Set<string>(),
    ready: [] as { key: string; z: number; rect: Slot["rect"]; bitmaps: ImageBitmap[] }[],
    frame: 0,
    drawKey: "",
    projKey: "",
    projAt: -Infinity,
    clear: new THREE.Color(),
    rectG: { minX: 0, maxX: 0, minZ: 0, maxZ: 0 } as GroundRect,
    src: new THREE.Texture(),
    dst: new THREE.Vector3(),
  })
  useEffect(() => { st.current.slots = new Array(slots).fill(null); st.current.byKey.clear() }, [slots, built])
  // Drop decoded bitmaps that never got uploaded.
  useEffect(() => () => { for (const r of st.current.ready) for (const b of r.bitmaps) b.close(); st.current.ready.length = 0 }, [built])

  useFrame(({ camera: r3fCamera }) => {
    const s = st.current
    const { mesh } = built
    // This frame's drawing camera (R4's view.ts: the perspective aerial, or the orthographic map).
    const drawing = viewCamera()
    const camera = drawing ?? r3fCamera
    const day = themeUniforms.uDay.value > 0.5
    mesh.visible = day && built.geo.instanceCount > 0
    if (!day) roofProjection.uRoofProjOn.value = 0
    const zooms = index.current
    if (!day || !zooms) return
    s.frame++

    // 1. Uploads of decoded tiles (a few per frame), each into a free or least-recently-used layer.
    let uploads = 0
    while (s.ready.length && uploads < DAY.ortho.uploadsPerFrame) {
      const t = s.ready.shift()!
      let k = s.slots.findIndex(x => x === null)
      if (k < 0) {
        let oldest = Infinity
        for (let i = 0; i < s.slots.length; i++) {
          const sl = s.slots[i]!
          if (sl.used < s.frame - 1 && sl.used < oldest) { oldest = sl.used; k = i }
        }
      }
      if (k < 0) { for (const b of t.bitmaps) b.close(); continue } // every layer is on screen: drop it (re-requested if still wanted)
      const old = s.slots[k]
      if (old) s.byKey.delete(old.key)
      for (let level = 0; level < t.bitmaps.length; level++) { // the full tile, then its mips (256 → 1)
        s.src.image = t.bitmaps[level]
        gl.copyTextureToTexture(s.src, built.array, null, s.dst.set(0, 0, k), 0, level)
        t.bitmaps[level].close()
      }
      s.slots[k] = { key: t.key, z: t.z, rect: t.rect, used: s.frame }
      s.byKey.set(t.key, k)
      uploads++
    }
    if (uploads) invalidate()

    // 2. What the view needs: the ground footprint, and the target zoom from metres per CSS pixel.
    if (!groundRect(camera, 0, s.rectG)) return
    const g = s.rectG
    const pad = Math.max(g.maxX - g.minX, g.maxZ - g.minZ) * 0.06
    const cx = (g.minX + g.maxX) / 2, cz = (g.minZ + g.maxZ) / 2
    const cosLat = Math.cos((latFromZ(cz) * Math.PI) / 180)
    const texel = (z: number) => (EARTH * cosLat) / (TILE * 2 ** z) // ground metres per tile pixel
    // Orthographic: one target zoom for the whole view (metres per pixel are the same everywhere).
    // Perspective: every zoom up to the finest, and each tile is kept only where the distance needs it.
    const persp = drawing ? viewIsPerspective() : !(camera as THREE.OrthographicCamera).isOrthographicCamera
    // Metres per CSS px at a ground point (view.ts pxPerUnitAt: one formula for both camera kinds) × the texel bias.
    const need = (x: number, z: number) => (drawing ? 1 / Math.max(1e-9, pxPerUnitAt(x, 0, z)) : metresPerCssPx(camera, size.width, size.height, x, z)) * DAY.ortho.texelPerCssPx
    let target = zooms[0].z
    for (const zi of zooms) {
      target = zi.z
      if (!persp && texel(zi.z) <= need(cx, cz)) break
    }
    const lonW = lonFromX(g.minX - pad), lonE = lonFromX(g.maxX + pad)
    const latN = latFromZ(g.minZ - pad), latS = latFromZ(g.maxZ + pad)

    // Wanted tiles, coarse → fine; stop refining when the layers would run out.
    const want: { key: string; z: number; x: number; y: number; d: number }[] = []
    for (const zi of zooms) {
      if (zi.z > target) break
      const tx0 = Math.max(zi.x0, Math.floor(tileX(lonW, zi.z))), tx1 = Math.min(zi.x0 + zi.cols - 1, Math.floor(tileX(lonE, zi.z)))
      const ty0 = Math.max(zi.y0, Math.floor(tileY(latN, zi.z))), ty1 = Math.min(zi.y0 + zi.rows - 1, Math.floor(tileY(latS, zi.z)))
      const level: typeof want = []
      for (let y = ty0; y <= ty1; y++) for (let x = tx0; x <= tx1; x++) {
        const bit = (y - zi.y0) * zi.cols + (x - zi.x0)
        if (!((zi.bits[bit >> 3] >> (bit & 7)) & 1)) continue
        const [rx0, rz0] = project(lonOf(x, zi.z), latOf(y, zi.z))
        const [rx1, rz1] = project(lonOf(x + 1, zi.z), latOf(y + 1, zi.z))
        const tx = (rx0 + rx1) / 2, tz = (rz0 + rz1) / 2
        if (persp && zi.z > zooms[0].z && texel(zi.z - 1) <= need(tx, tz)) continue // the parent is fine enough here
        level.push({ key: `${zi.z}/${x}/${y}`, z: zi.z, x, y, d: Math.hypot(tx - cx, tz - cz) })
      }
      if (want.length + level.length > slots && zi.z > zooms[0].z) break
      level.sort((a, b) => a.d - b.d)
      want.push(...level)
    }

    // 3. Request the missing ones (coarse and central first).
    for (const w of want) {
      if (s.loading.size >= DAY.ortho.maxLoads) break
      if (s.byKey.has(w.key) || s.loading.has(w.key) || s.ready.some(r => r.key === w.key)) continue
      s.loading.add(w.key)
      const [rx0, rz0] = project(lonOf(w.x, w.z), latOf(w.y, w.z))
      const [rx1, rz1] = project(lonOf(w.x + 1, w.z), latOf(w.y + 1, w.z))
      fetch(`${url}/${w.key}.webp`)
        .then(r => (r.ok ? r.blob() : Promise.reject(new Error(String(r.status)))))
        .then(b => createImageBitmap(b, { premultiplyAlpha: "none", colorSpaceConversion: "none" }))
        .then(async full => {
          const bitmaps = [full]
          for (let size = TILE / 2; size >= 1; size /= 2) {
            bitmaps.push(await createImageBitmap(full, { resizeWidth: size, resizeHeight: size, resizeQuality: "medium", premultiplyAlpha: "none", colorSpaceConversion: "none" }))
          }
          s.ready.push({ key: w.key, z: w.z, rect: [rx0, rz0, rx1, rz1], bitmaps })
          invalidate()
        })
        .catch(() => {})
        .finally(() => { s.loading.delete(w.key) })
    }

    // 4. The draw list: every wanted tile already in a layer (coarse first; finer ones lifted above).
    const rect = built.rect.array as Float32Array, tile = built.tile.array as Float32Array
    let n = 0, key = ""
    for (const w of want) {
      const k = s.byKey.get(w.key)
      if (k === undefined) continue
      const sl = s.slots[k]!
      sl.used = s.frame
      rect.set(sl.rect, n * 4)
      tile[n * 2] = k
      tile[n * 2 + 1] = sl.z
      key += `${k},`
      n++
    }
    if (key !== s.drawKey) {
      s.drawKey = key
      built.geo.instanceCount = n
      built.rect.needsUpdate = true
      built.tile.needsUpdate = true
      built.rect.clearUpdateRanges(); built.rect.addUpdateRange(0, n * 4)
      built.tile.clearUpdateRanges(); built.tile.addUpdateRange(0, n * 2)
    }
    mesh.visible = n > 0

    // 5. The roof projection: re-render when the drawn tiles or the (padded, stepped) ground box change.
    if (n > 0) {
      const w = (g.maxX - g.minX) * 1.3, h = (g.maxZ - g.minZ) * 1.3
      const side = 2 ** (Math.ceil(Math.log2(Math.max(w, h)) * 4) / 4)      // stepped size: no re-render per pixel of zoom
      const q = side / 16                                                   // and a snapped centre
      const pcx = Math.round(cx / q) * q, pcz = Math.round(cz / q) * q
      const pk = `${key}|${pcx}|${pcz}|${side}`
      const now = performance.now()
      if (pk !== s.projKey && now - s.projAt > 150) { // at most ~7 per second while the view or the tiles change
        s.projKey = pk
        s.projAt = now
        const { projCam, projRT } = built
        projCam.left = -side / 2; projCam.right = side / 2; projCam.top = side / 2; projCam.bottom = -side / 2
        projCam.position.set(pcx, 3000, pcz)
        projCam.lookAt(pcx, 0, pcz)
        projCam.updateProjectionMatrix()
        projCam.updateMatrixWorld()
        const prevRT = gl.getRenderTarget(), prevBg = scene.background, prevAuto = gl.shadowMap.autoUpdate, prevNeeds = gl.shadowMap.needsUpdate
        gl.getClearColor(s.clear)
        const prevAlpha = gl.getClearAlpha()
        scene.background = null
        gl.shadowMap.autoUpdate = false // this pass draws no lit material: don't redo the sun's shadow map for it
        gl.shadowMap.needsUpdate = false
        gl.setRenderTarget(projRT)
        gl.setClearColor(0x000000, 0)
        gl.clear()
        gl.render(scene, projCam)
        gl.setRenderTarget(prevRT)
        gl.setClearColor(s.clear, prevAlpha)
        gl.shadowMap.autoUpdate = prevAuto
        gl.shadowMap.needsUpdate = prevNeeds
        scene.background = prevBg
        roofProjection.uRoofProj.value = projRT.texture
        roofProjection.uRoofProjRect.value.set(pcx - side / 2, pcz - side / 2, pcx + side / 2, pcz + side / 2)
        roofProjection.uRoofProjOn.value = 1
      }
    }
  })

  return (
    <>
      <primitive object={built.mesh} />
      <primitive object={built.projMesh} />
    </>
  )
}
