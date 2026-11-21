import Link from "next/link";
import type { CSSProperties } from "react";
import { ScriptHeading, MetroStatGrid, Polaroid, Reveal } from "@dhruv/ui";
import { projects } from "@/content/projects";
import type { Project } from "@/content/types";

function LightFeature({ p }: { p: Project }) {
  return (
    <article className="mb-24 flex flex-wrap items-center gap-12">
      <div className="min-w-[300px] flex-[3_1_520px]">
        <div className="ds-polaroid w-full" style={{ "--tilt": "-1.5deg", padding: 14 } as CSSProperties}>
          <span className="ds-polaroid__tape" aria-hidden="true" />
          <div className="flex h-[340px] items-end p-3 text-[11px]" style={{ background: "var(--paper-sunk)", fontFamily: "var(--font-mono)", color: "#55524c" }}>
            {p.media ? null : "[SCREEN RECORDING]"}
          </div>
        </div>
      </div>
      <div className="flex min-w-[300px] flex-[2_1_380px] flex-col gap-5">
        <h3 className="m-0 text-[52px] font-extrabold tracking-tight">{p.name}</h3>
        <p className="m-0 text-lg leading-relaxed" style={{ color: "var(--ink-2)" }}>{p.tagline}</p>
        <MetroStatGrid stats={p.stats} />
        <div className="flex flex-wrap gap-3">
          <Link href={`/projects/${p.slug}`} className="ds-btn-hand">case study →</Link>
          {p.links.map((l) => <a key={l.href} href={l.href} className="ds-btn-hand">{l.label.toLowerCase()} ↗</a>)}
        </div>
      </div>
    </article>
  );
}

function DarkFeature({ p }: { p: Project }) {
  return (
    <article className="ds-feature-dark mb-24 flex flex-wrap items-center gap-10 p-12">
      <div className="flex min-w-[300px] flex-[2_1_380px] flex-col gap-5">
        <span className="text-xs tracking-widest" style={{ fontFamily: "var(--font-mono)", color: "#a9a69f" }}>{p.year}</span>
        <h3 className="m-0 text-[52px] font-extrabold tracking-tight">{p.name}</h3>
        <p className="m-0 text-lg leading-relaxed" style={{ color: "#cfccc5" }}>{p.tagline}</p>
        <div className="flex flex-wrap gap-10 border-t pt-5" style={{ borderColor: "#34363a" }}>
          {p.stats.map((s) => (
            <div key={s.label}><div className="text-[44px] font-extrabold">{s.value}</div>
              <div className="text-xs" style={{ fontFamily: "var(--font-mono)", color: "#a9a69f" }}>{s.label}</div></div>
          ))}
        </div>
        <Link href={`/projects/${p.slug}`} className="ds-btn-hand self-start">case study →</Link>
      </div>
      <div className="min-w-[300px] flex-[3_1_460px]">
        <Polaroid caption="no fix without a repro" tilt={2} width={460} height={280} alt={`${p.name} diagram`} />
      </div>
    </article>
  );
}

export function Projects() {
  const featured = projects.filter((p) => p.featured);
  const rest = projects.filter((p) => !p.featured);
  return (
    <section id="projects" className="mx-auto max-w-[1200px] scroll-mt-24 px-6 pb-32">
      <Reveal><div className="mb-16"><ScriptHeading lead="things I've" mark="built." color="pink" /></div></Reveal>
      {featured.map((p) => (
        <Reveal key={p.slug}>{p.featured === "dark" ? <DarkFeature p={p} /> : <LightFeature p={p} />}</Reveal>
      ))}
      <h3 className="m-0 mb-6 text-5xl font-medium italic" style={{ fontFamily: "var(--font-serif)" }}>and the rest.</h3>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {rest.map((p) => (
          <Link key={p.slug} href={`/projects/${p.slug}`} className="ds-card flex flex-col gap-2 p-5 no-underline transition-transform hover:-translate-y-1">
            <span className="flex items-center justify-between">
              <span className="text-[19px] font-bold">{p.name}</span>
              <span className="ds-label">{p.status}</span>
            </span>
            <span className="text-[15px] leading-normal" style={{ color: "var(--ink-2)" }}>{p.tagline}</span>
            <span className="ds-label">{p.stack.slice(0, 3).join(" · ")}</span>
          </Link>
        ))}
      </div>
    </section>
  );
}
