# Lane S5 (phone) → Lane I (orchestrator, routes to F / S1–S4)

Lane S5 owns `packages/city/src/scene/CameraRig.tsx`, `packages/city/src/hooks/useTouch*.ts` and `apps/web/src/components/phone/*`. Everything below is outside those files. Nothing here blocks the merge: every item has a working local stand-in.

## 1. `FRAMING.phoneSheetPx = 72` (frozen constants)
- **File(s):** `packages/city/src/constants.ts`
- **Change:** add `phoneSheetPx: 72, // collapsed phone bottom sheet; the phone framing keeps this room at the bottom` to `FRAMING`. Then swap the two local copies for it: `PHONE_SHEET_PX` in `scene/CameraRig.tsx` and `SHEET_PX` in `apps/web/src/components/phone/navigation.ts`.
- **Why:** the camera (package) and the sheet (app) must agree on the sheet's height. It's a new value, not a fork of a frozen one.
- **Blocking?** No. Both copies are 72 and point to this handoff.

## 2. Mount the phone nav and retire the top nav on phones (Lane F)
- **File(s):** `apps/web/src/app/layout.tsx`, `apps/web/src/components/Nav.tsx`
- **Change:**
  1. `layout.tsx`: `<body …>{children}<PhoneNav /></body>` (`import { PhoneNav } from "@/components/phone"`). Mount it **after** `{children}`: its in-flow spacer (72px + safe area) keeps the end of every page clear of the fixed sheet.
  2. `Nav.tsx`: add `max-md:hidden` to the `SignageBand` className. The sheet replaces the top nav under 768px (decisions.md #9).
  3. `layout.tsx` `viewport`: add `viewportFit: "cover"` so `env(safe-area-inset-bottom)` is non-zero on iPhones (the sheet and the "Next stop" strip pad with it).
- **Why:** PhoneNav is only a component until it is mounted, and two navs on a phone is wrong.
- **Blocking?** No. S5's strips (`docs/screens/s5/`, rerun with `node docs/screens/s5/strips.mjs` against a dev server on :3607) used edits 1 and 2, plus a stub `app/[section]/page.tsx` standing in for S3's shell, as an uncommitted scaffold.

## 3. Phone hero around the portrait map (Lane F)
- **File(s):** `apps/web/src/components/hero/CityHero.tsx`, `apps/web/src/components/hero/HeroCopy.tsx`, `packages/ui/src/styles.css` (`.sg-hero-fade`), optionally `FRAMING.mobileCopyFrac`
- **Change:**
  1. RESET VIEW chip: on phones it sits at `bottom-6`, under the sheet. Lift it above the sheet, e.g. `max-md:bottom-[calc(72px+12px+env(safe-area-inset-bottom,0px))]`.
  2. With the top nav gone, `HeroCopy`'s `top-[84px]` can move up (~24px + safe area), and the copy fade (top 45%, `--copy-frac`) can shrink to the copy's real height. The phone framing now fits the whole island (Inwood → Battery) into the phone's height, so Midtown sits just under the copy and the Upper West / East Side zones (Interests, Life) are behind it. Every pixel the copy gives back shows more of the island. `LandmarkLabels` hides labels in the same top `mobileCopyFrac`, so change both together if the fraction changes.
- **Why:** "portrait framing of Manhattan" (TRANSITIONS-RUN §B). The camera side is done; the copy column is Lane F's.
- **Blocking?** No.

## 4. Page shell: swipe-back on the band, canvas out of the way (Lane S3)
- **File(s):** `apps/web/src/app/(sections)/layout.tsx` (S3)
- **Change:**
  ```tsx
  import { useSwipeBack } from "@/components/phone"
  const band = useRef<HTMLDivElement>(null)
  useSwipeBack(band, { onProgress: p => { /* optional feedback, 0..1 */ } })
  ```
  The hook goes back (history, or `/` after a deep link) on a one-finger pull down of ≥ 72px (or a flick of ≥ 36px) that starts while the page is scrolled to the top. Anywhere else it leaves the touch alone, so page scroll is never taken. It never styles the band (GSAP owns its transform); use `onProgress` for feedback. Band height on phones is `TRANSITION.bandVhPhone` (30).
- **Canvas:** when the canvas sits fixed behind pages, keep it under the page shell (or give its wrapper `pointer-events: none`) while a page is open. PhoneNav already sets `<html data-city-gestures="off">` on every route except `/`, which turns the canvas's touch gestures off and its `touch-action` back to `auto`.
- **Blocking?** No.

## 5. Ride / dive on phones (Lanes S1, S2, S4, once the ride exists)
- **Dive origin:** a chip (collapsed or expanded) fires `window` event `city:dive-origin` with `{ id, rect: ScreenRect, radiusPx: 20 }` (`TRANSITION.phoneDiveRadiusPx`) before it navigates. S2/S4: on phones, grow the clip from that rect with that radius. For a tap on the map itself, use `getLabelRect(id)` with the same radius.
- **Next stop:** `<PhoneNav nextStop={id} />` shows the single "Next stop" strip above the sheet (`NextStopStrip` is exported too). Nothing sets it yet. S4 can pass it from the travel state, or turn it into a store/event if the root layout can't re-render PhoneNav.
- **Ride length:** `TRANSITION.phoneRideScale` (0.7) is S4's.
- **Blocking?** No (decision 10: no ride yet).

## 6. Log the details.so references (docs/INSPIRATION.md)
S5 didn't edit INSPIRATION.md (S2 appends there in parallel). Please add under "Used in the build":

| Site | Category | What we took | Where in the code |
|---|---|---|---|
| [Stas Bondar](https://www.details.so/inspo/stabondar-k6rj2y) | Navigation | One nav with two states, compact ↔ expanded, the same items in both. Left out: red type, pills over a gridded page | `components/phone/index.tsx` (collapsed chip row ↔ expanded station list) |
| [Pacôme Pertant](https://www.details.so/inspo/pacomepertant-e8d395) | Navigation | The menu opens over a dimmed live scene, never replacing it. Left out: white panel, oversized type, social buttons | `components/phone/index.tsx` (backdrop over the map while the sheet is open) |

The sheet itself is the signage band (DESIGN.md §4, `.sg-band`) turned upside down: black bar, white rule near its top, route bullets.
