import { pageLabels } from "@/content/pages"
import type { ProjectsPage } from "@/content/types"
import { FeaturedCard } from "./FeaturedCard"
import { PageGrid, RowHeading } from "./parts"
import { RestGrid } from "./RestGrid"

/**
 * /projects (Union Sq). Server component with no client JS: the "And the rest" line filter is a
 * radio group + CSS (CategoryFilter), so it works without JS. Starts at h2: the station sign
 * (Lane S3's shell) owns the page's h1. Each section is a direct row of the shell grid
 * (`data-row`) so the station-dive timeline can stagger them (TRANSITIONS-RUN A.3).
 * Featured = the projects flagged `featured` in projects.ts, max 4 (2 flagged today).
 */
export function ProjectsBody({ page }: { page: ProjectsPage }) {
  const L = pageLabels.projects
  return (
    <PageGrid>
      <section data-row aria-labelledby="projects-featured" className="col-span-12">
        <RowHeading id="projects-featured">{page.headings.featured}</RowHeading>
        <ul className="m-0 mt-8 grid list-none gap-8 p-0">
          {page.featured.map((f) => (
            <FeaturedCard key={f.project.slug} item={f} demoLabel={L.demo} statusLabel={L.status[f.project.status]} />
          ))}
        </ul>
      </section>

      <section data-row aria-labelledby="projects-rest" className="col-span-12">
        <RowHeading id="projects-rest">{page.headings.rest}</RowHeading>
        <RestGrid
          rest={page.rest}
          categories={page.categories}
          allLabel={page.headings.filterAll}
          legend={L.filter}
          units={L.units}
          statusLabels={L.status}
        />
      </section>
    </PageGrid>
  )
}
