"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ScriptHeading, Polaroid, Reveal, useTheme } from "@dhruv/ui";
import { places, visited, nextDestination } from "@/content/site";
import { LAND_W, LAND_H, isLand, project } from "@/content/landmask";
import { hasCoords, milesBetween } from "@/lib/geo";
import { Guestbook, type GuestPin } from "./Guestbook";

type Pin =
  | { kind: "lived"; id: string; label: string; lat: number; lon: number; years: string; blurb: string; food?: string; spot?: string; photo?: string }
  | { kind: "visited"; id: string; label: string; lat: number; lon: number; years?: string; blurb?: string; food?: string; photo?: string }
  | { kind: "next"; id: string; label: string; lat: number; lon: number; blurb?: string }
  | { kind: "guest"; id: string; label: string; lat: number; lon: number; blurb: string };

function hashCell(x: number, y: number) {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function WorldMap() {
  const [theme] = useTheme();
  const night = theme === "dark";
  const canvas = useRef<HTMLCanvasElement>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [guests, setGuests] = useState<GuestPin[]>([]);

  const lived = useMemo(() => places.filter(hasCoords), []);
  const pins: Pin[] = useMemo(() => [
    ...lived.map((p) => ({ kind: "lived" as const, id: p.slug, label: p.city, lat: p.lat, lon: p.lon, years: p.years, blurb: p.blurb, food: p.food, spot: p.spot, photo: p.photo })),
    ...visited.filter(hasCoords).map((v, i) => ({ kind: "visited" as const, id: `v${i}`, label: v.city, lat: v.lat, lon: v.lon, years: v.year, blurb: v.note, food: v.food, photo: v.photo })),
    ...(hasCoords(nextDestination) ? [{ kind: "next" as const, id: "next", label: nextDestination.city, lat: nextDestination.lat, lon: nextDestination.lon, blurb: nextDestination.note }] : []),
    ...guests.map((g, i) => ({ kind: "guest" as const, id: `g${i}`, label: g.name, lat: g.lat, lon: g.lon, blurb: `${g.city}: “${g.note}”` })),
  ], [lived, guests]);

  const stats = useMemo(() => {
    let miles = 0;
    for (let i = 1; i < lived.length; i++) miles += milesBetween(lived[i - 1], lived[i]);
    const countries = new Set(["USA", ...visited.map((v) => v.country).filter((c) => !c.startsWith("["))]);
    return {
      lived: places.filter((p) => !p.city.startsWith("[")).length,
      visited: visited.filter((v) => !v.city.startsWith("[")).length,
      countries: countries.size,
      miles: Math.round(miles).toLocaleString("en-US"),
    };
  }, [lived]);

  useEffect(() => {
    const cv = canvas.current;
    if (!cv) return;
    const draw = () => {
      const w = cv.clientWidth, h = cv.clientHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
      const ctx = cv.getContext("2d")!;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      const cw = w / LAND_W, ch = h / LAND_H, s = Math.max(1.5, Math.min(cw, ch) * 0.62);
      for (let y = 0; y < LAND_H; y++) for (let x = 0; x < LAND_W; x++) {
        if (!isLand(x, y)) continue;
        const cx = x * cw + (cw - s) / 2, cy = y * ch + (ch - s) / 2;
        if (night) {
          const lit = hashCell(x, y) > 0.94;
          ctx.fillStyle = lit ? "rgba(240,205,140,0.85)" : "rgba(120,150,190,0.22)";
        } else ctx.fillStyle = "rgba(26,25,23,0.28)";
        ctx.fillRect(cx, cy, s, s);
      }
      ctx.strokeStyle = night ? "rgba(255,214,140,0.9)" : "rgba(26,25,23,0.85)";
      ctx.lineWidth = 2; ctx.setLineDash([6, 6]);
      for (let i = 1; i < lived.length; i++) {
        const a = project(lived[i - 1].lat, lived[i - 1].lon), b = project(lived[i].lat, lived[i].lon);
        const ax = a.x * w, ay = a.y * h, bx = b.x * w, by = b.y * h;
        const lift = Math.max(24, Math.hypot(bx - ax, by - ay) * 0.35);
        ctx.beginPath(); ctx.moveTo(ax, ay);
        ctx.quadraticCurveTo((ax + bx) / 2, (ay + by) / 2 - lift, bx, by); ctx.stroke();
      }
      ctx.setLineDash([]);
    };
    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(cv);
    return () => ro.disconnect();
  }, [night, lived]);

  const active = pins.find((p) => p.id === open);

  return (
    <section id="map" className="mx-auto max-w-[1240px] scroll-mt-24 px-6 pb-28 pt-20">
      <Reveal><ScriptHeading lead="everywhere I've" mark="been." color="blue" /></Reveal>

      <dl className="mt-10 grid grid-cols-2 gap-px overflow-hidden rounded-lg border sm:grid-cols-4" style={{ background: "var(--line)", borderColor: "var(--line)" }}>
        {[["cities lived", stats.lived], ["cities visited", stats.visited], ["countries", stats.countries], ["miles moved", stats.miles]].map(([k, v]) => (
          <div key={k} className="flex flex-col gap-1 px-5 py-4" style={{ background: "var(--paper-raised)" }}>
            <dt className="ds-label">{k}</dt>
            <dd className="m-0 text-3xl font-extrabold">{v}</dd>
          </div>
        ))}
      </dl>

      <div className="relative mt-6 w-full overflow-hidden rounded-xl border" style={{ aspectRatio: `${LAND_W} / ${LAND_H}`, borderColor: "var(--line)", background: night ? "#070b14" : "var(--paper-raised)", transition: "background .8s" }}>
        <canvas ref={canvas} aria-hidden="true" className="absolute inset-0 h-full w-full" />
        {pins.map((p) => {
          const { x, y } = project(p.lat, p.lon);
          const style = p.kind === "lived" ? "h-4 w-4 border-2" : p.kind === "visited" ? "h-3.5 w-3.5 border-2 bg-transparent" : p.kind === "next" ? "h-4 w-4 border-2 animate-pulse" : "h-2.5 w-2.5 border";
          const color = p.kind === "next" ? "#C2541B" : p.kind === "guest" ? "#1F4FA3" : "var(--ink)";
          return (
            <button key={p.id} type="button" onClick={() => setOpen(open === p.id ? null : p.id)}
              aria-label={`${p.label}${p.kind === "lived" ? " (lived)" : p.kind === "next" ? " (next)" : p.kind === "guest" ? " (guestbook)" : " (visited)"}`}
              className={`absolute -translate-x-1/2 -translate-y-1/2 cursor-pointer rounded-none p-0 ${style}`}
              style={{ left: `${x * 100}%`, top: `${y * 100}%`, borderColor: color, background: p.kind === "lived" ? color : p.kind === "next" ? "transparent" : undefined, minWidth: 0 }}>
              <span className="absolute left-1/2 top-1/2 block h-11 w-11 -translate-x-1/2 -translate-y-1/2" />
            </button>
          );
        })}
        {active && (() => {
          const { x, y } = project(active.lat, active.lon);
          const left = x > 0.6;
          return (
            <div role="dialog" aria-label={active.label}
              className="absolute z-10 w-[260px]"
              style={{ left: left ? undefined : `calc(${x * 100}% + 18px)`, right: left ? `calc(${(1 - x) * 100}% + 18px)` : undefined, top: `clamp(8px, calc(${y * 100}% - 140px), calc(100% - 330px))` }}>
              <div className="ds-card p-3 shadow-xl" style={{ background: "#fff", color: "#1a1917" }}>
                <div className="flex justify-center"><Polaroid src={"photo" in active ? active.photo : undefined} alt={active.label} tilt={-2} width={200} height={130} caption={"years" in active ? active.years : undefined} /></div>
                <p className="m-0 mt-3 text-[26px] italic" style={{ fontFamily: "var(--font-serif)" }}>{active.label}</p>
                {active.blurb && <p className="m-0 mt-1 text-sm">{active.blurb}</p>}
                {"food" in active && active.food && <p className="m-0 mt-2 text-xs" style={{ fontFamily: "var(--font-mono)" }}>ATE: {active.food}</p>}
                {"spot" in active && active.spot && <p className="m-0 mt-1 text-xs" style={{ fontFamily: "var(--font-mono)" }}>SPOT: {active.spot}</p>}
                <button type="button" onClick={() => setOpen(null)} className="mt-2 cursor-pointer border-0 bg-transparent p-1 text-xs underline">close</button>
              </div>
            </div>
          );
        })()}
      </div>

      <ul className="mt-4 flex list-none flex-wrap gap-5 p-0 text-xs" style={{ fontFamily: "var(--font-mono)", color: "var(--ink-2)" }}>
        <li className="flex items-center gap-2"><span className="inline-block h-3 w-3" style={{ background: "var(--ink)" }} />lived</li>
        <li className="flex items-center gap-2"><span className="inline-block h-3 w-3 border-2" style={{ borderColor: "var(--ink)" }} />visited</li>
        <li className="flex items-center gap-2"><span className="inline-block h-3 w-3 border-2" style={{ borderColor: "#C2541B" }} />next: {nextDestination.city}</li>
        <li className="flex items-center gap-2"><span className="inline-block h-2.5 w-2.5 border" style={{ borderColor: "#1F4FA3" }} />guestbook</li>
      </ul>

      <Guestbook onPins={setGuests} />
    </section>
  );
}
