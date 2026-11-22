import type { Metadata } from "next";
import { sectionMetadata } from "@/lib/seo";
import { ProjectsBody } from "@/components/pages/projects/ProjectsBody";
import { projectsPage } from "@/content/pages";

export const metadata: Metadata = sectionMetadata("projects");

// Union Sq. The (sections) shell (Lane S3) renders the band, the station sign (h1) and the footer.
export default function ProjectsPage() {
  return <ProjectsBody page={projectsPage} />;
}
