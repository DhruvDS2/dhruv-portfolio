# Platform textures (lane R3)

Built by `scripts/data/platform-textures.mjs` from ambientCG 1K-JPG downloads (converted to webp with sharp).
Licence: **CC0 1.0 Universal** (public domain), every asset: https://ambientcg.com (licence: https://docs.ambientcg.com/license/).
Asset pages: [Tiles010](https://ambientcg.com/view?id=Tiles010), [Concrete047A](https://ambientcg.com/view?id=Concrete047A), [Gravel024](https://ambientcg.com/view?id=Gravel024), [PaintedMetal006](https://ambientcg.com/view?id=PaintedMetal006).

| File | ambientCG asset | Map | Size | Bytes |
|---|---|---|---|---|
| tile_color.webp | Tiles010 | Color | 1024² | 19 KB |
| tile_normal.webp | Tiles010 | NormalGL | 1024² | 32 KB |
| tile_rough.webp | Tiles010 | Roughness | 512² | 21 KB |
| concrete_color.webp | Concrete047A | Color | 1024² | 249 KB |
| concrete_normal.webp | Concrete047A | NormalGL | 512² | 20 KB |
| concrete_rough.webp | Concrete047A | Roughness | 512² | 14 KB |
| ballast_color.webp | Gravel024 | Color | 1024² | 150 KB |
| ballast_normal.webp | Gravel024 | NormalGL | 1024² | 414 KB |
| ballast_rough.webp | Gravel024 | Roughness | 512² | 21 KB |
| steel_normal.webp | PaintedMetal006 | NormalGL | 512² | 44 KB |
| steel_rough.webp | PaintedMetal006 | Roughness | 512² | 50 KB |

Font: `inter-tight-700.woff` (28 KB), Inter Tight Bold latin, copied from npm `@fontsource/inter-tight@5.3.0`
(`files/inter-tight-latin-700-normal.woff`); SIL Open Font License 1.1, `OFL-inter-tight.txt` (the package's LICENSE).
Used by troika for the station signs (a font URL keeps troika off its CDN fallback).

Total: 1.09 MB (lane budget 6 MB of ASSET_BUDGET.texturesMB).
