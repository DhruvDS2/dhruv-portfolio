#!/usr/bin/env python3
"""
ortho_tiles.py: the raster half of scripts/data/ortho.mjs (lane R2, REALISM RUN). Run through ortho.mjs.

  python3 -I scripts/data/ortho_tiles.py tiles --zip <2018_Manhattan_Orthoimagery_jp2.zip> --out <public/ortho> --bounds <bounds.json>
  python3 -I scripts/data/ortho_tiles.py texture --src <in.jpg> --out <out.webp> --size 512

Needs Python 3 + numpy + Pillow with OpenJPEG (PIL.features.check("jpg_2000")); built with Python 3.14,
numpy 2.5.3, Pillow 12.3. No network: it reads the zip ortho.mjs downloaded (source + licence in its header).

INPUT (verified 2026-11-23 against the downloaded zip, 3,067,528,156 bytes, 1,738 members):
  307 JPEG 2000 tiles "NNNNNN.jp2", each 5000 x 5000 px, 4 bands (Pillow reads them as "RGBA": R, G, B
  and the colour-infrared band, which is NOT alpha and is dropped here), with a world file
  "NNNNNN.j2w" (0.5 ft pixels, no rotation; line 5/6 = the centre of the top-left pixel) and an
  .aux.xml whose SRS is NAD_1983_2011_StatePlane_New_York_Long_Isl_FIPS_3104_Ft_US: Lambert Conformal
  Conic, standard parallels 40.6666667 / 41.0333333, latitude of origin 40.1666667, central meridian
  -74, false easting 984250 US ft, false northing 0, GRS 1980 (EPSG:2263's parameters; the footprints
  5zhs-2jue are NAD83 lon/lat from the same State Plane source, so no datum shift is applied).
  Tiles are 2500 x 2500 ft; together x 952,500..1,010,000 ft, y 180,000..262,500 ft.

METHOD
  1. Decode each JP2 at 1/4 resolution (JPEG 2000 resolution level 2: 2 ft = 0.61 m pixels).
  2. Resample into ONE Web Mercator mosaic at z17 (the OSM/Google XYZ scheme, 256 px tiles; 0.905 m
     ground pixels at 40.75 N) covering whole z14 tiles around the scope + MARGIN_M: for every mosaic
     pixel, Mercator -> lon/lat -> State Plane (LCC forward, Snyder 1987 eq. 15-1..15-10) -> bilinear
     sample. The mosaic is a disk-backed numpy memmap (RGBA, alpha = has data).
  3. Feather the data edge (FEATHER_M) so the imagery fades into the scene's day ground fill.
  4. z16..z14 by 2x2 alpha-weighted averaging.
  5. Write {z}/{x}/{y}.webp: z17 only on tiles within Z17_PAD_M of the scope polygon (bounds.json clip),
     z16 within Z16_PAD_M, z15/z14 everywhere the imagery has data; tiles with no data are left out.
     Opaque tiles are lossy RGB webp; tiles that touch the data edge keep a lossless alpha channel.
  6. index.json: per zoom the tile range and a bitset of the tiles that exist (so the client never
     requests a missing tile), the attribution and the byte total.
"""
import argparse
import base64
import io
import json
import math
import os
import sys
import tempfile
import zipfile

import numpy as np
from PIL import Image, features

TILE = 256
Z_MAX = 17
Z_MIN = 14
MARGIN_M = 2600     # z14/z15 coverage around the scope bbox (the imagery ends sooner on most sides)
Z16_PAD_M = 900     # z16 tiles within this distance of the scope polygon
Z17_PAD_M = 160     # z17 tiles within this distance of the scope polygon (the piers, the river edge)
FEATHER_M = 220     # the data edge fades out over this distance
QUALITY = {17: 62, 16: 66, 15: 72, 14: 76}  # webp quality per zoom (coarser zooms are seen 1:1 at the overview)

