# API reference

## Boundaries

The package ships TypeScript declarations and explicit leaf subpaths. Canonical art-kit APIs live under `build/*`: their supported purpose is asset development, including diagnostics used by tests. This category describes intended use, not platform portability. Current consumers need no in-game runtime or reusable testing API, so `runtime/*` and `test/*` are absent. Private fixtures and harnesses are not published. Import each explicitly, for example `@andornaut/art-kit/build/raster`.

| Subpath        | Owns                                                                                                                                      | Client supplies                                                          |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| `atlasBuild`   | Atlas page drawing and encoded page assembly                                                                                              | Read, decode and encode functions, blits, extrusion and metadata         |
| `atlasLayout`  | Shelf packing and candidate selection                                                                                                     | Items, order comparator, candidate widths and size limits                |
| `build`        | Sequential game art builds in dependency order, set table self-checks, snapshot and output ownership checks, Node process steps and a CLI | Named build steps, their needs, the module directory and the check paths |
| `colour`       | Six-digit hex RGB both ways, sRGB transfer, relative luminance, WCAG contrast, sRGB to/from Oklab and OKLCH                               | Resolved hex colours and colour triples                                  |
| `draw`         | Pillow 13.0.0-exact shape drawing into RGBA buffers                                                                                       | Colours, points, bounds, widths and the target image                     |
| `fonts`        | Skia glyph rasterization, line metrics and pair kerning                                                                                   | Font path, size, characters, antialiasing, hinting and kerning           |
| `fontCoverage` | Unicode cmap coverage of font bytes without Skia or file access                                                                           | TrueType or OpenType bytes                                               |
| `gif`          | Animated GIF encoding with exact palettes and binary alpha                                                                                | Frames, durations and loop                                               |
| `bitmapFont`   | Single-page BMFont XML reading, text measurement and tinted RGBA composition without Skia                                                 | XML, decoded atlas, text, missing-glyph/spacing policy, tint and target  |
| `glyphAtlas`   | BMFont atlas packing and XML for supplied RGBA glyphs                                                                                     | Glyph images, offsets, advances and font metrics                         |
| `grid`         | Pixel-frame drawing, outlines, opaque extents and mirroring                                                                               | Palette, colour names and edge colour rule                               |
| `ico`          | ICO encoding with PNG entries                                                                                                             | One pre-sized RGBA image per entry                                       |
| `indexedPng`   | Indexed PNG encoding                                                                                                                      | RGBA image and compression options                                       |
| `png`          | PNG decoding to RGBA, and RGBA and opaque RGB PNG encoding                                                                                | Encoded bytes, or an RGBA image and compression options                  |
| `raster`       | RGBA operations, Float32 smooth filters, frame rendering and reading, sheets and contact sheets                                           | Images, planes, colours, frames, colour resolver and geometry            |
| `rgbaImage`    | RGBA allocation, alpha bounds and extruded blitting                                                                                       | Image dimensions, pixels, rectangles and bounds                          |
| `spriteSheet`  | Sprite sheet PNG with Aseprite 1.2.30 decoded pixels and exact json-hash text                                                             | Key, image name, tags, optional columns and slice margins, paths         |
| `webp`         | Lossless and lossy WebP encoding, and decoding                                                                                            | RGBA images                                                              |
| `woff2`        | WOFF2 encoding and optional text-driven subsetting                                                                                        | TrueType bytes, strings and optional font names                          |
| `compareRgba`  | Raw RGBA comparison for asset development                                                                                                 | Decoded images                                                           |

