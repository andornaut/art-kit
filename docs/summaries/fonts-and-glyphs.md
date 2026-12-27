---
title: Fonts and glyphs
read-when: You change glyph rendering, BMFont atlases, bitmap text, font coverage or WOFF2 output
---

## Current state

Bitmap fonts take two calls. `fonts.rasteriseGlyphs` draws each character alone through CPU Skia and
returns trimmed glyphs and metrics, then `glyphAtlas.buildBitmapFontFromGlyphs` packs them and
writes BMFont XML. `bitmapFont` reads that XML, measures text and draws tinted text without Skia.
`woff2` encodes whole TrueType fonts, or subsets them to the strings a game shows. See
[fonts](../reference/api-reference.md#fonts), [bitmap
text](../reference/api-reference.md#bitmap-text) and
[WOFF2](../reference/api-reference.md#woff2-fonts).

## Decisions

### Rendering and packing

- Rendering and packing stay separate, so callers can apply glyph policy between them (ak-0016).
- `rasteriseGlyphs` rejects characters the font file does not map, because Skia would draw them from
  a system font (ak-0020).
- Coverage comes from reading the font's cmap directly, format 12 or else format 4 (ak-0020), and
  reads stay within the declared table and subtable lengths (ak-0057).
- `fontCoverageOf` reads coverage from bytes without loading Skia (ak-0082), and is the only public
  coverage reader, because no game used one that takes a path (ak-0087). It rejects WOFF2: decoding
  would load the optional `wawoff2` peer and make the call asynchronous (ak-0082).
- Glyphs are antialiased and hinted unless the caller sets `aliased` or `unhinted` (ak-0114).
- `glyphAtlas` keeps two layouts. `"padded"` is the default; `"packed"` requires an antialias flag
  and reproduces the output of the Python `art_kit` 0.10.0 byte for byte for the input it accepts
  (ak-0008). It rejects some input that Python took, such as duplicate kerning pairs (ak-0046).

### Bitmap text

- Line spacing and the missing-glyph policy are required options (ak-0030). The policy either
  rejects a missing glyph or names a fallback, and can skip a character only when the fallback is
  missing too (ak-0088).
- Glyph bounds are the declared rectangles, not a scan of visible pixels (ak-0030).
- `drawBitmapText` lays out all the text before it changes the target (ak-0030).
- `readBitmapFont.ts` holds the XML reader, and `bitmapFontModel.ts` the font type and validation
  it shares with layout. The `bitmapFont` entry point exports the reader, measurement and drawing
  (ak-0071).

### WOFF2

- `encodeWoff2` keeps the whole font. It accepts static and variable TrueType, neither picks an
  instance nor strips tables, and rejects signed, CFF, collection and malformed fonts (ak-0032,
  ak-0036).
- `encodeWoff2FromTables` sorts, aligns and checksums authored TrueType tables before it encodes
  them. The games keep the glyph outlines, names and metrics (ak-0095).
- HarfBuzz does the subsetting. `subsetWoff2` fails on a character the font does not map, so that
  the browser does not fall back to another font (ak-0037). It ignores control characters such as
  newline ([subsetting](../reference/api-reference.md#subsetting)).
- Renaming is an option of `subsetWoff2`, because only a modified font needs it. A SIL OFL Reserved
  Font Name requires a new name, and the call throws when a `reserved` name remains in a Unicode,
  Windows or Mac Roman name it checks (ak-0039). Renaming keeps the font's version string (ak-0088).

## Limits

- Subsets keep GPOS kerning but lose the legacy `kern` table (ak-0037).
- `readBitmapFont` reads one unpacked RGBA page (ak-0030).
