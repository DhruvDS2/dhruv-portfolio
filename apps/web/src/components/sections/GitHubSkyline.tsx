"use client";

import { useEffect, useRef, useState } from "react";
import { ScriptHeading, Reveal, useTheme } from "@dhruv/ui";
import data from "@/content/generated/github.json";

interface Week { start: string; total: number }

export function GitHubSkyline() {
  const [theme] = useTheme();
  const night = theme === "dark";
  const canvas = useRef<HTMLCanvasElement>(null);
  const [hover, setHover] = useState<{ x: number; week: Week } | null>(null);
  const weeks = data.weeks as Week[];

  useEffect(() => {
    const cv = canvas.current;
    if (!cv || !weeks.length) return;
    const draw = () => {
      const w = cv.clientWidth, h = cv.clientHeight, dpr = Math.min(window.devicePixelRatio || 1, 2);
      cv.width = w * dpr; cv.height = h * dpr;
      const ctx = cv.getContext("2d")!;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      const max = Math.max(1, ...weeks.map((x) => x.total));
      const bw = w / weeks.length, cell = Math.max(2, Math.floor(bw / 3));
      weeks.forEach((wk, i) => {
        const bh = Math.max(cell, Math.round(((wk.total / max) * (h - 24)) / cell) * cell);
        const x = Math.floor(i * bw) + 1, bwPx = Math.max(cell * 2, Math.floor(bw) - 2), y = h - bh;
        ctx.fillStyle = night ? "#16233a" : "#8e9cad";
        ctx.fillRect(x, y, bwPx, bh);
        for (let yy = y + cell; yy < h - cell; yy += cell * 2) for (let xx = x + cell / 2; xx < x + bwPx - cell; xx += cell * 2) {
          const lit = ((i * 31 + yy * 7 + xx) % 11) < Math.min(10, wk.total);
          if (lit) { ctx.fillStyle = night ? "rgba(240,205,140,0.9)" : "rgba(255,255,255,0.35)"; ctx.fillRect(xx, yy, cell, cell); }
        }
      });
    };
    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(cv);
    return () => ro.disconnect();
  }, [weeks, night]);

  const onMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const i = Math.floor(((e.clientX - r.left) / r.width) * weeks.length);
    if (weeks[i]) setHover({ x: e.clientX - r.left, week: weeks[i] });
  };

  return (
    <section aria-labelledby="gh-heading" className="mx-auto max-w-[1200px] px-6 pb-28">
      <Reveal><ScriptHeading id="gh-heading" lead="a year of" mark="commits." color="blue" /></Reveal>
      <p className="mt-4 max-w-[640px] text-lg" style={{ color: "var(--ink-2)" }}>
        Every building is one week of my GitHub contributions. Busy weeks become skyscrapers.
      </p>
      {weeks.length ? (
        <div className="relative mt-8 rounded-xl border p-4" style={{ borderColor: "var(--line)", background: night ? "#0a1020" : "#d9e4ee", transition: "background .8s" }}>
          <canvas ref={canvas} role="img" aria-label={`${data.total} GitHub contributions in the last year, drawn as a skyline`}
            className="block h-[220px] w-full" onMouseMove={onMove} onMouseLeave={() => setHover(null)} />
          {hover && (
            <span className="pointer-events-none absolute top-3 rounded px-2 py-1 text-xs" style={{ left: hover.x, fontFamily: "var(--font-mono)", background: "var(--ink)", color: "var(--paper)" }}>
              week of {hover.week.start}: {hover.week.total}
            </span>
          )}
          <p className="ds-label m-0 mt-3">{data.total.toLocaleString("en-US")} contributions · @{data.login}</p>
        </div>
      ) : (
        <div className="ds-card mt-8 p-6">
          <p className="ds-label m-0">GitHub skyline</p>
          <p className="m-0 mt-2">Builds automatically from <code>@{data.login}</code> when <code>GITHUB_TOKEN</code> is set at build time.</p>
        </div>
      )}
    </section>
  );
}