Geometry and image types are local structural types; the package has no `game-kit` dependency. Clients own palettes and ramps, sprite definitions, font files and glyph policy, camera and depth geometry, manifests, tile sizes, frame tags, grouping, ordering, paths, filenames and Vite asset emission. No module imports a game. Only the `build` runner reads the working directory: relative check paths resolve against it, and the receipt commands take it as the checkout root. Options and context come before the subject. Validation errors read `<subject> must <constraint>`, such as `Columns must be a positive safe integer`, naming the argument, option or input; an identifying key, such as a frame index, font label, set name or cycle path, may lead the subject, and ranges are inclusive `min..max`. libwebp and HarfBuzz failures throw `Error` naming the engine. The `build` runner keeps its command-line and process messages: `unknown option <option>`, `--check must be the first argument`, `--check needs check paths`, `validation needs check paths`, `exit <status>`, `signal <name>`, `<set> build failed: <cause>` and the `CheckError` summary. Committed-art validation messages are also exempt: they report evidence, declarations and regeneration state and name the next step where there is one, such as `Art validation is stale; use --regenerate` or `Missing declared art input <path>`. Only `fonts` needs Skia; every other subpath is canvas-free. Numerical transforms use the rounding and intermediate precision specified below.

See [API entry points](api-entry-points.md) for import dependencies and the shared kit namespace rules.
See the [build runner reference](build-runner.md) for the build API, command line and check modes.

## Pixel frames and images

A `Frame` is rows of hex colours (opaque) or `null` (clear). An `RgbaImage` is `{ data, width, height }` with straight (non-premultiplied) RGBA bytes; an opaque (RGB) image has alpha 255. `rgbaImage` also exports the `Point` (`{ x, y }`) and `Rect` (`{ x, y, width, height }`) types its functions take. A `Tag` is `[name, frames, milliseconds]`, with one duration for every frame or one each.

```ts
import { Grid } from "@andornaut/art-kit/build/grid";
import { frameToRgba } from "@andornaut/art-kit/build/raster";

const grid = new Grid({ fill: "ffffff" }, 16, 16, { edge: () => "000000" });
grid.ell(8, 8, 4, 4, "fill");
const image = frameToRgba(grid.palette, grid.outlined());
```

