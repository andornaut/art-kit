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

## Work items

| ID      | Title                                                                     | Link                             |
| ------- | ------------------------------------------------------------------------- | -------------------------------- |
| ak-0003 | Add the raster subpath for straight-alpha RGBA operations                 | [ak-0003.md](../work/ak-0003.md) |
| ak-0004 | Add the draw subpath reproducing Pillow 13.0.0 ImageDraw                  | [ak-0004.md](../work/ak-0004.md) |
| ak-0006 | Add deterministic median-cut palette reduction                            | [ak-0006.md](../work/ak-0006.md) |
| ak-0015 | Rework frames, grid and raster and remove the Canvas subpaths             | [ak-0015.md](../work/ak-0015.md) |
| ak-0028 | Add Lanczos-3 resizing, Gaussian blur and inverse Oklab                   | [ak-0028.md](../work/ak-0028.md) |
| ak-0033 | Add build RGBA comparison with explicit backgrounds                       | [ak-0033.md](../work/ak-0033.md) |
| ak-0043 | Export pixel frames as SVG                                                | [ak-0043.md](../work/ak-0043.md) |
| ak-0058 | Define how drawing handles nonfinite input                                | [ak-0058.md](../work/ak-0058.md) |
| ak-0081 | Add mirror, hex, grey-plane and linear-sRGB helpers used by several games | [ak-0081.md](../work/ak-0081.md) |
| ak-0083 | Export raster.clone                                                       | [ak-0083.md](../work/ak-0083.md) |
| ak-0094 | Remove the empty RGBA comparison options argument                         | [ak-0094.md](../work/ak-0094.md) |
| ak-0097 | Reuse blank image allocation in raster resampling                         | [ak-0097.md](../work/ak-0097.md) |
| ak-0104 | Copy Buffer data in clone and bound atlas blits                           | [ak-0104.md](../work/ak-0104.md) |
