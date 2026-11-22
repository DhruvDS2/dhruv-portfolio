/**
 * TEMPORARY page model for /interests (Lane PB). Mirrors Lane H's InterestsPage in
 * content/pages.ts (not on `next` yet); see ../projects/model.ts for the rebase note.
 * Delete on rebase and import { interestsPage } from "@/content/pages".
 *
 * Today's content has no interest summaries, hiking facts or NYC spot coordinates, so almost
 * everything here is "[PLACEHOLDER]" (docs/CONTENT.md ❓). Nothing is invented.
 */
import { basketball, now, nycGuide, shelf, topFive } from "@/content/personal"
import { ph, phList, PH_PHOTO, PLACEHOLDER, type Fact, type ListItem, type PageHead, type Photo } from "../projects/model"

export interface InterestTile {
  id: "basketball" | "hiking" | "music" | "shows"
  title: string
  summary: string
  photo: Photo
  facts: Fact[]
  list: ListItem[]
}
export interface NycSpot {
  id: string
  name: string
  /** Which kind of spot (best slice, best view…). */
  kind: string
  note: string
  /** Map position for the deep link into the 3D map. null until known. */
  coords: { lat: number; lon: number } | null
}
export interface InterestsPage {
  head: PageHead
  headings: { tiles: string; nycLine: string }
  tiles: InterestTile[]
  nycLine: { name: string; intro: string; stops: NycSpot[] }
}

const shows: ListItem[] = shelf.filter((s) => s.kind === "show").map((s) => ({ title: ph(s.title), note: ph(s.takeaway) }))

export const interestsPage: InterestsPage = {
  head: { id: "interests", title: "Interests", station: "79 St" },
  headings: { tiles: "Off the clock", nycLine: "My NYC line" },
  tiles: [
    {
      id: "basketball",
      title: "Basketball",
      summary: PLACEHOLDER,
      photo: { ...PH_PHOTO },
      facts: [
        { label: "Favorite player", value: ph(basketball.favoritePlayer.name) },
        { label: "Favorite team", value: ph(basketball.favoriteTeam) },
        { label: "I play", value: ph(basketball.me.position) },
        { label: "Home court", value: ph(basketball.me.homeCourt) },
      ],
      list: basketball.mixtape.map((m) => ({ title: ph(m.title), by: ph(m.year), note: ph(m.why) })),
    },
    {
      id: "hiking",
      title: "Hiking",
      summary: PLACEHOLDER,
      photo: { ...PH_PHOTO },
      facts: [
        { label: "Favorite trail", value: PLACEHOLDER },
        { label: "Best hike", value: PLACEHOLDER },
      ],
      list: [],
    },
    {
      id: "music",
      title: "Music",
      summary: PLACEHOLDER,
      photo: { ...PH_PHOTO },
      facts: [{ label: "Listening now", value: phList(now.listening).join(", ") }],
      list: topFive.map((t) => ({ title: ph(t.title), by: ph(t.artist) })),
    },
    {
      id: "shows",
      title: "Shows",
      summary: PLACEHOLDER,
      photo: { ...PH_PHOTO },
      facts: [],
      list: shows.length ? shows : [{ title: PLACEHOLDER }],
    },
  ],
  nycLine: {
    name: "My NYC line",
    intro: PLACEHOLDER,
    // personal.ts nycGuide: four kinds of spot, two stops each, every spot still "[SPOT]".
    stops: nycGuide.flatMap((g) =>
      g.stops.map((s, i) => ({ id: `${g.line.toLowerCase()}-${i + 1}`, name: ph(s), kind: g.name, note: PLACEHOLDER, coords: null })),
    ),
  },
}
