# Installation and releases

## Try a released build

Use Node 24.22.2 or newer. Choose a version from [GitHub Releases](https://github.com/andornaut/art-kit/releases)
and download its tarball, `SOURCE_COMMIT` and `SHA256SUMS` into a scratch directory. Replace the
example version and source SHA below with the selected version and its full release tag commit SHA.

```sh
version=0.42.0
source_commit=c8c2a0be8cb96334d3ca3d8fda2aa6af9b760298
sha256sum -c SHA256SUMS &&
  test "$(cat SOURCE_COMMIT)" = "$source_commit" &&
  npm install "./art-kit-$version.tgz" pngjs@7.0.0 @jsquash/webp@1.5.0 &&
  node --input-type=module -e 'import { Grid } from "@andornaut/art-kit/build/grid"; console.log(typeof Grid)'
```

The smoke check prints `function`. In a consumer project, [pin the public release URL](#released-dependency)
and commit its lockfile. Install the [optional peers](../reference/package.md#runtime-and-peers) only for the APIs you use.

## Released dependency

Use the [release asset URL and checksum](../reference/package.md#release-asset) to pin the version
and its exact peers in the consumer project.

### Upgrading to 0.42

- A hand-kept shipped file can also provide a [derived art input](../reference/build-runner.md#committed-art-validation).
  Declare its exact path in both `check.static` and `derivedInput.paths`. Use `--regenerate` to
  refresh its receipt and rebuild any affected groups. Existing receipts remain readable.

### Upgrading to 0.41

- Use [derived inputs](../reference/build-runner.md#committed-art-validation) to rebuild a set
  when an effective value changes. For example, use a font's required code points as its text
  input. Existing receipts remain readable.

### Upgrading to 0.40

- Opt into [committed art validation](../reference/build-runner.md#committed-art-validation)
  on the existing build command. Commit the initial receipt with the matching source and
  generated files. The routine `--validate` command runs no producers.
- Use `--plan` to inspect affected groups and `--regenerate` to rebuild them. Declare
  `needsOutputs` for a downstream group that consumes a known subset of upstream files.

### Upgrading to 0.39

- Use `encodeWoff2FromTables(tables)` from `build/woff2` to encode a map of authored TrueType
  tables. Art Kit assembles the table directory and checksums before encoding.

### Upgrading to 0.38

- Call `compareRgba(expected, actual)` with two decoded images. Remove the empty `backgrounds`
  options argument. Image validation, byte equality and dimension reporting are unchanged.

### Upgrading to 0.37

- Replace `fonts.fontCoverage(path)` with `fontCoverageOf(bytes)` from `build/fontCoverage`. Read the
  file in the caller. Glyph rasterization still checks coverage before drawing.
- Use `buildCommand` for art builds. The standalone `checkSets` and `runBuilds` exports are removed.
  Module checks discover `.ts` files, and `nodeBuild` runs each module with the `build` argument.
- GIFs use `loop: 0` and one duration per frame. Lossy WebP keeps the caller-selected quality and
  requires `method: 6`, `alphaQuality: 100` and `exact: false`.
- Image comparison reports exact byte equality and dimension mismatches. Pass `{ backgrounds: [] }`.
  Composite, channel and alpha statistics are removed.
- Linear-to-sRGB byte conversion uses `rounding: "half-up"`. Bitmap text accepts rejection or a
  fallback with an explicit absent-glyph policy. WOFF2 subsetting preserves the original version
  name record.

### Upgrading to 0.36

- `build/raster` adds `flippedImage`, `rgbaToFrame` (the inverse of `frameToRgba`; partial alpha
  throws) and `planeToRgba`, and exports the documented `clone`.
- `build/colour` adds `hex` (the inverse of `rgb`, six lowercase digits without `#`),
  `srgbToLinear`, `linearToSrgb` and `relativeLuminance`. `contrast` output is unchanged.
- The new subpath `build/fontCoverage` exports `fontCoverageOf(font)`, the cmap coverage of
  TrueType or OpenType bytes, without loading Skia.
- Peers, existing import paths and exported names are unchanged.

### Upgrading to 0.35

- 0.35.1 raises the exact optional peer `skia-canvas` from 4.0.0 to 4.0.1. Pin 4.0.1 alongside
  it; font output is unchanged under the existing fixtures.
- Drawing operations validate boxed bounds and stroke widths before writing pixels. Nonfinite
  values now throw `RangeError`; finite inputs keep their existing output.
- Font coverage honours declared table bounds, so malformed fonts that read past a table are
  rejected. Raster operations snapshot overlapping source views.
- Build module discovery checks file types and follows symlinks to files.
- Indexed PNG encoding allocates less; encoded bytes and decoded pixels are unchanged.
- Import paths and exported names are unchanged.

## Publish a release

Tag `v<version>` only after every required CI workflow has passed on the exact release commit on `main`. Use that commit's CI-built tarball, `SHA256SUMS` and `SOURCE_COMMIT` to run the [checksum and fresh-install commands](#try-a-released-build) before publishing the three files as release assets.

## Qualification handoff

For shared-workspace qualification, create the attempt under
`var/transactions/art-kit/<work-id>/<attempt>/` in the coordinator checkout. Use the exact original
message or operation ID when there is no work file. Record the ID, owner, attempt location, intended
consumer and expiry boundary in the existing work or operation record before creating the payload.

The handoff records the source revision, public artifact URL, checksum, peer pins and verification
result. Consumers install from the immutable release pin. After the transaction closes and the last
consumer finishes, close the payload link and remove the attempt, including copied archives,
temporary installs and full logs. Keep the compact outcome and its evidence links. If an exact
payload still serves an open consumer or evidence obligation, record its owner, purpose and removal
boundary.
