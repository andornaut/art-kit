# Test fixtures

## Frozen references

These fixtures are frozen reference outputs. Their generators are not in this tree; tag v0.13.0 holds them. Change a fixture only together with a deliberate contract change, and record the new reference's source.

| Fixture | Contents | Generator in v0.13.0 |
| --- | --- | --- |
| `draw.json` | Pillow 13.0.0 `ImageDraw.Draw(image)` RGBA results for every `draw` operation; generator cases for `rounded_rectangle` and `line` with `joint="curve"` are omitted, and the `equivalence` summary counts the generator's full case set | `node/tests/draw_fixtures.py` |
| `raster/pillow.json` | Pillow 13.0.0 RGBA results for the `raster` operations, including partial alpha; generator cases for operations the package does not provide, including channel table mapping and plane-masked pastes, are omitted | `tests/raster_reference.py` |
| `gif-ico/pillow.json` | GIF and ICO inputs with Pillow 13.0.0 decodes of its own saves; generator cases with `disposal=2` are omitted | `tests/gif_ico_reference.py` |
| `bmfont-packed.json` | Glyph inputs with art_kit v0.10.0 `fonts.pack` and `bmfont_xml` outputs (cases without antialiasing also match v0.5.0); its Liberation Sans cases are rasterized from the fonts below | `node/tests/bmfont_fixtures.py` |

## Smooth filters and inverse Oklab

`raster/filters.json` contains 14 synthetic RGBA reference cases from Ada the Navigator revision `e0673c7eb3c0dddf64eeca081fd9d982bd333a91`, `art/tools/paint.ts` blob `36fe6e77b036cfb7d67c12b91f8350a4a151eb9f`, run with Node 24.22.2. The original resize and full-image blur helpers produced the references independently of art-kit. Cases cover identity, up/down/anisotropic resizing, transparent and faint alpha, repeated edges and fractional sigma. The positive-subnormal-sigma test checks the shared mathematical contract separately, without claiming baseline parity for that invalid intermediate calculation.

`colour-inverse.test.mjs` freezes synthetic vectors against Ada's same-revision `art/tools/oklab.ts` blob `e591b615d25be3ac5bd2ae2e6e226eff088c8f99` and Archie's `art/tools/pixel.ts` at `54c911ea80627f95c9c568f68ec25f5c227334a4`. It covers clipping/rejection, transfer branches and public Oklab inputs whose exact byte half-ties distinguish half-even from half-up. No consumer palette constants or art assets are included.

## Bitmap text composition

`bitmap-font.json` contains four full-RGBA synthetic references frozen from Chibi revision `55e0a3de72068bca5c46ba8d5b20d3b03aaf713f`, `art/tools/previewText.ts` blob `2a0afcb77a78e515f389e17c064860cb7980a5d2`. The pinned attribute-reader and drawLabel bodies ran with injected synthetic font, tint and line spacing, using the existing raster compositor independently of the new bitmapFont module. Cases preserve original-code fallback kerning, absent fallback skipping, literal line breaks, supplementary Unicode, signed metrics and origins, overlap, partial alpha and clipping. No game assets, font files or palette constants were copied into these references.

## Font pipelines and Skia composition

`fonts/` holds the atlas PNG and BMFont XML of each game's font pipeline over the fonts below, produced with Skia: `archie-*` by art-kit 0.16.0's `fonts.buildBitmapFont` and `chibi-*` by the test's own pipeline under `skia-canvas@4.0.2`, whose hinted, antialiased pixels differ from 4.0.1 at small sizes. `chibi-*` reproduce `chibis-way-home` `art/tools/fonts.ts` (antialiased, hinted, all-pair kerning, glyphs cropped to their ink with a 2 px bleed and whitened, packed layout) and `archie-*` reproduce `archies-dog-walks` `art/tools/fonts.ts` (binary, unhinted, glyphs trimmed with `opaqueRect`, padded layout). The PNGs are encoded with deflate level 9, strategy 3 and adaptive filtering; the tests compare their decoded RGBA and the XML. The contact sheet digests in `raster.test.mjs` are the RGBA of art-kit 0.16.0's Skia `frames.renderContactSheet` for the same sprites.

## Aseprite exports

`sprite-sheet/` holds Aseprite 1.2.30 (the 1.2.30-1 amd64 package, x86-64 with SSE4.2 and PCLMUL) `aseprite -b --sheet --data --format json-hash --list-tags` exports, with `--list-slices` and `--sheet-columns` where a case sets margins or columns. `cases.json` lists each case's key, `meta.image` and options. `generated` cases also hold their input tags: frames are rows of palette indices, `.` for clear; they were exported through Aseprite by the `aseprite.export` helper in tag v0.15.0 and cover single frames, partial and wide column layouts, slices, empty frames, escaped tag names, duration truncation and clamping, and streams that slide the deflate window. The `archies-dog-walks` and `chibis-way-home` cases are those games' committed exports (`public/art/sprites/<key>.png` and `.json`); their inputs are read back from the sheet and data, and `archie-tour-group` spans two IDAT chunks.

## Fonts

Liberation Sans Regular and Bold match the files in [Ubuntu 24.04 LTS's `fonts-liberation` package, version `1:2.1.5-3`](https://packages.ubuntu.com/noble/fonts-liberation). The upstream release is [Liberation Fonts 2.1.5](https://github.com/liberationfonts/liberation-fonts/releases/tag/2.1.5).

These test-only fonts retain the SIL Open Font License 1.1 in LICENSE.txt. They are not helper-code MIT assets. Release payloads include compiled Node dist only, excluding this directory.

SHA256:

```text
4659bc0c58c5028dd488ec928d41d9265db43d9b669fc14ca8b0832daca7b144  LiberationSans-Regular.ttf
3973aa5054fb467dd5627245d3dc82e37bf16fe075756156a570455871351582  LiberationSans-Bold.ttf
```

`tiny5/` holds the variable Tiny5 font used by the font and WOFF2 tests, with its SIL Open Font License 1.1 in `tiny5/OFL.txt` and its source and checksums in `tiny5/SOURCE.txt`.
