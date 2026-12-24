# Fonts

`fonts` is the only Skia module: `rasteriseGlyphs` draws each glyph alone through CPU Skia (optional
exact peer `skia-canvas@4.0.2`), rejects characters the font's cmap does not map and returns the
glyphs and metrics that `glyphAtlas` packs into a BMFont atlas and XML in the padded or packed
layout. `bitmapFont` reads that XML, measures text and composes tinted glyphs without Skia or I/O.
`woff2` encodes complete static or variable TrueType fonts through `wawoff2@2.0.1`, and
`subsetWoff2` keeps only the code points of given strings through `harfbuzzjs@1.6.4`, fails on
uncovered characters and can rename the subset for a Reserved Font Name. Font files, licences, glyph
policy and browser readiness stay with the games.

Reference: [Fonts](../reference/api-reference.md#fonts), [Bitmap text](../reference/api-reference.md#bitmap-text), [WOFF2 fonts](../reference/api-reference.md#woff2-fonts), [implementation notes](implementation-comparison.md).

Decisions: [Fonts and glyphs](../summaries/fonts-and-glyphs.md).
