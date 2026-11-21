"use client";

import { Skyline } from "@dhruv/skyline/react";
import { useTheme } from "@dhruv/ui";
import { sf } from "@/content/personal";

/** Closing scene: the SF skyline with fog rolling in, and a postcard to the city. */
export function SanFrancisco() {
  const [theme] = useTheme();
  return (
    <section id="sf" aria-label="Thank you, San Francisco" className="relative mt-10 h-[640px] overflow-hidden" style={{ background: "#AEC9E2" }}>
      <Skyline city="sf" night={theme === "dark"} pixelSize={5} speed={1.6} />
      <div className="relative z-10 mx-auto flex h-full max-w-[1200px] items-start px-6 pt-16">
        <article className="w-[min(400px,100%)] -rotate-2 bg-[#fbf8f1] p-6 text-[#1f1d1a] shadow-2xl">
          <div className="flex items-start justify-between gap-4 border-b border-dashed pb-3" style={{ borderColor: "#bfb6a6" }}>
            <p className="m-0 text-[30px] italic leading-none" style={{ fontFamily: "var(--font-serif)" }}>thank you,<br />san francisco.</p>
            <span className="ds-stamp" data-color="blue" style={{ ["--tilt" as string]: "8deg" } as React.CSSProperties} aria-hidden="true">SFO<br />2026</span>
          </div>
          <p className="ds-label m-0 mt-3" style={{ color: "#5a554d" }}>{sf.when} · {sf.where}</p>
          <p className="m-0 mt-3 text-[22px] leading-snug" style={{ fontFamily: "var(--font-hand)" }}>{sf.note}</p>
          <p className="m-0 mt-3 text-right text-[22px]" style={{ fontFamily: "var(--font-hand)" }}>{sf.signoff}</p>
        </article>
      </div>
    </section>
  );
}
