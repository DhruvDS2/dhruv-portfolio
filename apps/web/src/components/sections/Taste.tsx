"use client";

import { useEffect, useState } from "react";
import { ScriptHeading, Reveal } from "@dhruv/ui";
import { topFive, shelf, nycGuide } from "@/content/personal";
import { places, visited } from "@/content/site";

interface Playing { isPlaying: boolean; title: string | null; artist?: string; url?: string }

function Boombox() {
  const [np, setNp] = useState<Playing | null>(null);
  useEffect(() => {
    const load = () => fetch("/api/now-playing").then((r) => (r.ok ? r.json() : null)).then(setNp).catch(() => setNp(null));
    load();
    const id = setInterval(load, 60_000);
    return () => clearInterval(id);
  }, []);
  const title = np?.title ?? null;
  const speaker = (
    <span aria-hidden="true" className={`grid h-20 w-20 shrink-0 place-items-center rounded-full border-4 ${np?.isPlaying ? "animate-spin [animation-duration:3s]" : ""}`}
      style={{ borderColor: "var(--ink)", backgroundImage: "radial-gradient(var(--ink) 1.5px, transparent 1.5px)", backgroundSize: "7px 7px" }}>
      <span className="h-6 w-6 rounded-full" style={{ background: "var(--ink)" }} />
    </span>
  );
  return (
    <div className="rounded-2xl border-4 p-5" style={{ borderColor: "var(--ink)", background: "var(--paper-raised)" }}>
      <div className="flex items-center gap-4">
        {speaker}
        <div className="min-w-0 flex-1 rounded-md px-3 py-2" style={{ background: "#1a1917", color: "#9fe3a2", fontFamily: "var(--font-mono)" }}>
          <p className="m-0 text-[10px] tracking-widest">{np?.isPlaying ? "● NOW PLAYING" : title ? "LAST PLAYED" : "ON REPEAT"}</p>
          <p className="m-0 truncate text-sm font-bold">{title ?? topFive[0].title}</p>
          <p className="m-0 truncate text-xs opacity-80">{title ? np?.artist : topFive[0].artist}</p>
        </div>
        {speaker}
      </div>
      {title && np?.url && <a href={np.url} className="ds-label mt-3 inline-block py-2">open in spotify ↗</a>}
    </div>
  );
}

export function Taste() {
  const foods = [...places.filter((p) => p.food).map((p) => ({ where: p.city, food: p.food! })), ...visited.filter((v) => v.food).map((v) => ({ where: v.city, food: v.food! }))];
  return (
    <section id="taste" className="mx-auto max-w-[1200px] scroll-mt-24 px-6 pb-28">
      <Reveal><ScriptHeading lead="on" mark="rotation." /></Reveal>

      <div className="mt-12 grid gap-10 lg:grid-cols-2">
        <Reveal>
          <Boombox />
          <p className="ds-label mb-2 mt-6">all-time top 5</p>
          <ol className="m-0 flex list-none flex-col p-0">
            {topFive.map((s, i) => (
              <li key={i} className="flex gap-4 border-b py-2.5" style={{ borderColor: "var(--line)" }}>
                <span className="font-bold" style={{ fontFamily: "var(--font-mono)" }}>{i + 1}</span>
                <span className="font-semibold">{s.title}</span>
                <span className="ml-auto" style={{ color: "var(--ink-2)" }}>{s.artist}</span>
              </li>
            ))}
          </ol>
        </Reveal>

        <Reveal delay={100}>
          <p className="ds-label m-0 mb-3">the shelf: hover a spine</p>
          <div className="flex h-[260px] items-end gap-1.5 border-b-8 px-2" style={{ borderColor: "#8a6a48" }}>
            {shelf.map((b, i) => (
              <div key={i} tabIndex={0} className="group relative flex cursor-default items-center justify-center rounded-t-sm outline-none transition-transform duration-300 hover:-translate-y-3 focus:-translate-y-3"
                style={{ background: b.color, width: b.kind === "book" ? 46 : 64, height: b.kind === "book" ? 200 + (i % 3) * 18 : 170 }}>
                <span className="whitespace-nowrap text-[13px] font-bold text-white [writing-mode:vertical-rl]">{b.title}</span>
                <span role="tooltip" className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-2 hidden w-[200px] -translate-x-1/2 rounded-md p-3 text-sm group-hover:block group-focus:block"
                  style={{ background: "var(--ink)", color: "var(--paper)" }}>
                  <b>{b.title}</b>{b.by ? ` · ${b.by}` : ""}<br />{b.takeaway}
                </span>
              </div>
            ))}
          </div>
        </Reveal>
      </div>

      <div className="mt-16 grid gap-10 lg:grid-cols-[3fr_2fr]">
        <Reveal>
          <p className="ds-label m-0 mb-4">my NYC guide</p>
          <div className="ds-card p-6">
            {nycGuide.map((l) => (
              <div key={l.line} className="mb-6 last:mb-0">
                <div className="flex items-center gap-3">
                  <span aria-hidden="true" className="grid h-9 w-9 place-items-center rounded-full font-bold" style={{ background: l.color, color: l.color === "#FCCC0A" ? "#1a1917" : "#fff" }}>{l.line}</span>
                  <span className="font-bold">{l.name}</span>
                </div>
                <ul className="m-0 ml-[15px] mt-2 flex list-none flex-col gap-3 border-l-[6px] py-2 pl-0" style={{ borderColor: l.color }}>
                  {l.stops.map((s, i) => (
                    <li key={i} className="flex items-center gap-3 text-sm">
                      <span aria-hidden="true" className="-ml-[10px] h-3.5 w-3.5 shrink-0 rounded-full border-[3px] bg-white" style={{ borderColor: "#1a1917" }} />
                      {s}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </Reveal>
        <Reveal delay={100}>
          <p className="ds-label m-0 mb-4">food passport</p>
          <ul className="m-0 flex list-none flex-col gap-3 p-0">
            {foods.map((f) => (
              <li key={f.where} className="ds-card flex items-center gap-4 p-4">
                <span className="ds-stamp" data-shape="round" style={{ width: 54, height: 54, fontSize: 8, padding: 0, ["--tilt" as string]: "-8deg" } as React.CSSProperties} aria-hidden="true">ATE</span>
                <span><span className="block text-xl italic" style={{ fontFamily: "var(--font-serif)" }}>{f.where}</span><span style={{ color: "var(--ink-2)" }}>{f.food}</span></span>
              </li>
            ))}
          </ul>
        </Reveal>
      </div>
    </section>
  );
}
