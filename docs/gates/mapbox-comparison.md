# Mapbox GL JS v3 vs our r3f city: comparison spike (lane MB)

Nov 22, 2026 · branch `spike/mapbox` (from `next` @b5bee97) · **never merged** · time box 45 min (decision 54's exception).

**What was built:** `/dev/mapbox` (`apps/web/src/app/dev/mapbox/`). It uses mapbox-gl **3.35.2** with the Standard style, `lightPreset: "night"`, and POI and transit labels off. It recreates About → Experience: Times Sq-42 St → Wall St on the 2. The line is the real GTFS shape from `public/data/travel.json`, converted back to lon/lat with the inverse of `scripts/data/projection.mjs`. One gsap timeline drives it:
- **SEPARATE** (1.1 s): easeTo Times Sq, and the network fades in.
- **RIDE** (2.6 s): `map.flyTo` to Wall St. A `line` layer in #D82233 draws progressively (GeoJSON `setData` per frame), a white train dot moves along it, and T3's real `<RideHud>` is driven through `setRidePose`.
- **REJOIN** (1.4 s): easeTo a Wall St close-up.

Query params: `cam=track` follows the train with `jumpTo` instead of flyTo. `split=1` is the layer-split fake. `ride=0..1` and `view=overview|times|wall|side` give static frames.

**Ours** is Dhruv's running preview of `next` on :3200 (`next start`). That preview still has the earlier DESCEND → RIDE → DIVE → FOLD trip: descend 0–0.5 s, ride 0.5–2.25 s, dive to 3.2 s, fold to 4.49 s (`docs/screens/mb/ours-trip.json`). Decision 4's layer split isn't merged there yet, so the "ours" close-ups show the old ride camera.

Captures used GPU headless Chromium (ANGLE/Metal, Apple M2) at 1440×900, launched as in `scripts/shots.mjs`. Scripts: `scripts/spike/mb-capture.mjs` and `scripts/spike/mb-compose.mjs`.

## Side by side (ours left, Mapbox right)

| | |
|---|---|
| Overview at rest | ![](../screens/mb/sbs-overview.png) |
| Close-up, Times Sq (ours: ride start) | ![](../screens/mb/sbs-times.png) |
| Mid-trip (ride = 0.5) | ![](../screens/mb/sbs-mid.png) |
| Close-up, Wall St (ours: ride end) | ![](../screens/mb/sbs-wall.png) |
| Layer split: Standard 3D vs `split=1` side view | ![](../screens/mb/sbs-split-side.png) |
| Mid-trip: Standard vs `split=1` | ![](../screens/mb/sbs-split-mid.png) |

The raw 1440×900 frames are `docs/screens/mb/ours-*.png` and `mb-*.png`.

## Videos (MP4)

Recorded with Playwright `recordVideo` (webm) and converted to H.264 MP4 with the local `/opt/homebrew/bin/ffmpeg`. Playwright's screencast drops frames, so judge smoothness from the fps table, not from the videos.
- `docs/screens/mb/trip-ours.mp4`: home → Experience, including the dive and fold.
- `docs/screens/mb/trip-mb.mp4`: the Mapbox flyTo trip (Standard, night).
- `docs/screens/mb/trip-mb-split.mp4`: the same trip with `split=1` (the city lifts 40 m, then lowers).

## fps (rAF frame count, GPU headless Chromium, Apple M2)

There were two full runs. The run-2 numbers are in `docs/screens/mb/fps.json`. "Map renders" counts Mapbox `render` events. At rest, Mapbox renders nothing: it only redraws when something changes.

| | Run 1 | Run 2 |
|---|---|---|
| Ours, at rest (2 s) | 60.5 | 61.0 |
| Ours, trip descend+ride (0–2.25 s) | 59.3 (max gap 67 ms) | 47.5 (max gap 300 ms); 59.8 on a third load |
| Ours, trip dive+fold (2.25–4.49 s) | 59.4 | 58.1 |
| Mapbox Standard, at rest (2 s) | 60.5 (0 map renders) | 59.1 (0 map renders) |
| Mapbox Standard, trip cold (5.1 s) | **26.9** (max gap 883 ms) | **35.7** (max gap 700 ms) |
| Mapbox Standard, same trip again (tiles cached) | n/a | **44.1** (max gap 467 ms) |
| Mapbox `split=1` (Standard 3D off, own extrusions), trip cold | 56.5 (max gap 133 ms) | 58.7 |
| Mapbox `split=1`, same trip again | n/a | 59.1 |

Notes:
- The Mapbox page ran under `next dev`, while ours ran under `next start`. mapbox-gl ships its production bundle either way, so the map's own frame cost is comparable.
- Mapbox's cold stalls line up with tiles and Standard's 3D landmark models streaming in during the flyTo. That cost repeats for every new visitor.
- mapbox-gl's `dist/mapbox-gl.js` is 1.8 MB raw and about 518 KiB gzipped, before any tiles.

## Layer split: possible?

**Only as a fake, and the fake gives up what makes Standard look good.**
- Standard's buildings and landmarks belong to the imported basemap. Its config can switch them off (`show3dObjects: false`), but it can't move them: there's no lift or offset.
- What works: hide Standard's 3D, add our own `fill-extrusion` layer from `mapbox-streets-v8` `building`, and animate `fill-extrusion-base` and `-height` by +40 m from the timeline. The route `line` sits in the `middle` slot on the ground. This runs at about 59 fps (see the table).
- Why it falls short:
  1. The gap barely reads. Even at maxPitch 85 from the side (`sbs-split-side.png`), you see dark floating boxes over a lit street map, with no slab, no 1 px edges and no dark subway layer.
  2. The extrusions are flat-coloured. Standard's lit facades, landmark models and night window glow are lost.
  3. streets-v8 only has buildings from about z14, and they're sparse there, so the city vanishes in the zoomed-out middle of a flyTo (`trip-mb-split.mp4`).
- A three.js custom layer (`CustomLayerInterface`) could draw our own slabs and lift them. At that point we're rebuilding our city inside Mapbox's camera, and still paying for Mapbox.
- Spent about 8 minutes on this.

## Pros and cons

| | Ours (r3f) | Mapbox GL v3 Standard |
|---|---|---|
| Look | Our own groma language: grayscale blocks, MTA colours, labels as signage, and the full subway network as a layer. It reads stylised and graphic. | It looks like a real city at night: lit facades, landmark models (Empire State, Chrysler, Hudson Yards), streets and water, all for free. Close-ups at z16 beat ours today. Zoomed out (z12–14.6), the generic buildings are gone and it reads as a flat navigation map. |
| Our ability to restyle | Total: every shader, colour and edge is ours. That's how DESIGN.md's rules get enforced (colour only means something, no glow). | Limited to Standard's config (light preset, a few colour and visibility toggles) plus our own layers on top. Facade lighting, building colours, the label font and the map look stay Mapbox's. Labels and roads aren't grayscale, so RULES.md #3 can't be honoured without a custom style, and a custom style loses the Standard 3D. |
| Layer split (decision 4) | Native: two slabs in our scene. | Not possible with Standard's 3D. Only a weak fake with plain extrusions (above). |
| Perf | About 59–61 fps at rest and through the trip on most runs, with one 47.5 fps run (300 ms stall). No network after load: `city.bin` is committed. | 60 fps at rest, since nothing renders. Trip fps is 27–44 with Standard 3D (stalls of 0.5–0.9 s while tiles and models stream) and about 59 fps with the split fake. It needs the network on every visit, which breaks RULES.md #6's spirit for the hero. Adds about 518 KiB of gzipped JS. |
| Cost and attribution | No third-party terms or costs. | Use requires an active Mapbox account under the Mapbox TOS; the package license says it's licensed "for use only with the relevant Mapbox product(s) listed at www.mapbox.com/pricing" (`node_modules/mapbox-gl/LICENSE.txt`). The SDK "sends limited de-identified location and usage data" (same file), seen here as requests to `events.mapbox.com`. The attribution control renders "© Mapbox © OpenStreetMap Improve this map", plus the Mapbox logo. Pricing by map loads: **check** (it isn't stated in the package). |
| Plain HTML or no WebGL (RULES #4) | The same as today. | The same, since the HTML copy is independent. A token is needed client-side (a public token; URL restriction: check). |
| Work left | Decision 4's layer split (C4) and decisions 5 and 6's close-up quality (facade windows, street lights, fog, landmark crowns) are the gap to Mapbox's close-up look. That's planned work in our own pipeline. | Mapbox is ahead on close-up looks out of the box. To match our brief it would still need: the 6-station zones, signage and labels; the full subway network (Standard has no subway lines, so add GTFS lines ourselves); the dive and fold hand-off; a real layer split (custom three.js layer); grayscale restyling (not possible on Standard); offline and no-network rules (not possible); and the account, token and billing setup. |

## Verdict (spike)

- **Look:** Mapbox Standard night wins on close-ups (real lit buildings and landmarks). It loses at overview zoom, where generic 3D drops out, and it can't be pushed into our grayscale and MTA-colour language.
- **Layer split:** not achievable with Standard's 3D. A fill-extrusion fake works mechanically (about 59 fps), but it drops all of Standard's look, and the gap barely reads.
- **Effort:** staying on r3f means finishing C4 plus decisions 5 and 6 in code we control. Switching to Mapbox means rebuilding signage, network, dive and layer split on top of it, plus giving up the no-network, grayscale and no-account rules. My recommendation is to stay on r3f and use Mapbox's night close-ups as a reference for decisions 5 and 6.

## Hosts contacted (hostnames only, from the Playwright request log)

The log saw `localhost`, `api.mapbox.com` and `events.mapbox.com`. `events.mapbox.com` is mapbox-gl's telemetry, which is outside the exception (api.mapbox.com, *.tiles.mapbox.com). It was **reported, not worked around**. The smoke run also logged an empty hostname: a blob or data URL, not a network host. No `*.tiles.mapbox.com` host was seen; tiles came from api.mapbox.com.

The token was read only through `process.env.NEXT_PUBLIC_MAPBOX_TOKEN` in the page. It was never printed, logged or committed: the capture scripts record hostnames only and redact public-token strings from console output.
