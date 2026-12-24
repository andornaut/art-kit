---
title: Raster and drawing
read-when: You change pixel frames, RGBA operations, shape drawing, smooth filters or colour conversion
updated: 2026-12-24
---

## Current state

`grid` draws frames of hex colours. `raster` turns frames into straight-alpha RGBA images, combines
and resamples them and lays them out as sheets. `draw` writes shapes into an RGBA image, `colour`
converts colours and `compareRgba` compares two images. None of them needs a canvas. The [API
reference](../reference/api-reference.md#pixel-frames-and-images) has each contract and the [raster
design](../design/raster.md) the module layout.

## Decisions

### Exact output

- `raster` operations other than the smooth filters reproduce Pillow 13.0.0 where it has the same
  operation, partial alpha included, and frozen fixtures prove it (ak-0003).
- `draw` reproduces Pillow 13.0.0 `ImageDraw` shapes, writing ink directly without blending
  (ak-0004). Ellipse and arc boxes have a size limit
  ([code](../../node/src/raster/draw/ellipse.ts)).
- `paste` with `keepAlpha` writes RGB and keeps the target's alpha
  ([code](../../node/src/raster/pixels.ts)).
- `resizeLanczos3` filters premultiplied Float32 values and renormalizes its support at image edges.
  `gaussianBlur` repeats the edges. Synthetic references cover both, not Pillow (ak-0028).
- `oklabToSrgb` requires its gamut and rounding policies as options, with no defaults (ak-0028).

### Safe input

- `paste` and `composite` read a snapshot of the source when its bytes overlap the target, so an
  overlapping copy keeps the source pixels (ak-0057).
- `draw` throws `RangeError` for nonfinite bounds and stroke widths before it writes a pixel
  (ak-0058).

### Shared code

- One colour resolver serves `frameToRgba`, and sprite sheets render through it and `composeSheet`
  (ak-0015, ak-0053).
- `Rgb`, `ColourContext`, `Tag` and `Sprite` are defined once, in the raster area, which does not
  use Skia (ak-0015).

## Limits

- Contour, blend and 3D helpers are out of scope (ak-0028).
- Alpha runs stay local to the games (ak-0030).
