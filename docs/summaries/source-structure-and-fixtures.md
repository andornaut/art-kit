---
title: Source structure and fixtures
read-when: You move or add a source module, change lint rules, touch tests and their fixtures, or reorganize the docs
---

## Current state

`node/src` has five areas: `raster`, `codecs`, `atlas`, `fonts` and `build`. The export map points
each public path at a module in one of them. ESLint enforces which area may import which, and
[runtime and checks](../guides/development.md#runtime-and-checks) lists the layers. Tests compare
output with frozen fixtures, described in the [fixture notes](../../node/tests/fixtures/README.md).

## Decisions

### Source

- `raster` and `build` import no other area, `codecs` and `fonts` import `raster`, and `atlas`
  imports `raster` and `codecs`. Type-only imports follow the same layers (ak-0055).
- The private `raster/draw/` modules import only each other and the parent image and geometry types
  (ak-0064, [lint rules](../../eslint.config.mjs)).
- Runtime import cycles fail lint in the sources, scripts and tests (ak-0055).
- Write `import type` when every specifier is a type. Node type stripping loads the module for an
  inline `type` import, which can close a cycle that the cycle rule does not report (ak-0056).
- Use only erasable TypeScript syntax: no enums, namespaces or parameter properties (ak-0055).
- Only the `fonts` entry point needs Skia (ak-0015).
- Inline a private type whose name adds nothing to its single use (ak-0086).

### Documentation

- Only the index sits directly under `docs/`. Other pages go in a folder by purpose, and the root
  README stays short (ak-0065, ak-0066) with an install that works as written (ak-0101).
- Upgrade notes live in the GitHub release notes, not in the docs (ak-0105).
- Keep no anchors, aliases or notes that serve only earlier versions or layouts (ak-0111).

### Fixtures

- Fixtures are frozen references, so parity needs neither Python nor Aseprite (ak-0009, ak-0012).
  Change one only with a deliberate contract change, and record the source of the new reference
  ([fixture notes](../../node/tests/fixtures/README.md)).
- Prettier skips `node/tests/fixtures`, because the tests compare some of its text files byte for
  byte (ak-0018).

## Limits

- The generators of the Pillow and packed-atlas references are not in the tree; tag `v0.13.0` holds
  them ([fixture notes](../../node/tests/fixtures/README.md)).
- The suite was pruned to representative cases, so less common input combinations have reduced
  coverage (ak-0070).
