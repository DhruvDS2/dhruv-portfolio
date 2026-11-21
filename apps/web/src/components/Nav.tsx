const SECTIONS = [
  { bullet: "A", label: "About",      color: "#FCCC0A", textColor: "#000000", href: "/#about" },
  { bullet: "P", label: "Projects",   color: "#00933C", textColor: "#FFFFFF", href: "/#projects" },
  { bullet: "E", label: "Experience", color: "#0039A6", textColor: "#FFFFFF", href: "/#experience" },
  { bullet: "T", label: "Travel",     color: "#FF6319", textColor: "#FFFFFF", href: "/#travel" },
  { bullet: "I", label: "Interests",  color: "#EE352E", textColor: "#FFFFFF", href: "/#interests" },
  { bullet: "S", label: "Say hi",     color: "#808183", textColor: "#FFFFFF", href: "/#sayhi" },
] as const

export function Nav() {
  return (
    <nav
      className="fixed top-0 left-0 right-0 z-50 flex items-center gap-6 px-8 h-14"
      style={{ background: "#000000", borderBottom: "1px solid rgba(255,255,255,0.12)" }}
      aria-label="Section navigation"
    >
      {SECTIONS.map((s) => (
        <a
          key={s.bullet}
          href={s.href}
          className="flex items-center gap-2 text-sm font-mono no-underline hover:opacity-80 transition-opacity"
          style={{ color: "#EDEDED" }}
        >
          <span
            className="inline-flex items-center justify-center w-6 h-6 rounded-full text-xs font-bold leading-none"
            style={{ background: s.color, color: s.textColor }}
            aria-hidden="true"
          >
            {s.bullet}
          </span>
          <span>{s.label}</span>
        </a>
      ))}
    </nav>
  )
}
