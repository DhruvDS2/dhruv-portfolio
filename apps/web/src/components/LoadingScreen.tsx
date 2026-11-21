"use client"

import { useEffect, useRef, useState } from "react"

// ---------------------------------------------------------------------------
// 7-segment geometry — 60×106 viewBox, 8px thick segments with chamfer
// Segment order: a, b, c, d, e, f, g
// ---------------------------------------------------------------------------
const SEGMENT_PATHS: string[] = [
  // a — top bar
  "M10,2 L14,6 L46,6 L50,2 L46,-2 L14,-2 Z",
  // b — top-right
  "M52,4 L56,8 L56,46 L52,50 L48,46 L48,8 Z",
  // c — bottom-right
  "M52,54 L56,58 L56,96 L52,100 L48,96 L48,58 Z",
  // d — bottom bar
  "M10,102 L14,98 L46,98 L50,102 L46,106 L14,106 Z",
  // e — bottom-left
  "M4,54 L8,58 L8,96 L4,100 L0,96 L0,58 Z",
  // f — top-left
  "M4,4 L8,8 L8,46 L4,50 L0,46 L0,8 Z",
  // g — middle bar
  "M8,50 L12,46 L48,46 L52,50 L48,54 L12,54 Z",
]

// Which segments are lit for each digit (order: a b c d e f g)
const SEGMENTS: Record<string, boolean[]> = {
  //         a      b      c      d      e      f      g
  "0": [true,  true,  true,  true,  true,  true,  false],
  "1": [false, true,  true,  false, false, false, false],
  "2": [true,  true,  false, true,  true,  false, true ],
  "3": [true,  true,  true,  true,  false, false, true ],
  "4": [false, true,  true,  false, false, true,  true ],
  "5": [true,  false, true,  true,  false, true,  true ],
  "6": [true,  false, true,  true,  true,  true,  true ],
  "7": [true,  true,  true,  false, false, false, false],
  "8": [true,  true,  true,  true,  true,  true,  true ],
  "9": [true,  true,  true,  true,  false, true,  true ],
}

const COLOR_ACTIVE = "#EDEDED"
const COLOR_GHOST = "rgba(255,255,255,0.06)"

// ---------------------------------------------------------------------------
// Digit
// ---------------------------------------------------------------------------
function Digit({ char, size = 100 }: { char: string; size?: number }) {
  const scale = size / 100
  const active = SEGMENTS[char] ?? Array(7).fill(false)
  return (
    <svg
      width={60 * scale}
      height={106 * scale}
      viewBox="0 0 60 106"
      aria-hidden="true"
    >
      {SEGMENT_PATHS.map((path, i) => (
        <path
          key={i}
          d={path}
          fill={active[i] ? COLOR_ACTIVE : COLOR_GHOST}
        />
      ))}
    </svg>
  )
}

// ---------------------------------------------------------------------------
// SegmentedNumber — renders up to 3 digits + % label
// ---------------------------------------------------------------------------
function SegmentedNumber({ value, size = 100 }: { value: number; size?: number }) {
  const clamped = Math.min(100, Math.max(0, Math.round(value)))
  // Pad to 3 chars with leading spaces so digits stay right-aligned
  const str = String(clamped).padStart(3, " ")
  const gap = 8 * (size / 100)

  return (
    <div style={{ display: "flex", alignItems: "flex-end", gap }}>
      {str.split("").map((c, i) =>
        c === " " ? (
          <div key={i} style={{ width: 60 * (size / 100) }} />
        ) : (
          <Digit key={i} char={c} size={size} />
        )
      )}
      {/* percent label — rendered as text, vertically aligned to bottom */}
      <div
        style={{
          fontFamily: "var(--font-mono)",
          fontSize: size * 0.4,
          color: COLOR_ACTIVE,
          lineHeight: 1,
          paddingBottom: 10 * (size / 100),
        }}
      >
        %
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// LoadingScreen
// ---------------------------------------------------------------------------
export interface LoadingScreenProps {
  /** Current load progress, 0–100 */
  progress: number
  /** When false, overlay fades out */
  visible: boolean
}

export function LoadingScreen({ progress, visible }: LoadingScreenProps) {
  const [displayed, setDisplayed] = useState(0)
  const rafRef = useRef<number>(0)

  // Read reduced-motion preference once on mount (safe for SSR — defaults false)
  const prefersReducedMotion = useRef(false)
  useEffect(() => {
    prefersReducedMotion.current =
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
  }, [])

  // Animate displayed value toward progress via RAF
  useEffect(() => {
    if (prefersReducedMotion.current) {
      setDisplayed(progress)
      return
    }

    const target = progress

    const tick = () => {
      setDisplayed(prev => {
        if (Math.abs(prev - target) < 0.5) return target
        return prev + (target - prev) * 0.08
      })
      rafRef.current = requestAnimationFrame(tick)
    }

    rafRef.current = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(rafRef.current)
    }
  }, [progress])

  return (
    <div
      role="status"
      aria-label={`Loading ${Math.round(progress)}%`}
      aria-live="polite"
      style={{
        position: "fixed",
        inset: 0,
        background: "#050607",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: 24,
        zIndex: 100,
        opacity: visible ? 1 : 0,
        transition: prefersReducedMotion.current ? "none" : "opacity 0.6s ease",
        pointerEvents: visible ? "auto" : "none",
      }}
    >
      <SegmentedNumber value={displayed} size={120} />
      <p
        style={{
          fontFamily: "var(--font-mono)",
          fontSize: 11,
          color: "#7C828C",
          letterSpacing: "0.1em",
          margin: 0,
          textTransform: "uppercase",
        }}
      >
        LOADING · NYC
      </p>
    </div>
  )
}
