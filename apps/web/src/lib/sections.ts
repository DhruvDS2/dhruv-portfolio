export const SECTIONS = [
  { id: "about",      label: "About",      sub: "Manhattan",     bullet: "A", accent: "#FCCC0A", href: "/#about" },
  { id: "projects",   label: "Projects",   sub: "Brooklyn",      bullet: "P", accent: "#00933C", href: "/#projects" },
  { id: "experience", label: "Experience", sub: "The Bronx",     bullet: "E", accent: "#0039A6", href: "/#experience" },
  { id: "travel",     label: "Travel",     sub: "Queens",        bullet: "T", accent: "#FF6319", href: "/#travel" },
  { id: "interests",  label: "Interests",  sub: "Staten Island", bullet: "I", accent: "#EE352E", href: "/#interests" },
  { id: "sayhi",      label: "Say hi",     sub: "Last stop",     bullet: "S", accent: "#808183", href: "/#sayhi" },
] as const

export type SectionId = (typeof SECTIONS)[number]["id"]
