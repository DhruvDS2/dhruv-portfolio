export interface Link { label: string; href: string }

export interface Place {
  slug: string;
  city: string;          // display name, lowercase reads nicely in the serif italic
  years: string;
  blurb: string;
  photo?: string;        // /public path, e.g. "/photos/austin.jpg"
  caption?: string;
  stamp: { lines: string[]; color: "red" | "blue" | "green"; shape: "rect" | "round" };
  hobbies?: string[];
  current?: boolean;
  /** Map position. Leave undefined until known; the pin is hidden without it. */
  lat?: number;
  lon?: number;
  /** Best thing eaten / favorite spot there: shown on the map card and the food passport. */
  food?: string;
  spot?: string;
}

export interface Visit {
  city: string;
  country: string;
  lat?: number;
  lon?: number;
  year?: string;
  note?: string;
  food?: string;
  photo?: string;
}

export interface Experience {
  kind: "industry" | "research";
  org: string;
  role: string;
  start: string;
  end: string;           // "Present" for current roles
  metric: string;
  metricLabel: string;
  summary: string;
  current?: boolean;
}

export type ProjectStatus = "shipped" | "building" | "planned";

export type ProjectCategory =
  | "agents"
  | "ml-research"
  | "infra"
  | "product"
  | "graphics"
  | "hackathon";

export interface Project {
  slug: string;
  name: string;
  tagline: string;       // one line, shown on cards
  year: string;
  /** "YYYY-MM" — determines station order on the Brooklyn subway lines. */
  date?: string;
  category?: ProjectCategory;
  status: ProjectStatus;
  featured?: "light" | "dark";  // featured style on the home page
  route?: [string, string];     // "FAX" → "ORDER" — the one-line transformation
  stats: { value: string; label: string }[];
  stack: string[];
  links: Link[];
  media?: { src: string; alt: string };
  /** Case-study body, rendered on /projects/[slug]. Keep every number true. */
  sections: { heading: string; body: string[] }[];
}
