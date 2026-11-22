import type { Metadata } from "next";
import { ProjectsBody } from "@/components/pages/projects/ProjectsBody";
// TEMP (Lane H): switch to `import { projectsPage } from "@/content/pages"` when content/pages.ts lands.
import { projectsPage } from "@/components/pages/projects/model";

export const metadata: Metadata = {
  title: `${projectsPage.head.title} — Dhruv Sharma`,
};

// Union Sq. The (sections) shell (Lane S3) renders the band, the station sign (h1) and the footer.
export default function ProjectsPage() {
  return <ProjectsBody page={projectsPage} />;
}
