// About-page globe mount. OWNED BY THE GLOBE LANES (docs/GLOBE-RUN.md). Contract (frozen):
//   <AboutGlobe stops={…} activeId={…} onActiveChange={…} />
// - stops: the 10 cities in order (content/site.ts `places`), last one = "now"
// - chapter sync: the About page renders each chapter with id `chapter-<stop.id>`; the globe
//   scrolls to it on click, and calls onActiveChange when a chapter becomes active.
// Until the globe lands, this stub renders the stop strip as plain HTML (works with no WebGL).
export interface GlobeStop { id: string; name: string; lat: number; lon: number; now?: boolean }

export function AboutGlobe({ stops, activeId }: { stops: GlobeStop[]; activeId?: string; onActiveChange?: (id: string) => void }) {
  return (
    <ol aria-label="Cities I've lived in, in order" data-globe-stub>
      {stops.map((s, i) => (
        <li key={s.id} aria-current={s.id === activeId ? "step" : undefined}>
          <a href={`#chapter-${s.id}`}>{i + 1}. {s.name}{s.now ? " (now)" : ""}</a>
        </li>
      ))}
    </ol>
  )
}