| Export                                                                  | Contract                                                                                                                                                                |
| ----------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `grid.Grid`                                                             | Draws palette names or hex colours into `px`; `outlined()` adds an edge-rule outline. `px`, `w`, `h`, `edge` and `close` are mutable; subclassable                      |
| `grid.opaqueRows(frames)`, `opaqueCols(frames)`                         | First and last rows or columns holding colour across the frames, or `null` when all are clear                                                                           |
| `grid.flipped(frame)`                                                   | The frame mirrored left to right                                                                                                                                        |
| `raster.frameToRgba(context, frame)`                                    | Resolves through a palette (unlisted names are hex) or a `resolveRgb` callback; `null` is (0,0,0,0)                                                                     |
| `raster.rgbaToFrame({ rect }, source)`                                  | The inverse of `frameToRgba` over `rect` (default the whole image): alpha 0 is `null`, alpha 255 its RGB as `colour.hex` formats it; partial alpha throws               |
| `raster.composeSheet({ columns, cellWidth, cellHeight }, images)`       | Row-order cells, RGBA copied exactly and clipped to each cell; unused cells are clear                                                                                   |
| `raster.composeContactSheet(options, sprites, grounds)`                 | Opaque preview, one row per sprite and ground; `cellSize` is `"largest-frame"` or `"row-first-frame"`                                                                   |
| `raster.fill`, `paste`, `composite`                                     | Mutate the target: replace or coverage-blend a rect through an optional plane, replace or blend a source by its own alpha (`mask: "alpha"`), straight-alpha source-over |
| `raster.filledImage`, `crop`, `resizeNearest`, `rotateNearest`          | New images; crop zero-fills outside the source, resampling copies RGBA exactly including RGB under clear alpha                                                          |
| `raster.flippedImage(source)`                                           | New image mirrored left to right, RGBA copied exactly including RGB under clear alpha                                                                                   |
| `raster.clone(source)`                                                  | Returns a new image with the same dimensions and a plain `Uint8Array` copy of the pixels                                                                                |
| `raster.resizeLanczos3(width, height, source)`                          | New image; positive safe-integer source/output dimensions; premultiplied encoded RGB, clipped normalized Lanczos-3 support and Float32 passes                           |
| `raster.gaussianBlur({ sigma }, source)`                                | New full-image straight-RGBA blur; finite positive sigma, repeated edges, Float32 passes; empty images stay empty                                                       |
| `raster.opaque`, `grayscale`, `channel`                                 | Alpha set to 255, ITU-R 601-2 luma plane, one channel plane                                                                                                             |
| `raster.planeToRgba(plane)`                                             | Opaque grey image of a plane such as `grayscale` returns: each byte `v` is (v, v, v, 255)                                                                               |
| `draw.point`, `line`, `polygon`, `ellipse`, `rectangle`, `arc`          | Pillow `ImageDraw.Draw(image)` output byte for byte, ink written without blending. `Bounds` corners are inclusive; arcs run clockwise from three o'clock                |
| `rgbaImage.blankImage(width, height)`                                   | A clear image                                                                                                                                                           |
| `rgbaImage.opaqueRect(within, image)`                                   | Alpha bounds inside `within`, or `undefined` when clear                                                                                                                 |
| `rgbaImage.blitExtruded({ from, extrude, at, bounds }, source, target)` | Copies `from` to `at` with `extrude` pixels of border repeating the edges of `bounds` (default `from`)                                                                  |
| `colour.rgb(hex)`                                                       | Bytes of exactly six hex digits without `#`; any other string throws                                                                                                    |
| `colour.hex(bytes)`                                                     | Six lowercase hex digits without `#`, the inverse of `rgb`; anything but an array of three integers in 0..255 throws                                                    |
| `colour.srgbToLinear`, `linearToSrgb`, `relativeLuminance`              | sRGB transfer and WCAG relative luminance in byte or unit range; see below                                                                                              |
| `colour.contrast`, `srgbToOklab`, `srgbToOklch`, `oklchToSrgb`          | WCAG contrast ratio and colour-space conversion; `oklchToSrgb` reduces chroma at fixed lightness and hue to reach the gamut                                             |
| `colour.oklabToSrgb({ gamut, rounding }, lab)`                          | Oklab to sRGB bytes under explicit gamut and rounding policies; see below                                                                                               |

`composeContactSheet` separates cells by `gap` frame pixels (default 4) and multiplies every pixel by `scale` (default 3).

`new Grid(palette, w, h, { edge })` makes a clear grid, 32 by 32 by default. Its drawing methods take a palette name, another string stored as given, or `null` to clear; `ell`, `blob`, `cel` and `tri` colour the pixels whose centres fall inside the shape.

| Method                                              | Contract                                                                                                                                                                                                                                        |
| --------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `p(x, y, colour)`                                   | Sets one pixel. Coordinates truncate towards zero; a pixel outside the grid is ignored                                                                                                                                                          |
| `rect(x, y, w, h, colour)`                          | Fills `w` by `h` pixels from (`x`, `y`)                                                                                                                                                                                                         |
| `line(x0, y0, x1, y1, colour)`                      | Bresenham line including both ends; a non-integer coordinate throws `RangeError`                                                                                                                                                                |
| `ell(cx, cy, rx, ry, colour, shade, light)`         | Ellipse with centre (`cx`, `cy`) and radii `rx` and `ry`                                                                                                                                                                                        |
| `blob(cx, cy, rx, ry, colour, shade, light, power)` | Superellipse `\|dx\|^power + \|dy\|^power <= 1`, `power` default 2.6                                                                                                                                                                            |
| `cel(cx, cy, rx, ry, colour, shade, light, power)`  | Superellipse, `power` default 2, with banded shading                                                                                                                                                                                            |
| `tri(a, b, c, colour)`                              | Triangle through three `[x, y]` points in either winding, edges included                                                                                                                                                                        |
| `outlined({ close, edge })`                         | A copy of `px` with each clear pixel that has a coloured neighbour above, below, left or right, checked in that order, set to `edge(neighbour)`. `close` also recolours coloured bottom-row pixels. Without an edge rule it throws `RangeError` |

