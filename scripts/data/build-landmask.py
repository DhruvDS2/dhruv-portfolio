#!/usr/bin/env python3
"""
build-landmask.py: the 1.25 degree land grid for the About globe (@dhruv/globe).

Writes apps/web/public/data/landmask.json. Lane G owns this script and its output
(docs/CITY-BUILD.md section 3). Run it by hand; the output is committed and builds
never hit the network.

SOURCE (verified 2026-11-21, on install):
  PyPI package  global-land-mask 1.0.0 (MIT, Todd Karin, github.com/toddkarin/global-land-mask)
  Dependency    numpy (not declared by the package; install it yourself). Built with numpy 2.5.5
                on Python 3.14.7.
  Dataset       the package's bundled globe_combined_mask_compressed.npz: NOAA NGDC GLOBE
                1 km elevation, "invalid" cells = ocean. Arrays: mask (21600 x 43200, bool,
                True = ocean), lat (90 -> -89.99167, step -1/120 deg), lon (-180 -> 179.99167,
                step 1/120 deg). Lookup is nearest-neighbour; most lakes count as land.
  API used      global_land_mask.globe.is_land(lat, lon) on numpy arrays.

GRID (matches _globeSetup in docs/reference/canvas-designs/Metro3D.dc.html exactly):
  cell size     1.25 deg
  columns       288   (lon -180 -> +180)
  rows          109   (lat 78 N -> 58.25 S; the mock leaves out the high Arctic and Antarctica)
  cell centre   lat = 78 - (r + 0.5) * 1.25,  lon = -180 + (c + 0.5) * 1.25
  sampling      one is_land() lookup at each cell centre (no area fraction)
  encoding      each row is 72 hex digits, most significant bit first: cell c is
                bit (3 - c % 4) of digit c // 4. Same as the mock and the v0.2 landmask.ts.
  result        9,627 land cells. Bit-for-bit identical to the mock's 109 rows (checked below).

USAGE (from the repo root; the venv stays untracked):
  python3 -m venv .venv-landmask
  .venv-landmask/bin/pip install global-land-mask==1.0.0 numpy
  .venv-landmask/bin/python scripts/data/build-landmask.py

  --out PATH        output file (default apps/web/public/data/landmask.json)
  --mock PATH       the mock to compare against (default the Metro3D.dc.html path above);
                    the script exits non-zero if the grids differ. --mock '' skips the check.
"""

import argparse
import json
import re
import sys
from importlib.metadata import version
from pathlib import Path

import numpy as np
from global_land_mask import globe

PACKAGE = "global-land-mask"
PACKAGE_VERSION = "1.0.0"
CELL_DEG = 1.25
COLS = 288
ROWS = 109
LAT_TOP = 78.0
LON_LEFT = -180.0
FORMAT = "landmask-hex-v1"

ROOT = Path(__file__).resolve().parents[2]
DEFAULT_OUT = ROOT / "apps/web/public/data/landmask.json"
DEFAULT_MOCK = ROOT / "docs/reference/canvas-designs/Metro3D.dc.html"


def build_grid() -> np.ndarray:
    """Boolean (ROWS, COLS) grid, True = land at the cell centre."""
    lat = LAT_TOP - (np.arange(ROWS) + 0.5) * CELL_DEG
    lon = LON_LEFT + (np.arange(COLS) + 0.5) * CELL_DEG
    lon_grid, lat_grid = np.meshgrid(lon, lat)
    # is_land clamps its inputs in place, so pass copies.
    return np.asarray(globe.is_land(lat_grid.copy(), lon_grid.copy()), dtype=bool)


def encode_rows(grid: np.ndarray) -> list[str]:
    rows = []
    for r in range(grid.shape[0]):
        digits = []
        for c0 in range(0, grid.shape[1], 4):
            v = 0
            for k in range(4):
                if grid[r, c0 + k]:
                    v |= 1 << (3 - k)
            digits.append(format(v, "x"))
        rows.append("".join(digits))
    return rows


def decode_rows(rows: list[str], cols: int) -> np.ndarray:
    grid = np.zeros((len(rows), cols), dtype=bool)
    for r, row in enumerate(rows):
        for c in range(cols):
            grid[r, c] = (int(row[c >> 2], 16) >> (3 - (c & 3))) & 1
    return grid


def mock_rows(path: Path) -> list[str]:
    src = path.read_text(encoding="utf-8")
    m = re.search(r"_globeSetup\(\)\s*\{\s*var rows = \[(.*?)\];", src, re.S)
    if not m:
        raise SystemExit(f"[landmask] couldn't find the rows array in _globeSetup in {path}")
    return re.findall(r'"([0-9a-f]+)"', m.group(1))


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[1])
    ap.add_argument("--out", type=Path, default=DEFAULT_OUT)
    ap.add_argument("--mock", default=str(DEFAULT_MOCK))
    args = ap.parse_args()

    found = version(PACKAGE)
    if found != PACKAGE_VERSION:
        print(f"[landmask] expected {PACKAGE} {PACKAGE_VERSION}, found {found}. "
              "Re-verify the dataset, then update the header and PACKAGE_VERSION.", file=sys.stderr)
        return 1

    grid = build_grid()
    rows = encode_rows(grid)
    assert decode_rows(rows, COLS).tolist() == grid.tolist(), "hex round trip failed"
    land = int(grid.sum())

    if args.mock:
        ref = mock_rows(Path(args.mock))
        if len(ref) != ROWS or any(len(r) != COLS // 4 for r in ref):
            print(f"[landmask] mock grid is {len(ref)} rows, expected {ROWS} x {COLS // 4} hex", file=sys.stderr)
            return 1
        diff = int((decode_rows(ref, COLS) != grid).sum())
        if diff:
            print(f"[landmask] {diff} cells differ from the mock's grid", file=sys.stderr)
            return 1
        print(f"[landmask] matches the mock's grid bit for bit ({Path(args.mock).name})")

    out = {
        "format": FORMAT,
        "source": f"{PACKAGE} {PACKAGE_VERSION} (NOAA GLOBE 1 km land/sea mask), "
                  "globe.is_land at each cell centre; built by scripts/data/build-landmask.py",
        "cellDeg": CELL_DEG,
        "cols": COLS,
        "rows": ROWS,
        "latTop": LAT_TOP,
        "lonLeft": LON_LEFT,
        "landCells": land,
        "encoding": "rows[r] has cols/4 hex digits, most significant bit first: cell c is bit "
                    "(3 - c % 4) of digit c >> 2. Cell centre: lat = latTop - (r + 0.5) * cellDeg, "
                    "lon = lonLeft + (c + 0.5) * cellDeg.",
        "hex": rows,
    }
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(out, indent=2) + "\n", encoding="utf-8")
    print(f"[landmask] {land} land cells, {COLS} x {ROWS} at {CELL_DEG} deg -> "
          f"{args.out.relative_to(ROOT) if args.out.is_relative_to(ROOT) else args.out} "
          f"({args.out.stat().st_size} bytes)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
