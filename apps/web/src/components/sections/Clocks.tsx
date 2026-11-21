"use client";

import { useEffect, useState } from "react";
import { clocks } from "@/content/site";

export function Clocks() {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const id = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(id);
  }, []);
  return (
    <div className="flex flex-wrap justify-center gap-4">
      {clocks.map((c) => {
        const hour = now ? Number(new Intl.DateTimeFormat("en-US", { timeZone: c.tz, hour: "numeric", hour12: false }).format(now)) % 24 : 12;
        const awake = hour >= 8;
        return (
          <div key={c.tz} className="ds-card flex min-w-[200px] flex-col items-center gap-1 px-5 py-3">
            <span className="ds-label">{c.label}</span>
            <span className="text-2xl font-extrabold" style={{ fontFamily: "var(--font-mono)" }}>
              {now ? new Intl.DateTimeFormat("en-US", { timeZone: c.tz, hour: "numeric", minute: "2-digit" }).format(now) : "--:--"}
            </span>
            <span className="text-[18px]" style={{ fontFamily: "var(--font-hand)" }}>{awake ? "probably awake" : "probably asleep"}</span>
          </div>
        );
      })}
    </div>
  );
}