`shade` and `light` are optional and default to none. In `ell` and `blob`, with `dx` and `dy` the offsets from the centre divided by the radii and `d = 0.7 * (dx + dy)`, a pixel takes `shade` where `d > 0.5` (towards the bottom right) and `light` where `d < -0.72` (towards the top left). In `cel`, `shade` fills the pixels outside the same shape moved up and left by `max(1, 0.13 * (rx + ry))` pixels, and `light` fills the pixels with `dx + dy < -0.7` that are outside the shape moved down and right by `max(1, 0.06 * (rx + ry))`.

`paste` and `composite` read the original source bytes when the source and target byte ranges overlap.

`clone`, `opaque` and `rotateNearest` by a multiple of 360 degrees copy the pixels into new storage,
including from a Node `Buffer`, so changing the result never changes the source.

`blitExtruded` throws `RangeError` before writing when the extruded rect falls outside `target`,
`from` falls outside `source`, or `bounds` is outside `source` or empty while pixels are drawn:
`Blit must be inside the target with its extrude border`, `Blit from must be inside the source image`
or `Blit bounds must be a nonempty rect inside the source image`.

The `rgbaImage` functions and the `Grid` constructor throw `RangeError` for malformed geometry:
`blankImage` and `Grid` sizes and the `blitExtruded` `extrude` are non-negative safe integers,
rect and point coordinates are safe integers, image data holds `width * height * 4` bytes, and
the `opaqueRect` `within` rect lies inside the image.

Drawing throws `RangeError` before changing the image if any point or bounds coordinate, arc angle or stroke width is nonfinite, or a polygon has fewer than two vertices. The Pillow fixtures in `node/tests/fixtures` cover the raster and drawing operations, including partial alpha. Separate frozen synthetic references cover the smooth filters and inverse Oklab.

`resizeLanczos3` filters horizontally then vertically after premultiplying encoded RGB into Float32. It clips and renormalizes support at image edges, clamps alpha, and uses the unrounded alpha to unpremultiply before byte rounding. It preserves nonzero RGB when a positive alpha rounds to zero; same-size filtering does not copy hidden RGB under originally clear pixels. Use `resizeNearest` for exact RGBA sampling and binary-alpha masks.

`gaussianBlur` filters straight channels independently with support `ceil(3*sigma)` and normalized Gaussian weights, horizontally then vertically. It repeats image edges, stores intermediate Float32 values and rounds final bytes. Kernel size is limited by array allocation and available memory. Bounds expansion, integer cropping and raw replacement remain caller-owned; do not replace an expanded region through alpha compositing when clear RGB must overwrite. Zero sigma throws instead of defining a legacy invalid-domain result.

`rgbaToFrame` requires a nonempty `rect` inside the image and throws `RangeError` naming the first pixel whose alpha is neither 0 nor 255, since a frame cell is clear or opaque. RGB under alpha 0 is not kept.

`colour.srgbToLinear({ range }, channel)` applies the CSS Color 4 transfer with its 0.04045 threshold. `range: "byte"` takes an integer in 0..255 and divides it by 255; `"unit"` takes a number in 0..1. `relativeLuminance({ range }, [r, g, b])` is `0.2126 R + 0.7152 G + 0.0722 B` of those linear channels, summed left to right. `contrast` uses the same luminance: WCAG 2.0's 0.03928 threshold selects the same branch for every byte. `colour.linearToSrgb(options, linear)` requires a finite linear channel. `gamut: "clip"` clamps it to 0..1; `"reject"` throws outside 0..1. `range: "unit"` returns the unrounded encoded value (linear 1 gives `1.055 - 0.055`, just below 1); `range: "byte"` requires `rounding: "half-up"` and rounds the encoded level. A `rounding` with `range: "unit"` throws. Every byte converts to linear and back to itself.

