---
title: Public API
read-when: You add, remove or rename an export, an option, an error message or a peer dependency
updated: 2026-12-24
---

## Current state

The package exports explicit leaf paths under `@andornaut/art-kit/build/<name>`, with no root
barrel, wildcard, `runtime/*` or `test/*` path. Games import them from pinned release tarballs. [API
entry points](../reference/api-entry-points.md) lists the paths and their dependencies, the [API
reference](../reference/api-reference.md) their contracts and the [package
reference](../reference/package.md) the peers and version rules.

## Decisions

- Keep the public surface to what the games use, and drop exports, options and variants that no game
  calls (ak-0011, ak-0023).
- Keep absent categories absent rather than exporting empty ones. A `build/` path means asset
  development, diagnostics included, not platform portability ([entry
  points](../reference/api-entry-points.md)).
- Keep fixtures and test harnesses unpublished (ak-0034).
- Word a validation error as `<subject> must <constraint>`, naming the argument, option or input,
  with inclusive ranges as `min..max` (ak-0053, ak-0054). The
  [boundaries](../reference/api-reference.md#boundaries) list the exempt build runner and committed
  art messages. One `linearToSrgb` rounding error in [`colour`](../../node/src/raster/colour.ts)
  does not follow the form yet.
- Pin peers exactly. `pngjs` and `@jsquash/webp` are required; `skia-canvas`, `wawoff2` and
  `harfbuzzjs`, which only the font paths need, are optional
  ([peers](../reference/package.md#runtime-and-peers)). `woff2` loads `wawoff2` on the first encode,
  so importing it needs neither that peer nor Skia (ak-0032).
- Leave thresholds, size budgets and visual acceptance to the callers: `compareRgba` reports only a
  dimension mismatch or whether the bytes are equal (ak-0033, [ak-0088](../work/ak-0088.md)).

## Limits

- SVG export of pixel frames was declined, because the games' art is already vector or small raster
  (ak-0043).
- AVIF, and shared image decoding beyond the PNG and WebP decoders, have no approval (ak-0044).