# Scene projection (scripts/data/projection.mjs): x = (lon - LON0) cos(LAT0) K, z = -(lat - LAT0) K
LON0, LAT0, K = -73.9855, 40.758, 111320.0
COS0 = math.cos(math.radians(LAT0))

# NAD83 / New York Long Island (ftUS): the .aux.xml SRS above
US_FT = 1200.0 / 3937.0
A = 6378137.0
F = 1 / 298.257222101
E2 = 2 * F - F * F
E = math.sqrt(E2)
PHI1, PHI2, PHI0, LAM0 = map(math.radians, (40 + 40 / 60, 41 + 2 / 60, 40 + 10 / 60, -74.0))
FE = 984250.0 * US_FT  # metres


def _m(phi):
    return np.cos(phi) / np.sqrt(1 - E2 * np.sin(phi) ** 2)


def _t(phi):
    s = np.sin(phi)
    return np.tan(np.pi / 4 - phi / 2) / ((1 - E * s) / (1 + E * s)) ** (E / 2)


_M1, _M2 = _m(PHI1), _m(PHI2)
_T1, _T2, _T0 = _t(PHI1), _t(PHI2), _t(PHI0)
N = (math.log(_M1) - math.log(_M2)) / (math.log(_T1) - math.log(_T2))
FF = _M1 / (N * _T1 ** N)
RHO0 = A * FF * _T0 ** N


def lcc_forward(lon, lat):
    """lon/lat degrees (arrays) -> State Plane Long Island, US feet."""
    phi = np.radians(lat)
    rho = A * FF * _t(phi) ** N
    theta = N * (np.radians(lon) - LAM0)
    x = FE + rho * np.sin(theta)
    y = RHO0 - rho * np.cos(theta)
    return x / US_FT, y / US_FT


def merc_px(lon, lat, z):
    n = TILE * 2 ** z
    x = (lon + 180) / 360 * n
    r = np.radians(lat)
    y = (1 - np.log(np.tan(r) + 1 / np.cos(r)) / np.pi) / 2 * n
    return x, y


def merc_lonlat(px, py, z):
    n = TILE * 2 ** z
    lon = px / n * 360 - 180
    lat = np.degrees(np.arctan(np.sinh(np.pi * (1 - 2 * py / n))))
    return lon, lat


def scene_lonlat(x, zz):
    return x / (COS0 * K) + LON0, LAT0 - zz / K


def ground_m_per_px(z, lat=LAT0):
    return 2 * math.pi * 6378137 / (TILE * 2 ** z) * math.cos(math.radians(lat))


def point_seg_dist(px, pz, ring):
    """Distance (scene m) from points (arrays) to a closed ring, and inside flags."""
    best = np.full(px.shape, np.inf)
    inside = np.zeros(px.shape, bool)
    n = len(ring)
    for i in range(n):
        ax, az = ring[i]
        bx, bz = ring[(i + 1) % n]
        dx, dz = bx - ax, bz - az
        L = dx * dx + dz * dz or 1e-9
        t = np.clip(((px - ax) * dx + (pz - az) * dz) / L, 0, 1)
        d = np.hypot(px - (ax + t * dx), pz - (az + t * dz))
        np.minimum(best, d, out=best)
        cond = ((az > pz) != (bz > pz)) & (px < (bx - ax) * (pz - az) / (dz if dz != 0 else 1e-12) + ax)
        inside ^= cond
    return np.where(inside, 0.0, best)


def box_blur(a, r):
    """Separable box blur (float32 2-D), radius r pixels, edges clamped."""
    if r < 1:
        return a
    k = 2 * r + 1
    for axis in (0, 1):
        pad = [(0, 0), (0, 0)]
        pad[axis] = (r + 1, r)
        c = np.cumsum(np.pad(a, pad, mode="edge"), axis=axis, dtype=np.float64)
        if axis == 0:
            a = ((c[k:] - c[:-k]) / k).astype(np.float32)
        else:
            a = ((c[:, k:] - c[:, :-k]) / k).astype(np.float32)
    return a


