import { Fragment } from "react"
import { NoticeBadge } from "@dhruv/ui"
import { profile } from "@/content/site"

// Hero copy column (CITY-BUILD.md F1, DESIGN.md §3/§6, sizes from docs/reference/preview.html).
// All copy comes from content/site.ts (RULES 13). Server-rendered, so it is there without WebGL.
// Desktop: left 80px, top ~30%, 420px wide (the left fade is the page's .sg-hero-fade).
// Phones (<768px): the top nav is gone (S5's bottom sheet replaces it), so the copy sits 24px
// (+ the safe area) from the top, and the fade behind it is the copy's own `.sg-hero-copy__fade`:
// it runs from the top of the screen to just under the copy's real height, so every pixel the
// copy doesn't use shows the map (s5-to-i §3.2, part 6). The fade carries `data-city-keepout`:
// the map's labels measure its bottom edge and stay below it (packages/city scene/labels/keepout.ts).
export function HeroCopy() {
  const [first, ...rest] = profile.name.split(" ")
  return (
    <div className="sg-hero-copy pointer-events-none absolute inset-x-4 top-[var(--hero-copy-top)] z-[2] md:inset-x-auto md:left-20 md:top-[max(6.5rem,30%)] md:w-[420px]">
      <div className="sg-hero-copy__fade" aria-hidden="true" data-city-keepout="" />
      <NoticeBadge>{profile.badge}</NoticeBadge>

      <h1 className="m-0 mt-3.5 text-[clamp(52px,16.4vw,100px)] font-bold leading-[0.92] tracking-[-0.045em] text-[var(--sg-ink)] md:mt-[22px] md:text-[100px]">
        <span className="block">{first}</span>
        {rest.length > 0 && <span className="block">{rest.join(" ")}</span>}
      </h1>

      <p className="m-0 mt-3.5 text-[15px] font-bold leading-snug text-[var(--sg-ink)] md:mt-[22px] md:text-[17px]">
        {profile.roles.map((role, i) => (
          <Fragment key={role}>
            {i > 0 && (
              <>
                <span aria-hidden="true" className="font-normal text-[var(--sg-ink-2)]"> → </span>
                <span className="sr-only">, </span>
              </>
            )}
            {role}
          </Fragment>
        ))}
      </p>

      <p className="m-0 mt-2.5 text-[17px] leading-[1.38] text-[var(--sg-ink)] md:mt-4 md:text-[22px]">
        {profile.tagline}
      </p>

      <p className="m-0 mt-2 text-[14px] leading-snug text-[var(--sg-ink-2)] md:mt-3.5">
        {profile.smallLine}
      </p>
    </div>
  )
}
