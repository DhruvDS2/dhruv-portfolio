import { ScriptHeading, LanyardBadge, BadgeRail, Reveal } from "@dhruv/ui";
import { experience, alsoList } from "@/content/site";

const STRAPS = [44, 64, 36, 54];
const TILTS = [-1.5, 1, -0.5, 1.5];

export function Work() {
  return (
    <section id="work" className="mx-auto max-w-[1200px] scroll-mt-24 px-6 pb-32 pt-10">
      <Reveal><div className="mb-14"><ScriptHeading lead="the work, so" mark="far." color="blue" /></div></Reveal>
      <Reveal delay={100}>
        <BadgeRail>
          {experience.map((e, i) => (
            <LanyardBadge key={e.org + e.role} strap={STRAPS[i % 4]} tilt={TILTS[i % 4]}
              data={{ kind: e.kind, org: e.org.toUpperCase(), role: e.role, metric: e.metric, metricLabel: e.metricLabel, dates: `${e.start} to ${e.end}`, current: e.current }} />
          ))}
        </BadgeRail>
      </Reveal>
      <div className="mt-12 flex flex-wrap gap-x-7 gap-y-2 text-[13px]" style={{ fontFamily: "var(--font-mono)", color: "var(--ink-2)" }}>
        <span className="font-bold" style={{ color: "var(--ink)" }}>ALSO</span>
        {alsoList.map((a) => <span key={a}>{a}</span>)}
      </div>
    </section>
  );
}
