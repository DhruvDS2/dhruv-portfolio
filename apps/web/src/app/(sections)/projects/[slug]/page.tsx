import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { projects } from "@/content/projects";
import { projectMetadata } from "@/lib/seo";
import { CaseStudyBody } from "@/components/pages/projects/CaseStudyBody";
import { caseStudy } from "@/content/pages";

// Moved from app/projects/[slug] (v0.2) into the (sections) shell; same URL, same static params
// and metadata. Every project in content/projects.ts prerenders; unknown slugs 404.
export function generateStaticParams() {
  return projects.map((p) => ({ slug: p.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  return projectMetadata(slug);
}

export default async function ProjectPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const cs = caseStudy(slug);
  if (!cs) notFound();
  return <CaseStudyBody cs={cs} />;
}
