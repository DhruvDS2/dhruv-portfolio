import type { Metadata } from "next";
import { ExperienceBody } from "@/components/pages/experience/ExperienceBody";
import { experiencePage } from "@/content/pages";

export const metadata: Metadata = {
  title: `${experiencePage.head.title} — Dhruv Sharma`,
};

// Wall St. The (sections) shell (Lane S3) renders the band, the station sign (h1) and the footer.
export default function ExperiencePage() {
  return <ExperienceBody page={experiencePage} />;
}
