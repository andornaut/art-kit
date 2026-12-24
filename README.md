# Art Kit

[![Test](https://github.com/andornaut/art-kit/actions/workflows/test.yml/badge.svg?branch=main)](https://github.com/andornaut/art-kit/actions/workflows/test.yml)
[![Latest release](https://img.shields.io/github/v/release/andornaut/art-kit)](https://github.com/andornaut/art-kit/releases/latest)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

Art Kit provides TypeScript tools for generating pixel art, fonts, sprite sheets and atlases.
Use it to declare asset inputs and outputs, validate shipped assets, and rebuild affected groups.

## Install

Use Node 24.22.2 or newer. In your project, install the pinned release and its required peers.

```sh
version=1.1.0
npm install "https://github.com/andornaut/art-kit/releases/download/v$version/art-kit-$version.tgz" \
  pngjs@7.0.0 @jsquash/webp@1.5.0
node --input-type=module -e 'import { Grid } from "@andornaut/art-kit/build/grid"; console.log(typeof Grid)'
```

The smoke check prints `function`. See [using Art Kit](docs/guides/using-art-kit.md) for
checking a download, pinning the dependency and the optional peers.

## Documentation

- [Documentation index](docs/README.md)
- [Decision summaries](docs/summaries/README.md): the decisions that hold now, with their reasons, by topic
- [Asset declarations, selective rebuilds and validation](docs/reference/build-runner.md#committed-art-validation)
- [API reference](docs/reference/api-reference.md)
- [Development and releases](docs/guides/development.md)
- [Release notes](https://github.com/andornaut/art-kit/releases)

## Licence

[MIT](LICENSE) covers helper code. Consuming games retain their own art, font and content licences.
