"use client";

import { useEffect, useRef, type CSSProperties, type MutableRefObject, type MouseEvent as ReactMouseEvent } from "react";
import { SkylineEngine } from "./engine";
import { nycPreset, type NycOptions } from "./presets";

export interface SkylineProps extends Partial<NycOptions> {
  className?: string;
  style?: CSSProperties;
  /** Accessible description. The canvas is decorative by default. */
  label?: string;
  /** Called with the landmark name when a visitor clicks one (currently "esb"). */
  onLandmarkClick?: (name: string) => void;
  /** Receives the engine so callers can trigger effects (e.g. flyPlane). */
  engineRef?: MutableRefObject<SkylineEngine | null>;
}

/**
 * <Skyline night={isDark} /> — fills its parent (position the parent).
 * Props are read every frame, so toggling `night` crossfades smoothly.
 */
export function Skyline({ className, style, label, onLandmarkClick, engineRef, ...opts }: SkylineProps) {
  const engine = useRef<SkylineEngine | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const optsRef = useRef(opts);
  optsRef.current = opts;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const e = new SkylineEngine(canvas, () => nycPreset(optsRef.current));
    engine.current = e;
    if (engineRef) engineRef.current = e;
    e.start();
    return () => { e.stop(); engine.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onClick = onLandmarkClick
    ? (ev: ReactMouseEvent<HTMLCanvasElement>) => {
        const r = ev.currentTarget.getBoundingClientRect();
        const hit = engine.current?.hitTest(ev.clientX - r.left, ev.clientY - r.top);
        if (hit) onLandmarkClick(hit);
      }
    : undefined;

  return (
    <canvas
      ref={canvasRef}
      className={className}
      style={{ position: "absolute", inset: 0, width: "100%", height: "100%", display: "block", ...style }}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      onClick={onClick}
    />
  );
}
