---
title: Encoders and sheets
read-when: You change an image encoder or decoder, atlas packing or sprite sheets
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
- `encodeGif` takes one duration per frame and loops forever, the only form the games use
  (ak-0088). It throws when its palette lacks a pixel's colour rather than write another colour
  (ak-0102).
- `encodeIco` writes one PNG entry per image, already at its final size (ak-0005).
- Both WebP encoders check the image size and data length before encoding, so that a short buffer
  fails before libwebp reads it (ak-0102). `encodeLossyWebp` accepts only method 6, alpha quality 100 and
  `exact: false`, the values the games use; only the quality varies (ak-0088).
- `decodeWebp` lets producers check their lossy output against their own guards, and returns the
  image type the encoders take (ak-0044).

### Sheets and atlases

- `spriteSheet` reproduces the pixels and exact json-hash text of Aseprite 1.2.30, so builds need no
  Aseprite (ak-0012). It uses the shared PNG encoder, so its PNG bytes can differ from Aseprite's
  (ak-0048).
- `writeSpriteSheet` rejects PNG and JSON paths that resolve to the same path before it writes. The
  comparison does not resolve symlinks (ak-0046, [code](../../node/src/atlas/spriteSheet.ts)).
- Each `buildAtlasPages` call runs at most 16 reads or encodes at a time, to stay within common
  open-file limits (ak-0019). The checks run under a limit of 256 open files so that a test fails
  when the reads are unbounded ([test](../../node/tests/atlas.test.mjs)).
- `blitExtruded` and `drawAtlasPage` throw when a blit reads outside its source or writes outside
  its target, so that no pixel wraps into another row. `drawAtlasPage` checks every blit before it
  draws, and names the source (ak-0104, [checks](../../node/src/raster/checks.ts)).
- For a trimmed frame, pass the whole frame as `bounds`, so that the extruded border holds what the
  whole frame holds there ([code](../../node/src/raster/rgbaImage.ts), ak-0080).
- `packAtlas` padding defaults to 0, which keeps existing atlases unchanged, and adds no pixels at
  page edges (ak-0040).

## Limits

- There is no shared reader for Aseprite sheets; the user deferred it (ak-0081).
- `spriteSheet` renders every frame before it composes the sheet. The user kept this over rendering
  one frame at a time to save memory (ak-0059).
