# art-kit

[![Test](https://github.com/andornaut/art-kit/actions/workflows/test.yml/badge.svg?branch=main)](https://github.com/andornaut/art-kit/actions/workflows/test.yml)
[![Latest release](https://img.shields.io/github/v/release/andornaut/art-kit)](https://github.com/andornaut/art-kit/releases/latest)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

Art Kit provides TypeScript tools for generating pixel art, fonts, sprite sheets and atlases.
Use it to declare asset inputs and outputs, validate shipped assets, and rebuild affected groups.

<a name="try-a-released-build"></a>
<a name="released-dependency"></a>
<a name="version-and-licence"></a>
<a name="upgrading-to-035"></a>

## Install

Use Node 24.22.2 or newer. In your project, install the pinned release and its required peers.

```sh
version=0.42.0
npm install "https://github.com/andornaut/art-kit/releases/download/v$version/art-kit-$version.tgz" \
  pngjs@7.0.0 @jsquash/webp@1.5.0
node --input-type=module -e 'import { Grid } from "@andornaut/art-kit/build/grid"; console.log(typeof Grid)'
```

The smoke check prints `function`. See the [installation guide](docs/guides/installation-and-releases.md)
for verifying release checksums and pinning the dependency, and the
[release notes](https://github.com/andornaut/art-kit/releases) for upgrading.

<a name="boundaries"></a>
<a name="pixel-frames-and-images"></a>
<a name="encoders-and-atlases"></a>
<a name="development-image-comparison"></a>
<a name="bitmap-text"></a>
<a name="fonts"></a>
<a name="woff2-fonts"></a>
<a name="subsetting"></a>
<a name="builds"></a>
<a name="self-checks"></a>
<a name="command-line"></a>
<a name="check-modes"></a>
<a name="runtime-and-checks"></a>

## Documentation

- [Documentation index](docs/README.md)
- [Asset declarations, selective rebuilds, and validation](docs/reference/build-runner.md#committed-art-validation)
- [API reference](docs/reference/api-reference.md)