`colour.oklabToSrgb({ gamut, rounding }, lab)` requires finite Oklab channels and finite conversion results. `gamut: "clip"` clamps linear channels before sRGB transfer; `"reject"` throws for any out-of-range channel with no tolerance or chroma reduction. `rounding: "half-even"` rounds exact byte half-ties to even; `"half-up"` uses `floor(encoded*255 + 0.5)`. Both policies are required. Existing `oklchToSrgb` retains its chroma-reduction behavior. No operation changes its source.

Decoded RGBA equality includes RGB under zero alpha. Encoded PNG equality additionally requires matching encoder settings and dependency pins; SVG and metadata text need separate comparisons.

## Encoders and atlases

| Export                                                                    | Contract                                                                                                                                                                   |
| ------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `png.decodePng(bytes)`                                                    | RGBA image                                                                                                                                                                 |
| `png.encodeRgbaPng({ deflateLevel, deflateStrategy, filterType }, image)` | The bytes pngjs 7.0.0 `PNG.sync.write` writes                                                                                                                              |
| `png.encodeRgbPng(options, image)`                                        | Colour type 2 bytes, as pngjs writes them; throws when any alpha is not 255                                                                                                |
| `indexedPng.encodeIndexedPng({ level, memLevel }, image)`                 | Indexed PNG bytes, or `undefined` above 256 RGBA colours                                                                                                                   |
| `webp.encodeLosslessWebp(image)`                                          | Lossless WebP through the non-SIMD WASM codec of `@jsquash/webp`                                                                                                           |
| `webp.encodeLossyWebp({ quality, method, alphaQuality, exact }, image)`   | Lossy non-SIMD WebP using explicit validated settings; alphaQuality 100 preserves the alpha plane                                                                          |
| `webp.decodeWebp(bytes)`                                                  | The RGBA image the WebP bytes decode to, through the same non-SIMD codec, so producers can check encoded output; repeated decodes are identical, bad input throws          |
| `gif.encodeGif({ durations, loop }, frames)`                              | Animated GIF with unspecified disposal, one duration per frame, and `loop: 0` for indefinite playback                                                                      |
| `ico.encodeIco(images)`                                                   | ICO with one PNG entry per image                                                                                                                                           |
| `spriteSheet.spriteSheet({ key, image, columns, margins }, tags)`         | `{ sheet, data }`: shared PNG encoding of Aseprite 1.2.30's RGBA pixels and byte-identical json-hash text                                                                  |
| `spriteSheet.writeSpriteSheet({ sheet, data }, options, tags)`            | Writes both files, creating directories, with the sheet's file name as `meta.image`                                                                                        |
| `atlasLayout.packAtlas(policy, items)`                                    | Items sorted by `compare` and shelf-packed at each candidate width, each item on one page; the candidate with fewest pages, then least area, or `undefined` when none fits |
| `padding` (default 0)                                                     | Transparent pixels between neighbouring cells on a shelf and between shelves, outside `extrude`, never at page edges; a non-negative safe integer, else `RangeError`       |
| `atlasBuild.drawAtlasPage(extrude, images, page)`                         | One page of extruded blits; see below for out-of-range blits                                                                                                               |
| `atlasBuild.buildAtlasPages(dependencies, pages)`                         | Reads, decodes, draws and encodes each page with the supplied functions                                                                                                    |

`drawAtlasPage` checks every blit before drawing. A blit outside the page or its source image throws
`RangeError` with the `blitExtruded` constraints, naming the page as the target and led by
`Atlas source <source> blit`, such as
`Atlas source hero blit must be inside the page with its extrude border`. A source missing from
`images` throws `Error`.

The PNG encoders filter and compress rows in batches where supported. They fall back to pngjs for options such as `deflateLevel: 0`.

`encodeLossyWebp` takes finite `quality` in 0..100 and requires `method: 6`, `alphaQuality: 100` and `exact: false`. The pinned encoder preserves alpha bytes. RGB, including RGB under clear alpha, can change.

