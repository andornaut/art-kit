---
title: Encoders and sheets
read-when: You change an image encoder or decoder, atlas packing or sprite sheets
updated: 2026-12-24
---

## Current state

`atlasLayout` packs items onto pages. `atlasBuild` draws those pages, and reads, decodes and encodes
images through functions the caller supplies. `spriteSheet` writes a sheet PNG and its json-hash
data. The codecs are `png`, `indexedPng`, `webp`, `gif` and `ico`, and callers choose the format and
any fallback. See [encoders and atlases](../reference/api-reference.md#encoders-and-atlases).

## Decisions

### Encoders

- `encodeRgbaPng` and `encodeRgbPng` write the bytes pngjs 7.0.0 writes. They filter rows in small
  batches to bound memory on large sheets, and pass deflate level 0 and inputs pngjs treats
  specially to pngjs itself (ak-0010).
- `encodeRgbPng` drops the alpha channel (ak-0002) and throws for a pixel that is not opaque
  ([code](../../node/src/codecs/png.ts)).
- `encodeIndexedPng` remaps its palette indices in place, which avoids a buffer of four bytes per
  pixel (ak-0062).
- `encodeGif` writes whole frames with exact palettes, takes binary alpha and merges identical
  consecutive frames as Pillow does (ak-0005).
- `encodeIco` writes one PNG entry per image, already at its final size (ak-0005).
- `decodeWebp` returns the image type the encoders take, so that producers can check their lossy
  output against their own guards (ak-0044).

### Sheets and atlases

- `spriteSheet` reproduces the pixels and exact json-hash text of Aseprite 1.2.30, so builds need no
  Aseprite (ak-0012). It uses the shared PNG encoder, so its PNG bytes can differ from Aseprite's
  (ak-0048).
- `writeSpriteSheet` rejects PNG and JSON paths that resolve to the same path before it writes. It
  does not follow symlinks (ak-0046, [code](../../node/src/atlas/spriteSheet.ts)).
- Each `buildAtlasPages` call runs at most 16 reads or encodes at a time, to stay within common
  open-file limits (ak-0019). The checks run under a limit of 256 open files so that a test fails
  when the reads are unbounded ([test](../../node/tests/atlas.test.mjs)).
- `packAtlas` padding defaults to 0, which keeps existing atlases unchanged, and adds no pixels at
  page edges (ak-0040).

## Limits

- `spriteSheet` renders every frame before it composes the sheet. The user kept this over rendering
  one frame at a time to save memory (ak-0059).
