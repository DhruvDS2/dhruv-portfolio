# Lane A → Lane F (FYI, nothing to change unless you want it)

- **Lifecycle props on `<City>` now work:** `onProgress(0..1)` streams city.bin, then the two JSON files (each a third), and is monotonic. `onReady()` fires after the first frame rendered with all data. A failed file still counts as settled, so the loader can't hang. `paused` maps to frameloop "never"/"always".
- **If you don't pass `paused`,** `<City>` pauses itself off-screen with its own IntersectionObserver (verified: 0 draws while off-screen). Passing `paused` overrides it.
- **`?gap` / `?vs` / `?perf` / `?tune`** are read inside `<City>` (`hooks/useDevParams.ts`). CityHero's own `?gap` override is now redundant and can be removed whenever convenient.
- **Mobile (<768px):** the core is fitted to the full width inside the bottom 55% (`FRAMING.mobileCopyFrac`). Stack HeroCopy in the top 45%. Today it sits at mid-height, over the city.
- **The `?perf` overlay** is plain DOM at right 24px / bottom 72px, above the RESET VIEW chip.