Callers choose indexed-first fallback, PNG versus WebP and output metadata. The sprite sheet tests compare every decoded RGBA byte and the exact JSON text with frozen Aseprite exports in `node/tests/fixtures/sprite-sheet`. The PNG encoding can differ from Aseprite's.

## Development image comparison

Import `compareRgba` from `@andornaut/art-kit/build/compareRgba`. Call `compareRgba(expected, actual)` with decoded straight RGBA8 images. The diagnostic compares bytes without decoding or file access.

Different dimensions return `{ kind: "dimension-mismatch", expected, actual }`. Equal dimensions return `kind: "compared"`, width, height and `raw.equal`. The comparison includes all four channels, including RGB under zero alpha.

Inputs remain unchanged. Invalid image dimensions and buffers throw `RangeError`.

Asset generators can use this comparison to detect a pixel change after re-encoding.

## Bitmap text

Import the canvas-free reader and compositor from `@andornaut/art-kit/build/bitmapFont`. Font generation remains in `fonts` and `glyphAtlas`; this module reads their XML without loading Skia or accessing files.

`readBitmapFont(xml)` returns the single page name, atlas dimensions, base, line height, glyphs and kerning. It accepts one unpacked RGBA page (page 0, channel 15), including either atlas packing layout emitted by `glyphAtlas`. Multi-page and channel-packed fonts are unsupported. The reader validates counts, code points, metrics and atlas rectangles; it does not resolve page paths or load images.

`measureBitmapText({ font, lineSpacing, missing }, text)` returns separate `lineAdvances`, total line-box `height` and optional `glyphBounds`. Bounds cover declared nonempty glyph rectangles, including any transparent padding; they are not a scan of visible pixels. Positions, advances and kerning preserve signed integer metrics. The origin is the first line box's top-left, not its baseline or ink bounds.

Both text functions require explicit spacing and missing-glyph policy. `lineSpacing` is the integer gap between line boxes; the resulting pitch must be positive. Literal LF separates lines and retains blank and trailing lines. Empty text is one line. There is no wrapping, alignment or newline normalization.

`missing` is `"reject"` or `{ fallback: codePoint, absent: "reject" | "skip" }`. Kerning uses the original input code points even when a fallback is drawn. Skipped characters neither advance nor update the previous character; LF resets both. Space and other empty glyphs retain their advances.

`drawBitmapText({ font, lineSpacing, missing, atlas, at, tint }, text, target)` validates and lays out the text before mutating the target. The decoded RGBA atlas must match the XML dimensions and must not share the target's backing buffer. Each glyph keeps its alpha coverage, receives the supplied RGB tint and uses the existing straight-alpha compositor, including clipping and byte rounding. The atlas remains unchanged. Use existing alpha-bound helpers on rendered output when actual visible ink bounds are needed.

Font files, samples, colours, line spacing, fallback selection and PNG encoder settings remain caller-owned. Parsing and measurement perform no I/O; drawing mutates only the target.

## Fonts

`fonts` renders through CPU Skia and needs the optional exact peer `skia-canvas@4.0.2`, so it belongs in Node build scripts, not browser bundles. `rasteriseGlyphs` produces the glyphs and metrics that `glyphAtlas` packs; callers apply glyph policy in between.

