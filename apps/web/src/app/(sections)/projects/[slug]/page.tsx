import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { projects, getProject } from "@/content/projects";
import { CaseStudyBody } from "@/components/pages/projects/CaseStudyBody";
// TEMP (Lane H): switch to `import { caseStudy } from "@/content/pages"` when content/pages.ts lands.
import { caseStudy } from "@/components/pages/projects/model";

// Moved from app/projects/[slug] (v0.2) into the (sections) shell; same URL, same static params
// and metadata. Every project in content/projects.ts prerenders; unknown slugs 404.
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
  const cs = caseStudy(slug);
  if (!cs) notFound();
  return <CaseStudyBody cs={cs} />;
}
