import { ScriptHeading, Reveal } from "@dhruv/ui";
import { beliefs, lessons, hackathons, thanks } from "@/content/personal";

export function WhoIAm() {
  return (
    <section id="me" className="mx-auto max-w-[1200px] scroll-mt-24 px-6 pb-28">
      <Reveal><ScriptHeading lead="what I" mark="believe." color="blue" /></Reveal>
      <ol className="m-0 mt-10 grid list-none gap-4 p-0 md:grid-cols-2 lg:grid-cols-3">
        {beliefs.map((b, i) => (
          <Reveal as="li" key={i} delay={i * 60} className="ds-card p-6">
            <span className="ds-label">0{i + 1}</span>
            <p className="m-0 mt-2 text-[26px] font-medium italic leading-tight" style={{ fontFamily: "var(--font-serif)" }}>{b.title}</p>
            <p className="m-0 mt-2 text-[15px]" style={{ color: "var(--ink-2)" }}>{b.body}</p>
          </Reveal>
        ))}
      </ol>

      <div className="mt-24"><Reveal><ScriptHeading lead="things that" mark="broke." color="pink" /></Reveal></div>
      <div className="mt-10 grid gap-6 md:grid-cols-3">
        {lessons.map((l, i) => (
          <Reveal key={i} delay={i * 80}>
            <article className="h-full rounded-md border-2 border-dashed p-6" style={{ borderColor: "var(--ink)" }}>
              <span className="ds-label">lesson {i + 1}</span>
              <h3 className="m-0 mt-2 text-xl font-bold">{l.title}</h3>
              <p className="m-0 mt-3 text-[15px] leading-relaxed" style={{ color: "var(--ink-2)" }}>{l.story}</p>
            </article>
          </Reveal>
        ))}
      </div>

      <div className="mt-24"><Reveal><ScriptHeading lead="the hackathon" mark="wall." /></Reveal></div>
      <div className="mt-6">
        <div className="ds-rail" aria-hidden="true" />
        <div className="flex flex-wrap gap-8 px-4">
          {hackathons.map((h, i) => (
            <article key={i} className="ds-badge-wrap w-[230px]">
              <span className="ds-badge-strap" aria-hidden="true" style={{ background: h.color, ["--strap" as string]: `${40 + i * 14}px` } as React.CSSProperties} />
              <div className="ds-badge" style={{ ["--tilt" as string]: `${i % 2 ? 2 : -2}deg` } as React.CSSProperties}>
                <div className="ds-badge__band" style={{ background: h.color }}><span>HACKER</span><span>{h.date}</span></div>
                <div className="ds-badge__body">
                  <span className="text-xl font-extrabold">{h.name}</span>
                  <span className="ds-label" style={{ color: "#55524c" }}>project</span>
                  <span className="font-bold">{h.project}</span>
                  <span className="text-sm" style={{ color: "#3a3833" }}>{h.role}</span>
                  {h.link && <a href={h.link} className="ds-badge__dates no-underline">devpost ↗</a>}
                </div>
              </div>
            </article>
          ))}
        </div>
      </div>

      <div className="mt-24"><Reveal><ScriptHeading lead="thank" mark="you." color="blue" /></Reveal></div>
      <ul className="m-0 mt-10 flex list-none flex-wrap gap-6 p-0">
        {thanks.map((t, i) => (
          <li key={i} className="w-[230px] p-5 shadow-lg transition-transform hover:rotate-0" style={{ background: t.color, color: "#1a1917", transform: `rotate(${[-3, 2, -1.5, 3][i % 4]}deg)` }}>
            <p className="m-0 text-[24px] leading-tight" style={{ fontFamily: "var(--font-hand)" }}>{t.note}</p>
            <p className="m-0 mt-3 text-sm font-bold">— to {t.name}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
