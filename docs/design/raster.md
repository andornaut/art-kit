# Raster

`grid` draws pixel frames and `raster` resolves and processes straight RGBA images without a
canvas. Frozen Pillow 13.0.0 fixtures cover raster and drawing parity. Separate synthetic
references cover the Float32 smooth filters and inverse Oklab, which takes explicit gamut and
rounding policies. `build/compareRgba` reports dimension mismatches or exact RGBA byte equality,
including RGB under zero alpha.

`build/draw` enters through `node/src/raster/draw.ts`, which owns the public types, style
resolution and argument handling. The private `draw/` modules hold pixel and segment writes
(`pixels.ts`), polygon and rectangle scan conversion plus wide lines (`linear.ts`), and ellipse
spans and arc clipping (`ellipse.ts`). Both shape engines use the same half-away-from-zero
rounding helper in `rounding.ts`.

Reference: [Pixel frames and images](../reference/api-reference.md#pixel-frames-and-images), [Development image comparison](../reference/api-reference.md#development-image-comparison), [implementation notes](implementation-comparison.md), [shared raster and colour proposal](history/shared-raster-colour-proposal.md), [consumer API recommendations](history/consumer-api-recommendations.md).

Decisions: [Raster and drawing](../summaries/raster-and-drawing.md).
