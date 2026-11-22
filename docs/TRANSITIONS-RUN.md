# TRANSITIONS-RUN.md: station dive + phone (sections A and B)

Saved verbatim from Dhruv's prompt on Nov 21, 2026. Runs under the GO WIDE rules: gates write to `docs/gates/`, merges go to `next`, never `master` until Dhruv approves. Phase −1 reconcile before every lane; skip anything already DONE. "main" in Dhruv's prompts means `master`.

════════ A. STATION DIVE TRANSITION ════════
Replaces any doors or page reveal. The ride (descend → ride → ascend) is unchanged.
References (use the details MCP, then save them to a "Station dive" collection; measure their timing and easing into docs/TRANSITIONS.md; copy the pacing, not the visuals):
- Tomoya Okada contextual transition (main reference): details.so/inspo/tomoyaokada-69mk94
- ONTO: details.so/inspo/studio-onto-swzj3c
- Jam Area: details.so/inspo/jamarea-grtlz5
- Exo Ape: details.so/inspo/exoape-e8b45f
- Cyd Stumpel: details.so/inspo/cydstumpel-xmhexv

FLOW (identical from a nav button, a zone click, a project station or a link):
1. The ride arrives at the station.
2. DIVE, 0.95s, ease [.76,0,.24,1]:
   - the camera dollies about 3× into the station, pitch easing toward −60°
   - the page layer's clip-path grows from the zone's label slab (screen rect via Vector3.project) to full viewport, rounding 4px → 0
   - the label text scales up to a big centered section name; tint goes from teal 95% to 25%
3. FOLD, 0.8s, same easing:
   - the layer collapses upward into a 38vh header band, a transparent window onto the live canvas with the station centered in it
   - below the band: a solid panel with a 3px white top rule, the station sign, then the content
   - rows stagger in 70ms apart, translateY 14px → 0, ease [.22,1,.36,1]
   - the URL updates when FOLD starts; focus moves to the h1 when it ends
4. BACK = the exact reverse: unfold 0.65s, then undive 0.85s back to the map with "You are here".
5. Page → page: unfold → ride → dive → fold.
6. Deep link: render the end state, no animation.
7. Reduced motion: 200ms crossfade.

ONE TIMELINE: GSAP (or motion.dev) drives both the r3f camera (ref + invalidate) and the DOM, so they never drift apart. Animate only transform, clip-path and opacity. The band height uses scaleY on a wrapper with counter-scaled content.
PERF: while a page is open, the canvas renders only the band region (scissor) at a 30fps cap, and pauses entirely when the band is off-screen.

CONTRACTS (orchestrator, then freeze):
- TransitionPhase = "ride" | "dive" | "fold" | "unfold" | "undive"
- TRANSITION constants: dive 0.95, fold 0.8, unfold 0.65, undive 0.85, bandVh 38 (30 under 768px), diveZoom 3, divePitch −60, easeInOut [.76,0,.24,1], easeOut [.22,1,.36,1], stagger 0.07
- CityApi: getLabelRect(id), frameBand(id, rect), setRenderRegion(rect | null)

LANES:
- S1 camera (packages/city/src/travel/dive.ts): dive/undive tweens, frameBand, setRenderRegion. Starts after the ride lanes merge into `next`.
- S2 page layer (packages/ui/src/transition/*): StationLayer with the clip growth, fold/unfold and stagger; exports a timeline builder. Start now against a stub camera.
- S3 page shell (apps/web/src/app/(sections)/layout.tsx + the station sign): band window, panel, sign, h1 focus, server-rendered. Start now.
- S4 orchestration (apps/web/src/lib/travel.ts): travelTo(route), one master timeline; an interrupt jumps to the end of the current phase, then retargets; browser back runs unfold → undive. Starts after the ride lanes merge.

════════ B. LANE S5: PHONE (under 768px, start now) ════════
- Portrait framing of Manhattan. Tap replaces hover.
- A bottom sheet of station chips (line bullet + name) replaces the top nav.
- Ride is 30% shorter; the HUD becomes a single "Next stop" strip above the sheet.
- The dive grows from the tapped station (a 20px rounded rect). Band is 30vh.
- Back: swipe down on the band, a "Back to map" pill, or the system back gesture.
- Gestures: one-finger pan, pinch, double-tap zoom. Never hijack scroll on content pages.
- DPR capped at 2, window lights halved, above 45fps at 390×844.
- Playwright strips at 390×844 and 430×932: tap → page → swipe back.

---

## Orchestrator notes (Nov 21, 2026; details in docs/gates/decisions.md)
- **Contracts frozen** in `packages/city/src/constants.ts` (`TRANSITION`) and `types.ts` (`TransitionPhase`, `ScreenRect`, `CityApi.getLabelRect / frameBand / setRenderRegion`).
- **"Ride lanes" don't exist yet.** There is no descend → ride → ascend implementation in the repo, so S1 and S4 are BLOCKED until a ride exists in `next`. S2, S3 and S5 build against stubs (stub camera, stub ride: an instant cut).
- **Collections not supported.** The details MCP has no "save to collection" tool; S2 records the five references in docs/INSPIRATION.md and docs/TRANSITIONS.md instead.
