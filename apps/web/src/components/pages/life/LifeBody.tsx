import { pageLabels } from "@/content/pages"
import type { LifePage } from "@/content/types"
import { LABEL, PageBody, PhotoFrame, RULE, Row, Txt } from "../shared/ui"

// /life (77 St): a cooking photo grid, then short "everything else" notes. Nothing here is
// known yet (CONTENT.md ❓), so the grid is dashed placeholder frames, never stock or fake
// photos, and the notes render [PLACEHOLDER]. Server component, starts at h2.

const pad2 = (n: number) => String(n).padStart(2, "0")

export function LifeBody({ page }: { page: LifePage }) {
  const L = pageLabels.life
  return (
    <PageBody label="life">
      <Row id="cooking" index={1} heading={page.headings.cooking}>
        <p className="m-0 max-w-[60ch] text-[19px] leading-[1.45] md:text-[21px]">
          <Txt value={page.cooking.intro} />
        </p>
        <ul className="m-0 mt-8 grid list-none grid-cols-2 gap-3 p-0 md:grid-cols-3 md:gap-4">
          {page.cooking.photos.map((p, i) => (
            <li key={i}>
              <PhotoFrame photo={p} label={`${L.photo} ${pad2(i + 1)}`} sizes="aspect-[4/5]" />
            </li>
          ))}
        </ul>
      </Row>

      <Row id="notes" index={2} heading={page.headings.notes}>
        <ul className="m-0 list-none p-0">
          {page.notes.map((n, i) => (
            <li
              key={n.id}
              id={n.id}
              className={`grid grid-cols-1 gap-2 border-t ${RULE} py-5 first:border-t-0 first:pt-0 sm:grid-cols-[48px_1fr] sm:gap-6`}
            >
              <span aria-hidden="true" className={`${LABEL} sm:pt-[6px]`}>{pad2(i + 1)}</span>
              <div>
                <h3 className="m-0 text-[20px] font-medium leading-[1.25] tracking-[-0.01em]">
                  <Txt value={n.title} />
                </h3>
                <p className="m-0 mt-2 max-w-[60ch] text-[16px] leading-[1.5]">
                  <Txt value={n.body} />
                </p>
              </div>
            </li>
          ))}
        </ul>
      </Row>
    </PageBody>
  )
}
