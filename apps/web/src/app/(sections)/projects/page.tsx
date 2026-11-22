import type { Metadata } from "next";
import { ProjectsBody } from "@/components/pages/projects/ProjectsBody";
import { projectsPage } from "@/content/pages";

export const metadata: Metadata = {
  title: `${projectsPage.head.title} — Dhruv Sharma`,
};

// Union Sq. The (sections) shell (Lane S3) renders the band, the station sign (h1) and the footer.
export default function ProjectsPage() {
  return <ProjectsBody page={projectsPage} />;
}
