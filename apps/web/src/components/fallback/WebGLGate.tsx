"use client"
import { Component, useSyncExternalStore, type ReactNode } from "react"
import { WEBGL_ATTR } from "./detect"

// Wraps <CityStage> in the root layout (lane FB). Renders no DOM of its own.
//   - <html data-webgl="off"> (set by the inline probe in <head>): the map is unmounted, so no
//     WebGL context is ever requested and the scene's data files are never fetched. The first
//     (hydration) render matches the server HTML; the map unmounts right after it.
//   - The renderer fails anyway (a context the probe got but three.js didn't, a lost GPU):
//     the boundary swallows the map, flips the attribute, and <PosterFallback> takes its place.
//     Without it, r3f rethrows "Error creating WebGL context" up to the root and the whole page
//     goes down with it.

const html = () => document.documentElement
const isOff = () => html().getAttribute(WEBGL_ATTR) === "off"
const serverSnapshot = () => false

function subscribe(onChange: () => void) {
  const mo = new MutationObserver(onChange)
  mo.observe(html(), { attributes: true, attributeFilter: [WEBGL_ATTR] })
  return () => mo.disconnect()
}

class MapBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  componentDidCatch() {
    html().setAttribute(WEBGL_ATTR, "off")
  }
  render() {
    return this.state.failed ? null : this.props.children
  }
}

export function WebGLGate({ children }: { children: ReactNode }) {
  const off = useSyncExternalStore(subscribe, isOff, serverSnapshot)
  return off ? null : <MapBoundary>{children}</MapBoundary>
}
