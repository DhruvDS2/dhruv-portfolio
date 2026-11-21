"use client";

import { useEffect, useRef, useState } from "react";
import { Skyline } from "@dhruv/skyline/react";
import type { SkylineEngine, EsbScheme, Weather } from "@dhruv/skyline";
import { useTheme, applyTheme, hasSavedTheme } from "@dhruv/ui";
import { profile } from "@/content/site";

const SCHEMES: EsbScheme[] = ["holiday", "white", "orange", "blue"];
const KONAMI = ["ArrowUp", "ArrowUp", "ArrowDown", "ArrowDown", "ArrowLeft", "ArrowRight", "ArrowLeft", "ArrowRight", "b", "a"];

interface NycNow { tempF: number; label: string; weather: Weather; isDay: boolean }

function describe(code: number): { label: string; weather: Weather } {
  if ([71, 73, 75, 77, 85, 86].includes(code)) return { label: "snow", weather: "snow" };
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82) || code >= 95) return { label: code >= 95 ? "storms" : "rain", weather: "rain" };
  if (code === 45 || code === 48) return { label: "fog", weather: "clear" };
  if (code >= 1 && code <= 3) return { label: code === 3 ? "overcast" : "partly cloudy", weather: "clear" };
  return { label: "clear", weather: "clear" };
}

export function Hero() {
  const [theme] = useTheme();
  const [scheme, setScheme] = useState(0);
  const [nyc, setNyc] = useState<NycNow | null>(null);
  const [time, setTime] = useState("");
  const engine = useRef<SkylineEngine | null>(null);

  useEffect(() => {
    const ctrl = new AbortController();
    fetch("https://api.open-meteo.com/v1/forecast?latitude=40.7128&longitude=-74.006&current=temperature_2m,weather_code,is_day&temperature_unit=fahrenheit", { signal: ctrl.signal })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d) => {
        const c = d.current;
        const w = describe(c.weather_code);
        setNyc({ tempF: Math.round(c.temperature_2m), label: w.label, weather: w.weather, isDay: c.is_day === 1 });
        if (!hasSavedTheme()) applyTheme(c.is_day === 1 ? "light" : "dark");
      })
      .catch(() => {});
    return () => ctrl.abort();
  }, []);

  useEffect(() => {
    const fmt = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" });
    const tick = () => setTime(fmt.format(new Date()));
    tick();
    const id = setInterval(tick, 30_000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    let i = 0;
    const onKey = (e: KeyboardEvent) => {
      i = e.key === KONAMI[i] ? i + 1 : e.key === KONAMI[0] ? 1 : 0;
      if (i === KONAMI.length) { engine.current?.flyPlane(); i = 0; }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <section className="relative -mt-[62px] h-[min(900px,100svh)] min-h-[620px] overflow-hidden" style={{ background: "#AEC9E2" }}>
      <Skyline
        night={theme === "dark"}
        esbScheme={SCHEMES[scheme]}
        weather={nyc?.weather ?? "clear"}
        engineRef={engine}
        onLandmarkClick={(name) => { if (name === "esb") setScheme((s) => (s + 1) % SCHEMES.length); }}
        style={{ cursor: "default" }}
      />
      <div className="pointer-events-none relative z-10 mx-auto flex max-w-[1200px] flex-col items-center gap-5 px-6 pt-[clamp(130px,18vh,190px)] text-center"
        style={{ color: "var(--hero-ink)", textShadow: "var(--hero-shadow)", transition: "color .8s" }}>
        <h1 className="m-0 whitespace-nowrap font-normal leading-[1.3]"
          style={{ fontFamily: "var(--font-script)", fontSize: "clamp(44px, 7.4vw, 104px)" }}>
          {profile.name}
        </h1>
        <p className="m-0 max-w-[720px] font-medium leading-snug"
          style={{ fontFamily: "var(--font-serif)", fontSize: "clamp(20px, 2.2vw, 30px)" }}>
          {profile.tagline}
        </p>
      </div>
      <p className="absolute bottom-5 left-5 z-10 m-0 rounded-full px-3 py-1.5 text-[11px] font-bold tracking-[0.08em]"
        style={{ fontFamily: "var(--font-mono)", background: "var(--paper-raised)", color: "var(--ink)", border: "1px solid var(--line)" }}
        aria-live="polite">
        NYC · {time || "--:--"}{nyc ? ` · ${nyc.tempF}°F ${nyc.label}` : ""}
      </p>
      <p className="absolute bottom-5 right-5 z-10 m-0 hidden text-[18px] md:block" style={{ fontFamily: "var(--font-hand)", color: "var(--hero-ink)", textShadow: "var(--hero-shadow)" }}>
        psst, click the Empire State
      </p>
    </section>
  );
}
