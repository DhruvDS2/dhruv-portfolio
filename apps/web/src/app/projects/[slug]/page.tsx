import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { MetroStatGrid, ScriptHeading } from "@dhruv/ui";
import { Nav } from "@/components/Nav";
import { projects, getProject } from "@/content/projects";

export function generateStaticParams() {
  return projects.map((p) => ({ slug: p.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const p = getProject(slug);
  return p ? { title: `${p.name} — Dhruv Sharma`, description: p.tagline } : {};
}

export default async function ProjectPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const p = getProject(slug);
  if (!p) notFound();
  return (
    <main>
      <Nav />
      <article className="mx-auto max-w-[900px] px-6 pb-24 pt-28">
        <Link href="/#projects" className="ds-label no-underline">← all projects</Link>
        <p className="ds-label mt-8">{p.year} · {p.status}</p>
        {p.route && (
          <p className="m-0 mt-2 flex items-center gap-3 text-xl font-bold" style={{ fontFamily: "var(--font-mono)" }}>
            {p.route[0]} <span aria-hidden="true" className="h-[2px] w-16 border-t-2 border-dashed" style={{ borderColor: "var(--ink)" }} /> {p.route[1]}
          </p>
        )}
        <h1 className="m-0 mt-4 text-[clamp(48px,7vw,84px)] font-extrabold tracking-tight">{p.name}</h1>
        <p className="mt-4 text-[22px] leading-snug" style={{ fontFamily: "var(--font-serif)", color: "var(--ink-2)" }}>{p.tagline}</p>
        {p.stats.length > 0 && <div className="mt-10"><MetroStatGrid stats={p.stats} /></div>}
        {p.sections.map((s) => (
          <section key={s.heading} className="mt-14">
            <h2 className="m-0 text-3xl font-bold">{s.heading}</h2>
            {s.body.map((para, i) => <p key={i} className="mt-4 text-lg leading-relaxed" style={{ color: "var(--ink-2)" }}>{para}</p>)}
          </section>
        ))}
        <section className="mt-14">
          <h2 className="m-0 text-3xl font-bold">Stack</h2>
          <ul className="mt-4 flex list-none flex-wrap gap-2 p-0">
            {p.stack.map((s) => <li key={s} className="ds-card px-3 py-1.5 text-sm" style={{ fontFamily: "var(--font-mono)" }}>{s}</li>)}
          </ul>
        </section>
        {p.links.length > 0 && (
          <div className="mt-10 flex gap-3">{p.links.map((l) => <a key={l.href} href={l.href} className="ds-btn-hand">{l.label.toLowerCase()} ↗</a>)}</div>
        )}
        <div className="mt-24"><ScriptHeading as="h2" lead="want the" mark="details?" /></div>
        <p className="mt-4 text-lg"><a href="/#hi">Say hi →</a></p>
      </article>
    </main>
  );
}
