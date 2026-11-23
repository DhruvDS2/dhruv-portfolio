"use client"

import { useEffect, useRef } from "react"

/**
 * Muted, looping project demo (PAGES-RUN §C). Plays only while on screen and only when the
 * visitor allows motion; under prefers-reduced-motion it stays paused with native controls
 * (RULES 16). No autoplay attribute, so nothing moves before this island decides. The server
 * HTML carries native controls, so with no JS the demo can still be played by hand; the island
 * drops them once it takes over (unless motion is reduced).
 */
export function DemoVideo({ src, label }: { src: string; label: string }) {
  const ref = useRef<HTMLVideoElement>(null)

  useEffect(() => {
    const video = ref.current
    if (!video) return
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)")
    video.controls = reduce.matches
    const io = new IntersectionObserver(([entry]) => {
      if (entry?.isIntersecting && !reduce.matches) video.play().catch(() => { /* blocked: stay on the poster frame */ })
      else video.pause()
    }, { threshold: 0.25 })
    io.observe(video)
    return () => io.disconnect()
  }, [])

  return (
    <video
      ref={ref}
      src={src}
      aria-label={label}
      controls
      muted
      loop
      playsInline
      preload="metadata"
      className="h-full w-full object-cover"
    />
  )
}
