---
title: Raster and drawing
read-when: You change pixel frames, RGBA operations, shape drawing, smooth filters or colour conversion
---

## Current state

`grid` draws frames of hex colours. `raster` turns frames into straight-alpha RGBA images, combines
and resamples them and lays them out as sheets. `draw` writes shapes into an RGBA image, `colour`
converts colours and `compareRgba` compares two images. None of them needs a canvas. The [API
reference](../reference/api-reference.md#pixel-frames-and-images) has each contract and the [raster
design](../design/raster.md) the layout of the drawing modules.

## Decisions

### Exact output

- `raster` operations other than the smooth filters reproduce Pillow 13.0.0 where it has the same
  operation, partial alpha included, and frozen fixtures cover them (ak-0003),
  except `flippedImage`, which has only a hand-written test
  ([test](../../node/tests/raster.test.mjs)).
- `draw` reproduces Pillow 13.0.0 `ImageDraw` shapes, writing ink directly without blending
  (ak-0004). Ellipse and arc boxes have a size limit
  ([code](../../node/src/raster/draw/ellipse.ts)).
- `paste` with `keepAlpha` writes RGB and keeps the target's alpha
  ([code](../../node/src/raster/pixels.ts)).
- `resizeLanczos3` filters premultiplied Float32 values and renormalizes its support at image edges.
  `gaussianBlur` repeats the edges. Synthetic references cover both, not Pillow (ak-0028).
- `oklabToSrgb` requires its gamut and rounding policies as options, with no defaults (ak-0028).
- `srgbToLinear`, `linearToSrgb` and `relativeLuminance` require the channel range, byte or unit
  (ak-0081). `linearToSrgb` also requires a gamut policy, and rounds bytes only half up (ak-0088).
- `contrast` shares the 0.04045 transfer threshold, which selects the same branch as WCAG 2.0's
  0.03928 for every byte (ak-0081).
- `rgbaToFrame` throws for partial alpha, because a frame cell is clear or opaque (ak-0081).

### Safe input

- `raster` functions that return an image give it its own pixel storage, so changing the result does
  not change the source, a Node `Buffer` included (ak-0102, ak-0104).
- `paste` and `composite` read a snapshot of the source when its bytes overlap the target, so an
  overlapping copy keeps the source pixels (ak-0057).
- `draw` throws `RangeError` for nonfinite bounds and stroke widths before it writes a pixel
  (ak-0058).

### Shared code

- One colour resolver serves `frameToRgba`, and sprite sheets render through it and `composeSheet`
  (ak-0015, ak-0053).
- `Rgb`, `ColourContext`, `Tag` and `Sprite` are defined once, in the raster area (ak-0015).

## Limits

- `blitExtruded` takes no snapshot, so a source and target that share bytes can read pixels it has
  already written ([code](../../node/src/raster/rgbaImage.ts)).
- Contour, blend and 3D helpers are out of scope (ak-0028).
- Alpha runs stay local to the games (ak-0030).
