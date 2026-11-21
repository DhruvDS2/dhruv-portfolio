# 0002: Hand-written canvas engine for the skyline

**Status:** superseded by 0004 for the hero (2026-11-20) · originally accepted 2026-11-17

**Options considered.** (a) a looping video, (b) a WebGL shader, (c) a 2D canvas
renderer with pre-rendered layers.

**Decision.** (c). It's crisp at any size, tiny to ship (no media), themeable live
(day↔night crossfade tied to site theme), easy to extend with new landmarks in
plain JS, and fast enough (about 4ms/frame) because static layers are drawn once.

**Consequences.** It's custom code to own. It's documented in ARCHITECTURE §4 and LEARN §4.
