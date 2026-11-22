import { Fragment } from "react"
import { pageLabels } from "@/content/pages"
import type { AboutPage } from "@/content/types"
import { FactList, INK2, LABEL, LinkList, PageBody, PhotoFrame, RULE, Row, Txt } from "../shared/ui"
import { TheLine } from "./TheLine"

// /about (Times Sq), the richest page. Seven rows in the order PAGES-RUN §C sets: the short
// version → now → the line (globe + chapters) → transfer stations → beliefs → what's next →
// links. Server component; the only client code is the globe island. Starts at h2 (S3's
// station sign renders the page's h1). Every unknown value renders [PLACEHOLDER].

const pad2 = (n: number) => String(n).padStart(2, "0")

function Items({ items }: { items: string[] }) {
  return (
    <ul className="m-0 flex list-none flex-col gap-1 p-0 sm:flex-row sm:flex-wrap sm:gap-0">
      {items.map((it, i) => (
        <li key={`${i}-${it}`}>
          {i > 0 && <span aria-hidden="true" className={`hidden px-2 sm:inline ${INK2}`}>·</span>}
          <Txt value={it} />
        </li>
      ))}
    </ul>
  )
}

/** Two linked station dots: the transfer-station mark from the subway map (decorative). */
function TransferMark() {
  return (
    <svg aria-hidden="true" width="34" height="16" viewBox="0 0 34 16" className="block flex-none">
      <rect x="1.5" y="1.5" width="31" height="13" rx="6.5" fill="#fff" stroke="#050607" strokeWidth="3" />
    </svg>
  )
}

export function AboutBody({ page }: { page: AboutPage }) {
  const { headings: h, shortVersion: sv } = page
  const L = pageLabels.about
  const sentences = sv.sentences.filter((s, i, all) => i === 0 || s !== all[i - 1]) // one placeholder, not four

  return (
    <PageBody label="about">
      {/* 1 · The short version */}
      <Row id="short-version" index={1} heading={h.shortVersion}>
        <div className="grid grid-cols-1 gap-8 md:grid-cols-9 md:gap-6">
          <div className="md:col-span-6">
            <p className="m-0 text-[clamp(40px,7vw,64px)] font-bold leading-[0.95] tracking-[-0.045em]">{sv.name}</p>
            <p className="m-0 mt-4 text-[15px] font-bold leading-snug md:text-[17px]">
              {sv.roles.map((role, i) => (
                <Fragment key={role}>
                  {i > 0 && (
                    <>
                      <span aria-hidden="true" className={`font-normal ${INK2}`}> → </span>
                      <span className="sr-only">, </span>
                    </>
                  )}
                  {role}
                </Fragment>
              ))}
            </p>
            <p className="m-0 mt-6 max-w-[34em] text-[19px] leading-[1.45] md:text-[21px]">{sv.intro}</p>
            {sentences.map((s, i) => (
              <p key={i} className="m-0 mt-4 max-w-[60ch] text-[17px] leading-[1.55]">
                <Txt value={s} />
              </p>
            ))}

            <p className={`${LABEL} m-0 mt-8`}>{L.workingOn}</p>
            <ul className="m-0 mt-2 list-none p-0">
              {sv.workingOn.map((w) => (
                <li key={w} className={`border-t ${RULE} py-2.5 text-[16px] leading-[1.45] first:border-t-0`}>
                  <Txt value={w} />
                </li>
              ))}
            </ul>

            <p className="m-0 mt-6 flex flex-wrap items-baseline gap-x-4 gap-y-1">
              <span className={LABEL}>{L.motto}</span>
              <span className="text-[17px]"><Txt value={sv.motto} /></span>
            </p>
          </div>
          <PhotoFrame
            photo={sv.photo}
            label={L.photo}
            sizes="aspect-[4/5]"
            className="w-full max-w-[160px] md:col-span-3 md:max-w-none"
          />
        </div>
      </Row>

      {/* 2 · Now */}
      <Row
        id="now"
        index={2}
        heading={h.now}
        aside={
          <p className={`${LABEL} m-0 mt-2 normal-case tracking-[0.02em]`}>
            {L.updated} {page.now.updated}
          </p>
        }
      >
        <FactList rows={page.now.rows.map((r) => ({ key: r.id, label: r.label, value: <Items items={r.items} /> }))} />
      </Row>

      {/* 3 · The line: globe + one chapter per city */}
      <Row id="line" index={3} heading={h.line}>
        <TheLine line={page.line} headingId="line-h" />
      </Row>

      {/* 4 · Visited: transfer stations */}
      <Row id="visited" index={4} heading={h.visited}>
        <ul className="m-0 grid list-none grid-cols-1 gap-4 p-0 md:grid-cols-2 md:gap-6">
          {page.visited.transfers.map((t) => (
            <li key={t.id} id={`transfer-${t.id}`} className={`flex flex-col border ${RULE} p-5 md:p-6`}>
              <div className="flex items-center gap-3">
                <TransferMark />
                <span className={LABEL}>{L.transfer}</span>
              </div>
              <h3 className="m-0 mt-5 text-[24px] font-semibold leading-[1.15] tracking-[-0.015em]">{t.city}</h3>
              <p className={`${LABEL} m-0 mt-1`}>{t.country}</p>
              <div className="mt-5">
                <FactList
                  rows={[
                    { key: "when", label: L.when, value: <Txt value={t.when} /> },
                    { key: "where", label: L.where, value: <Txt value={t.where} /> },
                    { key: "why", label: L.why, value: <Txt value={t.why} /> },
                  ]}
                />
              </div>
              <PhotoFrame photo={t.photo} label={L.photo} sizes="aspect-[16/9]" className="mt-5" />
            </li>
          ))}
        </ul>
      </Row>

      {/* 5 · Beliefs / outlook: 3–4 cards */}
      <Row id="beliefs" index={5} heading={h.beliefs}>
        <ol className={`m-0 grid list-none grid-cols-1 border-l border-t ${RULE} p-0 md:grid-cols-2`}>
          {page.beliefs.map((b, i) => (
            <li key={i} className={`flex min-h-[176px] flex-col border-b border-r ${RULE} p-5 md:p-6`}>
              <p aria-hidden="true" className={`${LABEL} m-0`}>{pad2(i + 1)}</p>
              <h3 className="m-0 mt-6 text-[20px] font-medium leading-[1.25] tracking-[-0.01em]">
                <Txt value={b.title} />
              </h3>
              <p className="m-0 mt-2 text-[16px] leading-[1.5] text-[var(--sg-ink)]/80">
                <Txt value={b.body} />
              </p>
            </li>
          ))}
        </ol>
      </Row>

      {/* 6 · What's next */}
      <Row id="next" index={6} heading={h.next}>
        <FactList
          rows={[
            { key: "near", label: L.nearTerm, value: <Txt value={page.next.nearTerm} /> },
            { key: "long", label: L.longTerm, value: <Txt value={page.next.longTerm} /> },
          ]}
        />
      </Row>

      {/* 7 · Links */}
      <Row id="links" index={7} heading={h.links}>
        <LinkList links={page.links} />
      </Row>
    </PageBody>
  )
}