| Export                                                                          | Contract                                                                                                                                                                                                                                                   |
| ------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `fonts.rasteriseGlyphs({ path, size, characters, aliased, unhinted, kerning })` | `{ ascent, base, descent, glyphs, kernings, lineHeight }`. Each unique character is drawn alone in white and trimmed to the pixels Skia covers (`undefined` without ink). `base` is the ascent rounded up; `lineHeight` the ascent plus descent rounded up |
| `kerning: "all"`                                                                | Every ordered pair of at most 256 unique characters, nonzero integer adjustments only; the default `"none"` returns none                                                                                                                                   |
| Unmapped characters                                                             | Throw `RangeError` before drawing, naming the font path and every character absent from the Unicode cmap as `U+XXXX "c"`                                                                                                                                   |
| `fontCoverage.fontCoverageOf(font)`                                             | Mapped code points from the format 12 or format 4 Unicode cmap in TrueType or OpenType bytes. Errors read `Font <constraint>`; WOFF2 input throws `RangeError`, so decode it first                                                                         |
| `glyphAtlas.buildBitmapFontFromGlyphs(options, glyphs)`                         | `{ image, metadata, xml }`: glyphs packed in insertion order with BMFont XML; bytes copied exactly, without blending. Atlas height is limited to 16384 px                                                                                                  |
| `layout: "padded"` (default)                                                    | Insets and spaces glyphs by `padding` (default 1), fits the height to the last row and always writes a kernings element                                                                                                                                    |
| `layout: "packed"`                                                              | Requires `antialias`, rejects `padding`: 1 px spacing from (0, 0), a power-of-two height, every info attribute, and no kernings element when there are none                                                                                                |

Font coverage reads stay within the declared cmap and selected subtable lengths. Import `fontCoverageOf(font: Uint8Array): ReadonlySet<number>` from `@andornaut/art-kit/build/fontCoverage` where Skia is not installed, such as a test checking that UI strings are covered by their fonts. It needs no optional peer and does not modify its input.

`rasteriseGlyphs` reads each font file once per process, by real path, and registers those bytes with Skia. A file changed later in the same process keeps the glyphs and coverage first read.

Antialiasing and hinting are on unless `aliased` or `unhinted` is true; synthesis and cross-glyph substitutions are disabled. Requiring every character in the file's cmap keeps Skia from substituting a system font. Supply each ordered kerning pair at most once. `glyphAtlas` exports the result type as `GlyphAtlas`. The tests compare valid output byte for byte with frozen references in `node/tests/fixtures/fonts` and `node/tests/fixtures/bmfont-packed.json` and verify that a legacy duplicate pair is rejected.

```ts
import { writeFile } from "node:fs/promises";

import { rasteriseGlyphs } from "@andornaut/art-kit/build/fonts";
import { buildBitmapFontFromGlyphs } from "@andornaut/art-kit/build/glyphAtlas";
import { encodeRgbaPng } from "@andornaut/art-kit/build/png";

const { base, glyphs, kernings, lineHeight } = rasteriseGlyphs({
  characters: " ABCDEFGHIJKLMNOPQRSTUVWXYZ",
  kerning: "all",
  path: "body.ttf",
  size: 16,
});
const font = buildBitmapFontFromGlyphs(
  { atlasWidth: 256, base, face: "Body", kernings, key: "body", lineHeight, size: 16 },
  glyphs,
);
await writeFile(
  "body.png",
  encodeRgbaPng({ deflateLevel: 9, deflateStrategy: 3, filterType: -1 }, font.image),
);
await writeFile("body.fnt", font.xml);
```

[Implementation notes](../design/implementation-comparison.md) cover font output quality and the rendering split.

## WOFF2 fonts

Import `encodeWoff2(font: Uint8Array): Promise<Uint8Array>` from `@andornaut/art-kit/build/woff2`, with the optional exact peer `wawoff2@2.0.1` installed. This canvas-free Node build API encodes a complete static or variable TrueType 1.0 font with `glyf`/`loca` tables. It does not rasterize, replace fonts or expose fidelity settings. The peer is loaded only when encoding; other imports need neither it nor Skia. Input bytes are copied and remain unchanged; concurrent calls are serialized and return independent output bytes.

`encodeWoff2FromTables(tables: ReadonlyMap<string, Uint8Array>): Promise<Uint8Array>` uses the same encoder for authored TrueType 1.0 tables. Supply all required tables with four printable ASCII characters per tag. Art Kit sorts and aligns the tables, computes the directory and `head` checksum adjustment, and validates the assembled font. The table map and bytes stay unchanged.

