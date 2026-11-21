# 0004: Three.js for a layered 3D NYC, with the boroughs as navigation

**Status:** accepted, 2026-11-20. Supersedes 0002 for the hero.

**Context.** Between Nov 17 and Nov 20 we explored about 12 directions, including a pixel skyline, a Vignelli line map, a flat 3D-tilt subway map, an airport theme and a journal. Dhruv picked:
- an isometric look with see-through layers, modeled on his groma.md architecture view (`docs/reference/groma-reference.png`)
- applied to NYC: the subway on the underground layer, buildings rising at street level
- the boroughs as the site's five sections
- a 3D globe in About

**Options considered.**
- (a) Keep the 2D canvas and fake the 3D, as the mocks do.
- (b) Use Mapbox or deck.gl with fill-extrusion layers.
- (c) Use Three.js through react-three-fiber, with our own preprocessed data.

**Decision: (c).**
- (a) can't reach this look with real footprints. It also breaks down up close, and fly-to needs real depth.
- (b) brings a basemap look, API keys, usage pricing and a large bundle we'd fight to restyle into the groma look.
- (c) gives full control of the style (thin lines, flat colors, layers), no API keys and no per-view cost. Preprocessed data keeps it fast.

**Consequences.**
- We own a data pipeline (`scripts/data/*`) and a performance budget (ARCHITECTURE §3).
- We need a no-WebGL fallback (a poster image) and an HTML version of every section.
- `@dhruv/skyline` is retired once the city ships.
