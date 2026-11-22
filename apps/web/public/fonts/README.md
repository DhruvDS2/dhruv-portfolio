# Self-hosted fonts for the 3D city

`JetBrainsMono-Medium.ttf` is the font for the landmark labels in the city canvas
(`packages/city/src/scene/labels/config.ts`, `LABEL_STYLE.fontUrl`). drei `<Text>` (troika)
needs a .ttf/.otf/.woff URL; without one it would fetch a font from a CDN at runtime, which
the site doesn't allow.

| File | Source | Licence |
|---|---|---|
| `JetBrainsMono-Medium.ttf` (114,920 B) | npm `@expo-google-fonts/jetbrains-mono@0.4.1`, `500Medium/JetBrainsMono_500Medium.ttf` (the Google Fonts static build, family version v24, last modified 2025-09-11) | SIL Open Font License 1.1, `OFL.txt` (the package's `LICENSE_FONT`, copied unchanged) |

- sha256: `23d57b8a635d023c3717a9c7ac1721199d0f8c6fe4b06d4d5ba3af2170fcbaa2`
- Copyright 2020 The JetBrains Mono Project Authors (https://github.com/JetBrains/JetBrainsMono).
- Obtained with `npm pack @expo-google-fonts/jetbrains-mono@0.4.1` on 2026-11-21. It is not a
  dependency in any package.json; only this one file was copied. The npm package's own code is
  MIT (Expo); the font is OFL-1.1.
- Metrics used by the label layout: 1000 units/em, every glyph advances 600 (0.6 em), cap
  height 730.
