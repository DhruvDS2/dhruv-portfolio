import { FeaturedCard } from "./FeaturedCard"
import type { ProjectsPage } from "@/content/types"
import { PageGrid, RowHeading } from "./parts"
import { RestGrid } from "./RestGrid"

/**
 * /projects (Union Sq). Server component; the only client island is the category filter.
 * Starts at h2: the station sign (Lane S3's shell) owns the page's h1.
 * Rows carry `data-row` so the station-dive timeline can stagger them (TRANSITIONS-RUN A.3).
 */
export function ProjectsBody({ page }: { page: ProjectsPage }) {
  return (
    <PageGrid>
      <section data-row aria-labelledby="projects-featured" className="col-span-12">
        <RowHeading id="projects-featured">{page.headings.featured}</RowHeading>
        <ul className="m-0 mt-8 grid list-none gap-8 p-0">
          {page.featured.map((f) => <FeaturedCard key={f.project.slug} item={f} />)}
        </ul>
      </section>

      <section data-row aria-labelledby="projects-rest" className="col-span-12">
        <RowHeading id="projects-rest">{page.headings.rest}</RowHeading>
        <RestGrid rest={page.rest} categories={page.categories} allLabel={page.headings.filterAll} labelledBy="projects-rest" />
      </section>
    </PageGrid>
  )
}
