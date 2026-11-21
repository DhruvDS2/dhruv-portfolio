import type { Metadata, Viewport } from "next";
import { themeInitScript } from "@dhruv/ui";
import "./globals.css";

export const metadata: Metadata = {
  title: "Dhruv Sharma",
  description: "Dhruv Sharma builds AI agents and researches how LLMs remember. CS @ UT Dallas.",
  metadataBase: new URL("https://example.com"), // TODO: real domain (TASKS.md)
  openGraph: { title: "Dhruv Sharma", description: "AI agents, evals, LLM memory. And New York.", type: "website" },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f2efe8" },
    { media: "(prefers-color-scheme: dark)", color: "#0f1216" },
  ],
};

const FONTS =
  "https://fonts.googleapis.com/css2?family=Playwrite+US+Trad&family=Caveat:wght@500;700&family=Cormorant+Garamond:ital,wght@0,500;0,600;1,500&family=Inter+Tight:wght@400;500;600;700;800&family=JetBrains+Mono:wght@400;500;700&display=swap";

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="light" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link rel="stylesheet" href={FONTS} />
      </head>
      <body className="ds-paper min-h-screen">{children}</body>
    </html>
  );
}
