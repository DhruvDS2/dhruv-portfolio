"use client"
import { UI_COPY } from "@/content/site"
import { chooseTheme, useTheme } from "@/lib/theme"

// The light/dark toggle (city final run, decision 7; lane C5). One toggle button whose name never
// changes ("Light mode") and whose state is aria-pressed (pressed = light), so a screen reader hears
// "Light mode, toggle button, not pressed". Signage style: a route-bullet-sized half-filled disc in
// the ink colour, no colour of its own (DESIGN.md §1). The disc turns over with the theme from the
// <html data-theme> attribute in CSS (packages/ui styles.css .sg-theme), so it is right before
// hydration too. Without JS it is an inert type="button": a no-op, nothing else changes.
//
//   variant "icon"  the desktop signage band: the disc alone (the name is its aria-label).
//   variant "row"   the phone sheet: the disc and the visible label, a 48px row.
//
// details.so: Maria Vasilyeva (mono ON/OFF switches set quietly at the edge of the page: a control
// that states its state, not a decorative pill switch). Logged in docs/handoffs/c5-to-i.md.
export function ThemeToggle({ variant = "icon", className = "" }: { variant?: "icon" | "row"; className?: string }) {
  const light = useTheme() === "light"
  const label = UI_COPY.themeLight
  return (
    <button
      type="button"
      data-theme-toggle=""
      aria-pressed={light}
      aria-label={variant === "icon" ? label : undefined}
      title={variant === "icon" ? label : undefined}
      onClick={() => chooseTheme(light ? "dark" : "light")}
      className={`sg-theme ${variant === "row" ? "sg-theme--row" : ""} ${className}`}
    >
      <svg className="sg-theme__glyph" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
        <circle cx="8" cy="8" r="6.75" fill="none" stroke="currentColor" strokeWidth="1.5" />
        <path d="M8 1.25a6.75 6.75 0 0 1 0 13.5z" fill="currentColor" />
      </svg>
      {variant === "row" && <span className="sg-theme__label">{label}</span>}
    </button>
  )
}
