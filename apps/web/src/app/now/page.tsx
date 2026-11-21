import type { Metadata } from "next";
import { ScriptHeading } from "@dhruv/ui";
import { Nav } from "@/components/Nav";
import { now } from "@/content/personal";

export const metadata: Metadata = { title: "Now — Dhruv Sharma", description: "What I'm building, learning and reading right now." };

const GROUPS: [string, string[]][] = [["building", now.building], ["learning", now.learning], ["reading", now.reading], ["listening", now.listening]];

export default function NowPage() {
  return (
    <main>
      <Nav />
      <article className="mx-auto max-w-[760px] px-6 pb-24 pt-28">
        <ScriptHeading as="h1" lead="right" mark="now." />
        <p className="ds-label mt-4">updated {now.updated}</p>
        {GROUPS.map(([k, items]) => (
          <section key={k} className="mt-10">
            <h2 className="ds-label m-0">{k}</h2>
            <ul className="m-0 mt-3 flex list-none flex-col gap-2 p-0">
              {items.map((i) => <li key={i} className="text-[24px] italic" style={{ fontFamily: "var(--font-serif)" }}>{i}</li>)}
            </ul>
          </section>
        ))}
        <p className="mt-16 text-sm" style={{ color: "var(--muted)" }}>A <a href="https://nownownow.com/about">now page</a>. Updated monthly-ish.</p>
      </article>
    </main>
  );
}
