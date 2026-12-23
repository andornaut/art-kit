# Using Art Kit

## Try a released build

Use Node 24.22.2 or newer. Choose a version from [GitHub Releases](https://github.com/andornaut/art-kit/releases)
and download its tarball, `SOURCE_COMMIT` and `SHA256SUMS` into an empty scratch directory, for
example with `gh release download "v<version>" --repo andornaut/art-kit`. Replace the
example version below with the selected version. The commands read the commit of its release tag
from the repository with `git ls-remote`.

```sh
version=1.1.0
source_commit=$(git ls-remote https://github.com/andornaut/art-kit.git "refs/tags/v$version^{}" | cut -f1)
test -n "$source_commit" &&
  sha256sum -c SHA256SUMS &&
  test "$(cat SOURCE_COMMIT)" = "$source_commit" &&
  npm install "./art-kit-$version.tgz" pngjs@7.0.0 @jsquash/webp@1.5.0 &&
  node --input-type=module -e 'import { Grid } from "@andornaut/art-kit/build/grid"; console.log(typeof Grid)'
```

The smoke check prints `function`. In a consumer project, [pin the public release URL](#released-dependency)
and commit its lockfile. Install the [optional peers](../reference/package.md#runtime-and-peers) only for the APIs you use.

## Released dependency

Use the [release asset URL](../reference/package.md#release-asset) to pin the version
and its exact peers in the consumer project. Before changing the pin, read the upgrade notes for each
version in between in the [GitHub release notes](https://github.com/andornaut/art-kit/releases).
