# Installation and releases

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

## Publish a release

Run these steps from a checkout whose `origin` is the GitHub repository. Release tags are annotated
and never move.

1. Choose the semantic version. In the release commit, set `version` in `node/package.json`, both
   root `version` fields in `node/package-lock.json` and the example `version=` in
   [README.md](../../README.md) and in [Try a released build](#try-a-released-build), together
   with the changes, docs and work records it ships.
2. Fast-forward `main` to the release commit and push it. Record its SHA as `sha`.
3. Wait until every required CI workflow has passed on that exact commit, using
   `gh run list --branch main --commit "$sha"`. Fix forward and start again on any failure.
4. Download the artifacts that the Test workflow run from step 3 built into an empty scratch
   directory with `gh run download <run-id> --name "art-kit-$sha" --dir <scratch-directory>`.
5. Tag the commit and push the tag with `git tag -a "v$version" -m "Art Kit $version" "$sha"` and
   `git push origin "v$version"`.
6. In the scratch directory, run the [checksum and fresh-install commands](#try-a-released-build).
   They derive `source_commit` from the pushed tag with `git ls-remote`, so they also confirm that
   the tag names the commit CI built.
7. Publish the tarball, `SHA256SUMS` and `SOURCE_COMMIT` as the release assets with
   `gh release create "v$version" --verify-tag --title "Art Kit $version" --notes-file <notes>`
   followed by the three file paths. The notes list what changed and any upgrade steps consumers
   need.
