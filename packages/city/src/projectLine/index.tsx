"use client"
// Project line mount point. OWNED BY LANE C (zones v2). Contract props below are frozen;
// internals are Lane C's. Until Lane C lands this renders nothing.
import type { ProjectStation } from "../types"

export interface ProjectLineProps {
  projects: ProjectStation[]        // from content/projects.ts via <CityHero>; sorted by the line, not the caller
  reducedMotion: boolean
  onOpen?: (slug: string) => void   // station clicked → open that project
}

export function ProjectLine(_props: ProjectLineProps) {
  return null
}