Signed fonts with a `DSIG` table, CFF outlines, collections and malformed directories are rejected. Variable fonts retain their variation tables and axes; encoding does not select an instance or strip variation data. Codec failures reject the promise without preventing later calls. The pinned WASM codec comes from Google's WOFF2 implementation; its packaged binary dates from 2022. Repeated output is pinned by regression hashes, rather than a promise that different codec versions produce identical bytes.

WOFF2 retains font content but may normalize SFNT serialization, including table offsets and padding, glyph encoding, location/metric representation and the head checksum and lossless-transform flag. Decoded TTF bytes need not equal the original file. Tests decode both full Liberation Sans fixtures and the full variable Tiny5 fixture and compare every glyph's geometry, components and hint instructions, Unicode coverage, advances, kerning, names, licence metadata and all remaining tables outside explicit serialization differences. Tiny5 checks include complete `fvar`, `gvar` and `HVAR` table bytes, preserving axes, named instances and variation metrics. These fixtures match the requested consumer originals. Font licensing remains unchanged; no font payload is included in the package.

### Subsetting

`subsetWoff2({ strings, label?, names? }, font): Promise<Uint8Array>` also needs the optional exact peer `harfbuzzjs@1.6.4`. It keeps only the code points of `strings`, subsets through HarfBuzz hb-subset defaults and encodes the result like `encodeWoff2`. HarfBuzz keeps the glyphs those characters reach through composites and default GSUB features, their GPOS adjustments, hinting, every variation axis and named instance, and name records 0 to 25 (including copyright, licence and licence URL). HarfBuzz drops the legacy `kern` table (and `FFTM`), so kerning survives only where GPOS carries it, as in Liberation Sans. C0 and C1 controls such as newline are ignored.

Before subsetting it throws `RangeError` naming every other character the font's cmap does not map, as `<label> must have a glyph for U+XXXX "c", ...` (`label` defaults to `Font`). Passing every player-visible string therefore fails the build instead of letting the browser fall back to another font. Tests check that a Liberation Sans subset maps exactly the requested characters and renders the same glyph pixels, metrics and kerning as the full font through `rasteriseGlyphs`, and that a Tiny5 subset keeps `fvar`, `gvar`, `HVAR`, its five axes and nine instances. A subset is a modified font: callers check their font licence before shipping one.

`names: { family, fullName, postScriptName, uniqueId, reserved? }` renames the subset, as a SIL OFL Reserved Font Name requires. It replaces name IDs 1 (family), 3 (unique ID), 4 (full name), 6 (PostScript name), and 16 (typographic family, when present) in every Unicode, Windows and Mac Roman record. Copyright, licence and the other records (0, 13, 14 and the rest) stay unchanged, and the file is reassembled with valid table checksums. It throws `RangeError` when a replaced name, the subfamily (2), the version (5) or the typographic subfamily (17) contains a `reserved` name (case-insensitive), when a name is empty or has control characters, and when the PostScript name is not 1 to 63 printable ASCII characters without spaces or `[](){}<>/%`.

```ts
import { readFile, writeFile } from "node:fs/promises";

import { subsetWoff2 } from "@andornaut/art-kit/build/woff2";

const strings = ["Play", "Settings", "Volume: 80%"]; // every player-visible string
const font = await readFile("art/fonts/LiberationSans-Regular.ttf");
const names = {
  family: "GameUI",
  fullName: "GameUI Regular",
  postScriptName: "GameUI-Regular",
  reserved: ["Liberation"],
  uniqueId: "GameUI Regular 1",
};
await writeFile(
  "public/fonts/body.woff2",
  await subsetWoff2({ label: "Body", names, strings }, font),
);
```

Callers own input font files, output paths, browser `FontFace` readiness, cache manifests and visual acceptance. Encoded file size is separate from network transfer and decoded memory. There is no public WOFF2 decoder or browser qualification claim.
