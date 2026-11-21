# 0003: `<html data-theme>` is the single source of truth for theme

**Status:** accepted · 2026-11-17

**Decision.** No React context. An inline head script sets `data-theme` before
paint; `setTheme` writes it and localStorage; `useTheme` subscribes with a
MutationObserver; CSS tokens switch on the attribute.

**Why.** No flash on load, server components stay server components, and any
client island (the skyline) can subscribe independently.
