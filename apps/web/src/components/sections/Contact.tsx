"use client";

import { useState } from "react";
import { ScriptHeading } from "@dhruv/ui";
import { profile } from "@/content/site";
import { Clocks } from "./Clocks";

export function Contact() {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(profile.email); setCopied(true); setTimeout(() => setCopied(false), 1800); }
    catch { window.location.href = `mailto:${profile.email}`; }
  };
  return (
    <footer id="hi" className="mx-auto flex max-w-[1000px] scroll-mt-24 flex-col items-center gap-7 px-6 pb-20 pt-10 text-center">
      <ScriptHeading lead="let's make" mark="something." />
      <p className="m-0 text-[26px] leading-snug" style={{ fontFamily: "var(--font-serif)", color: "var(--ink-2)" }}>
        Building something in AI, or just want to talk NYC? My inbox is open.
      </p>
      <Clocks />
      <button type="button" onClick={copy} className="ds-btn !px-7 !py-4 text-lg" style={{ fontFamily: "var(--font-mono)" }}
        aria-live="polite">
        {copied ? "copied ✓" : profile.email}
      </button>
      <div className="flex flex-wrap justify-center gap-6 text-[13px] font-bold" style={{ fontFamily: "var(--font-mono)" }}>
        {profile.socials.map((s) => <a key={s.href} href={s.href} className="py-2">{s.label.toUpperCase()} ↗</a>)}
      </div>
      <div className="flex flex-wrap justify-center gap-6 text-[13px]" style={{ fontFamily: "var(--font-mono)" }}>
        <a href="/now" className="py-2">/now</a><a href="/uses" className="py-2">/uses</a>
      </div>
      <a href="#top" className="py-2 text-[22px]" style={{ fontFamily: "var(--font-hand)" }}>back to the top ↑</a>
    </footer>
  );
}
