import { ScriptHeading, Reveal } from "@dhruv/ui";
import { basketball } from "@/content/personal";

function Card({ title, sub, rows, accent, tilt }: { title: string; sub: string; rows: [string, string][]; accent: string; tilt: number }) {
  return (
    <article className="w-[280px] rounded-[14px] border-[6px] bg-white p-3 text-[#1a1917] shadow-xl transition-transform duration-500 hover:rotate-0 hover:scale-[1.03]"
      style={{ borderColor: accent, transform: `rotate(${tilt}deg)` }}>
      <div className="flex h-[200px] items-end rounded-md p-2" style={{ background: `linear-gradient(160deg, ${accent}33, #efede7)` }}>
        <span className="ds-label" style={{ color: "#55524c" }}>[illustration]</span>
      </div>
      <p className="m-0 mt-3 text-[22px] font-extrabold leading-tight">{title}</p>
      <p className="ds-label m-0" style={{ color: "#55524c" }}>{sub}</p>
      <dl className="m-0 mt-3 grid grid-cols-2 gap-x-3 gap-y-2 border-t border-dashed pt-3" style={{ borderColor: "#c9c5bc" }}>
        {rows.map(([k, v]) => (
          <div key={k}><dt className="ds-label" style={{ color: "#55524c" }}>{k}</dt><dd className="m-0 text-sm font-bold">{v}</dd></div>
        ))}
      </dl>
    </article>
  );
}

export function Basketball() {
  const { favoritePlayer: fp, me, mixtape } = basketball;
  return (
    <section id="hoops" className="mx-auto max-w-[1200px] scroll-mt-24 px-6 pb-28">
      <Reveal><ScriptHeading lead="off the" mark="court." color="pink" /></Reveal>
      <div className="mt-12 flex flex-wrap items-start justify-center gap-10 md:justify-start">
        <Reveal><Card title={fp.name} sub={`${fp.team} · ${fp.number} · ${fp.position}`} accent="#1F4FA3" tilt={-3}
          rows={[["team", fp.team], ["number", fp.number], ["position", fp.position], ["my team", basketball.favoriteTeam]]} /></Reveal>
        <Reveal delay={100}><Card title="Dhruv Sharma" sub="my player card" accent="#C2541B" tilt={2.5}
          rows={[["position", me.position], ["home court", me.homeCourt], ["go-to move", me.goToMove], ["plays like", me.playsLike]]} /></Reveal>
        <Reveal delay={200} className="min-w-[280px] flex-1">
          <div className="ds-card p-6">
            <p className="ds-label m-0">scouting report: {fp.name}</p>
            <ul className="m-0 mt-3 flex list-none flex-col gap-2 p-0">
              {fp.scoutingReport.map((s) => <li key={s} className="text-[22px]" style={{ fontFamily: "var(--font-hand)" }}>→ {s}</li>)}
            </ul>
            <p className="ds-label m-0 mt-6">the mixtape: plays that hooked me</p>
            <ol className="m-0 mt-3 flex list-none flex-col gap-3 p-0">
              {mixtape.map((m, i) => (
                <li key={i} className="flex gap-3">
                  <span className="text-lg font-extrabold" style={{ fontFamily: "var(--font-mono)" }}>0{i + 1}</span>
                  <span><b>{m.title}</b> <span className="ds-label">{m.year}</span><br /><span style={{ color: "var(--ink-2)" }}>{m.why}</span></span>
                </li>
              ))}
            </ol>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
