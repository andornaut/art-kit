# art-kit

[![Test](https://github.com/andornaut/art-kit/actions/workflows/test.yml/badge.svg?branch=main)](https://github.com/andornaut/art-kit/actions/workflows/test.yml)
[![Latest release](https://img.shields.io/github/v/release/andornaut/art-kit)](https://github.com/andornaut/art-kit/releases/latest)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

Shared TypeScript tools for scripted pixel art, image and font processing, sprite sheets, atlases,
and asset builds. Art-kit ships as the ESM package `@andornaut/art-kit` through GitHub Releases.
Source lives in `node/src` under `raster`, `codecs`, `atlas`, `fonts` and `build`.

Browse the [documentation](docs/README.md), [design areas](docs/design/README.md), or
[work items](docs/work/README.md).

- [API reference](docs/reference/api-reference.md) covers <a name="boundaries"></a>[package boundaries](docs/reference/api-reference.md#boundaries), <a name="pixel-frames-and-images"></a>[pixel frames and images](docs/reference/api-reference.md#pixel-frames-and-images), <a name="encoders-and-atlases"></a>[encoders and atlases](docs/reference/api-reference.md#encoders-and-atlases), and <a name="development-image-comparison"></a>[image comparison](docs/reference/api-reference.md#development-image-comparison).
- Font APIs cover <a name="bitmap-text"></a>[bitmap text](docs/reference/api-reference.md#bitmap-text), <a name="fonts"></a>[font rendering](docs/reference/api-reference.md#fonts), and <a name="woff2-fonts"></a>[WOFF2 fonts](docs/reference/api-reference.md#woff2-fonts) with <a name="subsetting"></a>[subsetting](docs/reference/api-reference.md#subsetting).
- Build documentation covers <a name="builds"></a>[the build runner](docs/reference/build-runner.md#builds), <a name="self-checks"></a>[self-checks](docs/reference/build-runner.md#self-checks), <a name="command-line"></a>[the command line](docs/reference/build-runner.md#command-line), <a name="check-modes"></a>[check modes](docs/reference/build-runner.md#check-modes), and <a name="runtime-and-checks"></a>[runtime and package checks](docs/guides/development-checks.md#runtime-and-checks).
- Release documentation covers <a name="try-a-released-build"></a>[trying a released build](docs/guides/installation-and-releases.md#try-a-released-build), <a name="version-and-licence"></a>[version and licence](docs/reference/package.md#version-and-licence), <a name="released-dependency"></a>[pinning and publishing a release](docs/guides/installation-and-releases.md#released-dependency), and <a name="upgrading-to-035"></a>[upgrading to 0.36](docs/guides/installation-and-releases.md#upgrading-to-036).
