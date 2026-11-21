import type { Metadata } from "next";
import { ScriptHeading } from "@dhruv/ui";
import { Nav } from "@/components/Nav";
import { uses } from "@/content/personal";

export const metadata: Metadata = { title: "Uses — Dhruv Sharma", description: "The hardware, software and agents I build with." };

export default function UsesPage() {
  return (
    <main>
      <Nav />
      <article className="mx-auto max-w-[760px] px-6 pb-24 pt-28">
        <ScriptHeading as="h1" lead="what I" mark="use." color="blue" />
        {uses.map((g) => (
          <section key={g.group} className="mt-10">
            <h2 className="ds-label m-0">{g.group}</h2>
            <ul className="m-0 mt-3 flex list-none flex-col p-0">
              {g.items.map((i) => (
                <li key={i.name} className="flex justify-between gap-6 border-b py-3" style={{ borderColor: "var(--line)" }}>
                  <span className="font-semibold">{i.name}</span><span style={{ color: "var(--ink-2)" }}>{i.note}</span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </article>
    </main>
  );
}
