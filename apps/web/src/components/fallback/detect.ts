// No-WebGL detection (RULES 11, lane FB). Inlined in <head> by the root layout, so it runs
// before the body is parsed: no flash, and nothing on the client waits for it.
//
// The scene needs WebGL 2 (three r163+ dropped WebGL 1), so that is what is probed. A probe
// that fails (no API, context blocked by the browser or by --disable-webgl / --disable-3d-apis,
// or it throws) sets <html data-webgl="off">. Nothing else reads the GPU here; the probe
// context is released at once (WEBGL_lose_context) so it never counts against the page's
// context limit.
//
// The attribute is the whole contract:
//   - <WebGLGate> (around <CityStage> in the layout) unmounts the map when it is "off", and
//     sets it itself if the renderer still fails (its error boundary).
//   - <PosterFallback> is display:none and has no background image unless it is "off", so the
//     poster never downloads when WebGL works.
export const WEBGL_ATTR = "data-webgl"

export const WEBGL_DETECT_SCRIPT = `(function(){try{var g=document.createElement("canvas").getContext("webgl2");if(g){var x=g.getExtension("WEBGL_lose_context");if(x)x.loseContext();return}}catch(e){}document.documentElement.setAttribute("${WEBGL_ATTR}","off")})()`
