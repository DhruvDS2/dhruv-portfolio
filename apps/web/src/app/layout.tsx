import type { Metadata, Viewport } from "next";
import type { ProjectStation } from "@dhruv/city";
// Constants-only subpath (no three.js in the eager JS; docs/handoffs/f-to-i.md §1).
import { LAYERS, VERTICAL } from "@dhruv/city/constants";
import { SiteNav } from "@/components/Nav";
import { CityStage } from "@/components/hero/CityStage";
import { UI_COPY } from "@/content/site";
import { PhoneNav } from "@/components/phone";
import { projects } from "@/content/projects";
// Two typefaces only (RULES 10), self-hosted from npm (OFL-1.1): bundled by Next, so neither the
// build nor the browser reaches a font CDN (docs/gates/mobile-investigation-1122.md §2).
import "@fontsource/inter-tight/400.css";
import "@fontsource/inter-tight/500.css";
import "@fontsource/inter-tight/700.css";
import "@fontsource/jetbrains-mono/400.css";
import "@fontsource/jetbrains-mono/500.css";
import "@fontsource/jetbrains-mono/700.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "Dhruv Sharma",
  description: "Dhruv Sharma builds AI agents and researches how LLMs remember. CS @ UT Dallas.",
  metadataBase: new URL("https://example.com"), // TODO: real domain (TASKS.md)
  openGraph: { title: "Dhruv Sharma", description: "AI agents, evals, LLM memory. And New York.", type: "website" },
};

export const viewport: Viewport = {
  themeColor: "#050607",
  colorScheme: "dark",
  viewportFit: "cover", // env(safe-area-inset-bottom) for the phone sheet (s5-to-i #2)
};

// Project-line stations (Lane C) from content/projects.ts. Only real "YYYY-MM" dates are passed;
// "[PLACEHOLDER]" dates stay undefined (never invented).
const YEAR_MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const PROJECT_STATIONS: ProjectStation[] = projects.map((p) => ({
  slug: p.slug,
  name: p.name,
  tagline: p.tagline,
  date: p.date && YEAR_MONTH.test(p.date) ? p.date : undefined,
  featured: p.featured !== undefined,
}));

// Dark is the identity (DESIGN.md §2): no day/night theme switch in v1.
// The nav, the map and the phone nav live here, outside {children}, so they persist across
// client navigations (the station dive needs one live canvas). Pages render above the map
// inside `.sg-page` (globals.css).
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // data-scroll-behavior: Next turns smooth scrolling off during route changes (s3-to-i #1).
    <html lang="en" data-theme="dark" data-scroll-behavior="smooth">
      <body className="ds-night min-h-screen">
        <a href="#content" className="sg-skip">{UI_COPY.skipToContent}</a>
        <SiteNav />
        <CityStage layerGap={LAYERS.gapDefault} verticalScale={VERTICAL.scaleDefault} projects={PROJECT_STATIONS} />
        <div id="content" tabIndex={-1} className="sg-page">
          {children}
        </div>
        <PhoneNav />
      </body>
    </html>
  );
}
