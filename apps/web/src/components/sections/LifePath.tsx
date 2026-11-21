"use client";

import { useEffect, useRef } from "react";
import { Polaroid, Stamp, Reveal } from "@dhruv/ui";
import { places } from "@/content/site";

/** Dashed path through every place Dhruv has lived. The line draws itself as you scroll. */
export function LifePath() {
  const wrap = useRef<HTMLDivElement>(null);
  const line = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onScroll = () => {
      const el = wrap.current, ln = line.current;
      if (!el || !ln) return;
      const r = el.getBoundingClientRect();
      const vh = window.innerHeight;
      const p = Math.min(1, Math.max(0, (vh * 0.6 - r.top) / r.height));
      ln.style.transform = `scaleY(${p})`;
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <section aria-label="Places I've lived" className="mx-auto max-w-[1100px] px-6 pb-32 pt-16">
      <div ref={wrap} className="relative">
        <div aria-hidden="true" className="absolute bottom-10 left-1/2 top-10 hidden w-0 border-l-[3px] border-dashed md:block" style={{ borderColor: "var(--line)" }} />
        <div ref={line} aria-hidden="true" className="absolute bottom-10 left-1/2 top-10 hidden w-0 origin-top border-l-[3px] border-dashed md:block"
          style={{ borderColor: "var(--ink)", transform: "scaleY(0)", transition: "transform .15s linear" }} />
        <ol className="m-0 list-none p-0">
          {places.map((p, i) => {
            const flip = i % 2 === 1;
            const text = (
              <div className={`flex flex-col gap-3 ${flip ? "md:items-end md:pr-6 md:text-right" : "md:pl-6"}`}>
                <Stamp lines={p.stamp.lines} color={p.stamp.color} shape={p.stamp.shape} tilt={flip ? 6 : -10} />
                <h3 className="m-0 font-medium italic leading-none" style={{ fontFamily: "var(--font-serif)", fontSize: "clamp(44px, 5vw, 64px)" }}>{p.city}</h3>
                <p className="m-0 text-[22px] leading-snug" style={{ fontFamily: "var(--font-serif)", color: "var(--ink-2)" }}>{p.blurb}</p>
                {p.hobbies && (
                  <p className="m-0 flex gap-3 text-[22px]" style={{ fontFamily: "var(--font-hand)" }}>{p.hobbies.join(" · ")}</p>
                )}
              </div>
            );
            const photo = (
              <div className={`flex ${flip ? "" : "md:justify-end"}`}>
                <Polaroid src={p.photo} alt={`${p.city}`} caption={p.caption} tilt={flip ? 3 : -3}
                  width={p.current ? 230 : 190} height={p.current ? 250 : 210} />
              </div>
            );
            return (
              <li key={p.slug} className="relative mb-24 last:mb-0">
                <Reveal className="grid items-center gap-10 md:grid-cols-2 md:gap-16">
                  {flip ? <>{text}{photo}</> : <>{photo}{text}</>}
                </Reveal>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
