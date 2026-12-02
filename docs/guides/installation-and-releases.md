# Installation and releases

## Try a released build

Use Node 24.22.2 or newer. Choose a version from [GitHub Releases](https://github.com/andornaut/art-kit/releases)
and download its tarball, `SOURCE_COMMIT` and `SHA256SUMS` into a scratch directory. Run the following
there, replacing the example version with the one you downloaded.

```sh
version=0.35.1
sha256sum -c SHA256SUMS &&
  npm install "./art-kit-$version.tgz" pngjs@7.0.0 @jsquash/webp@1.5.0 &&
  node --input-type=module -e 'import { Grid } from "@andornaut/art-kit/build/grid"; console.log(typeof Grid)'
```

The smoke check prints `function`. In a consumer project, [pin the public release URL](#released-dependency)
and commit its lockfile. Install the [optional peers](../reference/package.md#runtime-and-peers) only for the APIs you use.

## Released dependency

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

Use the [release asset URL and checksum](../reference/package.md#release-asset) to pin the version
and its exact peers in the consumer project.

Tag `v<version>` only after every required CI workflow has passed on the exact release commit on `main`. Use that commit's CI-built tarball, `SHA256SUMS` and `SOURCE_COMMIT` to run the [checksum and fresh-install commands](#try-a-released-build) before publishing the three files as release assets.