def cmd_texture(args):
    im = Image.open(args.src).convert("RGB")
    im = im.resize((args.size, args.size), Image.LANCZOS)
    im.save(args.out, "WEBP", quality=82, method=6)


def cmd_tiles(args):
    if not features.check("jpg_2000"):
        sys.exit("Pillow has no JPEG 2000 support (OpenJPEG)")
    bounds = json.load(open(args.bounds))
    clip = bounds["clip"]
    bb = bounds["bbox"]

    # The mosaic: whole z14 tiles around the scope bbox + MARGIN_M.
    lon_w, lat_n = scene_lonlat(bb["minX"] - MARGIN_M, bb["minZ"] - MARGIN_M)
    lon_e, lat_s = scene_lonlat(bb["maxX"] + MARGIN_M, bb["maxZ"] + MARGIN_M)
    x0, y0 = merc_px(lon_w, lat_n, Z_MIN)
    x1, y1 = merc_px(lon_e, lat_s, Z_MIN)
    tx0, ty0 = int(x0 // TILE), int(y0 // TILE)
    tx1, ty1 = int(x1 // TILE), int(y1 // TILE)
    s = 2 ** (Z_MAX - Z_MIN)
    W, H = (tx1 - tx0 + 1) * TILE * s, (ty1 - ty0 + 1) * TILE * s
    ox, oy = tx0 * TILE * s, ty0 * TILE * s  # global z17 pixel of the mosaic's top-left corner
    print(f"  mosaic z{Z_MAX}: {W} x {H} px (z14 tiles x {tx0}..{tx1}, y {ty0}..{ty1}), {ground_m_per_px(Z_MAX):.3f} m/px")

    tmp = tempfile.mkdtemp(prefix="r2-ortho-")
    mosaic = np.lib.format.open_memmap(os.path.join(tmp, "mosaic.npy"), mode="w+", dtype=np.uint8, shape=(H, W, 4))

    z = zipfile.ZipFile(args.zip)
    names = sorted(n[:-4] for n in z.namelist() if n.endswith(".j2w"))
    # A 0.001 deg lon/lat grid in State Plane, to bound each JP2's Mercator box (the exact per-pixel
    # mapping below only needs the forward transform).
    glon, glat = np.meshgrid(np.linspace(-74.3, -73.6, 701), np.linspace(40.45, 41.0, 551))
    gx, gy = lcc_forward(glon, glat)
    for i, name in enumerate(names):
        wf = [float(v) for v in z.read(name + ".j2w").decode().split()]
        if wf[1] != 0 or wf[2] != 0:
            sys.exit(f"{name}.j2w is rotated")
        px_ft, cx0, cy0 = wf[0], wf[4], wf[5]  # pixel size, centre of the top-left pixel
        # The tile's corners in State Plane, then a lon/lat box -> its Mercator pixel box (with a margin).
        im = Image.open(io.BytesIO(z.read(name + ".jp2")))
        w0, h0 = im.size
        X0, Y1 = cx0 - px_ft / 2, cy0 + px_ft / 2
        X1, Y0 = X0 + w0 * px_ft, Y1 - h0 * px_ft
        sel = (gx >= X0 - 600) & (gx <= X1 + 600) & (gy >= Y0 - 600) & (gy <= Y1 + 600)
        if not sel.any():
            continue
        mx, my = merc_px(glon[sel], glat[sel], Z_MAX)
        bx0, bx1 = int(max(mx.min() - ox, 0)), int(min(mx.max() - ox + 1, W))
        by0, by1 = int(max(my.min() - oy, 0)), int(min(my.max() - oy + 1, H))
        if bx0 >= bx1 or by0 >= by1:
            continue
        # Decode at resolution level 2 (1/4 size, 2 ft pixels).
        im.reduce = 2
        src = np.asarray(im.convert("RGBA"))[:, :, :3].astype(np.float32)
        sh, sw = src.shape[:2]
        step = px_ft * w0 / sw
        gxs, gys = np.meshgrid(np.arange(bx0, bx1) + ox + 0.5, np.arange(by0, by1) + oy + 0.5)
        lon, lat = merc_lonlat(gxs, gys, Z_MAX)
        X, Y = lcc_forward(lon, lat)
        u = (X - X0) / step - 0.5
        v = (Y1 - Y) / step - 0.5
        ok = (u >= -0.5) & (u <= sw - 0.5) & (v >= -0.5) & (v <= sh - 0.5)
        if not ok.any():
            continue
        u = np.clip(u, 0, sw - 1.001)
        v = np.clip(v, 0, sh - 1.001)
        iu, iv = u.astype(np.int32), v.astype(np.int32)
        fu, fv = (u - iu)[..., None], (v - iv)[..., None]
        c = (src[iv, iu] * (1 - fu) * (1 - fv) + src[iv, iu + 1] * fu * (1 - fv)
             + src[iv + 1, iu] * (1 - fu) * fv + src[iv + 1, iu + 1] * fu * fv)
        block = mosaic[by0:by1, bx0:bx1]
        block[ok, :3] = np.clip(c[ok] + 0.5, 0, 255).astype(np.uint8)
        block[ok, 3] = 255
        if (i + 1) % 25 == 0 or i + 1 == len(names):
            print(f"    {i + 1}/{len(names)} tiles resampled")
    mosaic.flush()

    # Feather the data edge: alpha = smoothstep over FEATHER_M inside the covered area (strip-wise blur
    # on a 1/8-size coverage map, upsampled), so the imagery fades into the ground fill instead of a hard cut.
    q = 8
    cov = mosaic[::q, ::q, 3].astype(np.float32) / 255
    r = max(1, int(FEATHER_M / (ground_m_per_px(Z_MAX) * q) / 2))
    soft = box_blur(box_blur(cov, r), r)
    soft = np.clip((soft - 0.5) * 2, 0, 1)
    soft = soft * soft * (3 - 2 * soft)
    for yy in range(0, H, 2048):
        rows = mosaic[yy:yy + 2048]
        fy = (np.arange(yy, yy + rows.shape[0]) / q).clip(0, soft.shape[0] - 1)
        fx = (np.arange(W) / q).clip(0, soft.shape[1] - 1)
        a = soft[np.ix_(fy.astype(int), fx.astype(int))]
        rows[:, :, 3] = (rows[:, :, 3].astype(np.float32) * a + 0.5).astype(np.uint8)
    mosaic.flush()

    # Pyramid: level z (z17 = the mosaic) -> z-1 by alpha-weighted 2x2 means.
    levels = {Z_MAX: mosaic}
    for zz in range(Z_MAX - 1, Z_MIN - 1, -1):
        up = levels[zz + 1]
        h, w = up.shape[0] // 2, up.shape[1] // 2
        dn = np.lib.format.open_memmap(os.path.join(tmp, f"z{zz}.npy"), mode="w+", dtype=np.uint8, shape=(h, w, 4))
        for yy in range(0, h, 1024):
            blk = up[2 * yy:2 * (yy + 1024)].astype(np.float32)
            a = blk[:, :, 3:4]
            rgb = blk[:, :, :3] * a
            def pool(t):
                return t[0::2, 0::2] + t[1::2, 0::2] + t[0::2, 1::2] + t[1::2, 1::2]
            sa = pool(a)
            dn[yy:yy + blk.shape[0] // 2, :, :3] = np.clip(pool(rgb) / np.maximum(sa, 1e-3) + 0.5, 0, 255).astype(np.uint8)
            dn[yy:yy + blk.shape[0] // 2, :, 3] = np.clip(sa[..., 0] / 4 + 0.5, 0, 255).astype(np.uint8)
        dn.flush()
        levels[zz] = dn

    # Which tiles to write per zoom: distance from each tile's centre to the scope polygon.
    index = {"version": 1, "tileSize": TILE, "format": "webp", "scheme": "xyz",
             "attribution": "Orthoimagery © City of New York (OTI), 2018, CC BY 4.0",
             "licence": "CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/)",
             "source": "NYC Open Data hxws-3mbm, 2018 Orthoimagery Manhattan (6 in, flown 2018-04-14..05-02)",
             "zooms": {}, "count": 0, "bytes": 0}
    os.makedirs(args.out, exist_ok=True)
    for zz in range(Z_MIN, Z_MAX + 1):
        lv = levels[zz]
        f = 2 ** (zz - Z_MIN)
        gx0, gy0 = tx0 * f, ty0 * f
        cols, rows = lv.shape[1] // TILE, lv.shape[0] // TILE
        txs, tys = np.meshgrid(np.arange(cols) + gx0 + 0.5, np.arange(rows) + gy0 + 0.5)
        lon, lat = merc_lonlat(txs * TILE, tys * TILE, zz)
        sx = (lon - LON0) * COS0 * K
        sz = -(lat - LAT0) * K
        half = ground_m_per_px(zz) * TILE * math.sqrt(2) / 2
        dist = point_seg_dist(sx, sz, clip) - half
        pad = Z17_PAD_M if zz == 17 else Z16_PAD_M if zz == 16 else math.inf
        want = dist <= pad
        mask = np.zeros(rows * cols, bool)
        nbytes = 0
        for r_ in range(rows):
            for c_ in range(cols):
                if not want[r_, c_]:
                    continue
                t = lv[r_ * TILE:(r_ + 1) * TILE, c_ * TILE:(c_ + 1) * TILE]
                alpha = t[:, :, 3]
                if alpha.max() < 8:
                    continue
                d = os.path.join(args.out, str(zz), str(gx0 + c_))
                os.makedirs(d, exist_ok=True)
                p = os.path.join(d, f"{gy0 + r_}.webp")
                if alpha.min() >= 250:
                    Image.fromarray(np.ascontiguousarray(t[:, :, :3])).save(p, "WEBP", quality=QUALITY[zz], method=6)
                else:
                    Image.fromarray(np.ascontiguousarray(t)).save(p, "WEBP", quality=QUALITY[zz], method=6, alpha_quality=60)
                nbytes += os.path.getsize(p)
                mask[r_ * cols + c_] = True
        bits = np.packbits(mask.astype(np.uint8), bitorder="little")
        index["zooms"][str(zz)] = {"x0": int(gx0), "y0": int(gy0), "cols": int(cols), "rows": int(rows),
                                    "count": int(mask.sum()), "bytes": int(nbytes),
                                    "mask": base64.b64encode(bits.tobytes()).decode()}
        index["count"] += int(mask.sum())
        index["bytes"] += nbytes
        print(f"  z{zz}: {int(mask.sum())} tiles, {nbytes / 1e6:.2f} MB ({ground_m_per_px(zz):.2f} m/px)")
    with open(os.path.join(args.out, "index.json"), "w") as fh:
        json.dump(index, fh, separators=(",", ":"))
    for zz, lv in levels.items():
        del lv
    for fn in os.listdir(tmp):
        os.remove(os.path.join(tmp, fn))
    os.rmdir(tmp)


def main():
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    t = sub.add_parser("tiles")
    t.add_argument("--zip", required=True)
    t.add_argument("--out", required=True)
    t.add_argument("--bounds", required=True)
    x = sub.add_parser("texture")
    x.add_argument("--src", required=True)
    x.add_argument("--out", required=True)
    x.add_argument("--size", type=int, default=512)
    a = ap.parse_args()
    (cmd_tiles if a.cmd == "tiles" else cmd_texture)(a)


if __name__ == "__main__":
    main()
