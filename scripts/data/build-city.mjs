#!/usr/bin/env node
/**
 * build-city.mjs — Manhattan only (M0)
 * Input:  data-raw/buildings.geojson (pre-filtered to Manhattan by fetch.mjs)
 * Output: apps/web/public/data/city.bin
 * Dataset: NYC Open Data Building Footprints ID: 5zhs-2jue (Socrata)
 *   Height field: height_roof (feet above ground)
 *   Borough pre-filtered via base_bbl like '1%' in fetch.mjs — no BoroCode field present
 * M0: uses bounding-box extrusion. Full polygon footprints come in M1.
 */
import { readFile, writeFile, mkdir } from "fs/promises"
import path from "path"
const ROOT = new URL("../../", import.meta.url).pathname
const LON0 = -73.9855, LAT0 = 40.758, K = 111320, HEIGHT_SCALE = 0.5
const cosLat = Math.cos(LAT0 * Math.PI / 180)
function project([lon, lat]) { return [(lon-LON0)*cosLat*K, (lat-LAT0)*K] }
const BINS = [{min:3,max:10},{min:10,max:30},{min:30,max:100},{min:100,max:9999}]
function getBin(h) { return BINS.findIndex(b => h >= b.min && h < b.max) }
const raw = JSON.parse(await readFile(path.join(ROOT,"data-raw/buildings.geojson"),"utf8"))
const positions=[],delays=[],binIdx=[],indices=[]
let vCount=0, maxDist=0
// Two passes: first pass to get maxDist
const buildings=[]
for (const f of raw.features) {
  const p = f.properties
  // Data is pre-filtered to Manhattan by fetch.mjs; no BoroCode field in Socrata export
  const hFt = parseFloat(p.height_roof ?? p.HEIGHTROOF ?? p.heightroof ?? "0")
  const hM = hFt * 0.3048
  const bin = getBin(hM)
  if (bin < 0) continue
  const coords = f.geometry.type==="Polygon" ? f.geometry.coordinates[0]
    : f.geometry.coordinates[0][0]
  const pts = coords.map(project)
  let cx=0,cy=0; for(const[x,y] of pts){cx+=x;cy+=y} cx/=pts.length;cy/=pts.length
  const d=Math.hypot(cx,cy); if(d>maxDist) maxDist=d
  let minX=Infinity,maxX=-Infinity,minY=Infinity,maxY=-Infinity
  for(const[x,y] of pts){if(x<minX)minX=x;if(x>maxX)maxX=x;if(y<minY)minY=y;if(y>maxY)maxY=y}
  buildings.push({minX,maxX,minY,maxY,h:hM*HEIGHT_SCALE,hM,bin,cx,cy})
}
for(const b of buildings){
  const delay=Math.hypot(b.cx,b.cy)/maxDist
  const {minX,maxX,minY,maxY,h,bin}=b
  // 8 vertices of a box: bottom 4 (y=0) + top 4 (y=h)
  const base=vCount
  const verts=[[minX,0,minY],[maxX,0,minY],[maxX,0,maxY],[minX,0,maxY],
               [minX,h, minY],[maxX,h, minY],[maxX,h, maxY],[minX,h, maxY]]
  for(const[x,y,z] of verts){positions.push(x,y,z);delays.push(delay);binIdx.push(bin)}
  vCount+=8
  // Top face
  indices.push(base+4,base+5,base+6, base+4,base+6,base+7)
  // 4 sides
  indices.push(base+0,base+1,base+5, base+0,base+5,base+4)
  indices.push(base+1,base+2,base+6, base+1,base+6,base+5)
  indices.push(base+2,base+3,base+7, base+2,base+7,base+6)
  indices.push(base+3,base+0,base+4, base+3,base+4,base+7)
}
// Write binary
const binPad = (vCount%4===0)?0:(4-vCount%4)
const totalBytes = 16 + BINS.length*8 + vCount*12 + vCount*4 + vCount + binPad + indices.length*4
const buf=Buffer.allocUnsafe(totalBytes)
let off=0
buf.write("CTY1",off); off+=4
buf.writeUInt32LE(vCount,off); off+=4
buf.writeUInt32LE(indices.length,off); off+=4
buf.writeUInt8(BINS.length,off); off+=1
buf.writeUInt8(0,off);buf.writeUInt8(0,off+1);buf.writeUInt8(0,off+2);off+=3
for(const b of BINS){buf.writeFloatLE(b.min,off);off+=4;buf.writeFloatLE(b.max,off);off+=4}
for(const v of positions){buf.writeFloatLE(v,off);off+=4}
for(const d of delays){buf.writeFloatLE(d,off);off+=4}
for(const b of binIdx){buf.writeUInt8(b,off);off+=1}
off+=binPad
for(const i of indices){buf.writeUInt32LE(i,off);off+=4}
const outDir=path.join(ROOT,"apps/web/public/data")
await mkdir(outDir,{recursive:true})
await writeFile(path.join(outDir,"city.bin"),buf)
console.log(`city.bin: ${buildings.length} buildings, ${vCount} vertices, ${(buf.length/1e6).toFixed(2)} MB`)
