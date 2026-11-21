import { ScriptHeading, Tag, Highlight, Reveal } from "@dhruv/ui";
import { shortVersion } from "@/content/site";

export function ShortVersion() {
  return (
    <section id="about" className="mx-auto max-w-[1000px] scroll-mt-24 px-6 pb-10 pt-28">
      <Reveal><ScriptHeading lead="the short" mark="version." /></Reveal>
      <Reveal delay={120}>
        <p className="mt-10 font-medium leading-[1.3]" style={{ fontFamily: "var(--font-serif)", fontSize: "clamp(28px, 3.4vw, 42px)" }}>
          Hey, I&apos;m Dhruv{" "}
          <span aria-hidden="true" className="inline-block h-11 w-11 rounded-full border-2 align-middle shadow"
            style={{ background: "var(--paper-sunk)", borderColor: "var(--paper-raised)" }} />
          , I study computer science at UT Dallas and spend the rest of my time building:{" "}
          {shortVersion.interests.map((t, i) => (
            <span key={t.label}><Tag color={t.color}>{t.label}</Tag>{i < shortVersion.interests.length - 1 ? ", " : ""}</span>
          ))}
          , and whatever I can&apos;t stop thinking about. Off the clock it&apos;s <i>basketball, hiking</i>, and any excuse to be in{" "}
          <Highlight><i>New York</i></Highlight>.
        </p>
      </Reveal>
    </section>
  );
}
