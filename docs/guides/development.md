# Development and releases

Use these commands to check, build or package an Art Kit source checkout. For rebuilding a
consumer's assets, see the [build runner](../reference/build-runner.md#builds).

## Setup

```sh
npm ci --ignore-scripts && npm run prepare
```

This installs the root `package.json` tools and the pre-commit hook, which formats staged files with Prettier. The checks do not need it.

## Runtime and checks

The reasons behind these rules are in [Checks and packaging](../summaries/checks-and-packaging.md) and
[Source structure and fixtures](../summaries/source-structure-and-fixtures.md).

See the [package requirements](../reference/package.md#runtime-and-peers) for the supported Node
version and peers. The checks, packaging and CI run the Node version in `.nvmrc`. The containers
install their own dependencies with `npm ci`: the package's from `node/package-lock.json`, and
Prettier and markdownlint from the root `package-lock.json`.

Run `make check` for the full package gate. Use `make lint` for formatting, ESLint, TypeScript, Markdown and ShellCheck, or `make test` to build and install the package, check its public imports and declarations, and run the Node tests. Only `make build` writes to the checkout, replacing ignored `node/dist`. It exits before launching Docker if Git tracks `node/dist` or any of its contents.

The source checks use the `typescript` and `@types/node` development pins in [the package manifest](../../node/package.json). Its `devDependencies` repeat the optional peers at their exact pins so `npm ci` installs them; the package check fails if a repeated pin differs from its peer pin. Lint runs `tsc --noEmit -p node/tsconfig.json`. Build and packaging use the same project to emit ESM and declarations.

Make runs `tests/container/check-stock` using the stock images named in `tests/container/images`: Node at the `.nvmrc` version and ShellCheck pinned by digest. One Node container installs the locked development and peer dependencies, downloads the Skia prebuild and uses a fresh scratch source tree for each Node phase. Lint adds separate containers for Prettier with markdownlint, and for ShellCheck, which mounts the source read-only. The shared `tests/container/stock` functions copy the Git-listed source into `/work` without Git metadata or credentials. Containers run as uid 19001, or as the calling user for `make build` so that the caller owns the output, with a read-only root, four CPUs by default and bounded scratch. Every container but ShellCheck's uses the network to install dependencies. Before each container starts, `tests/container/admit` refuses with exit status 75 unless the one-minute load is below twice the CPU count. The [container tooling notes](../../tests/container/README.md) describe the locked dependencies.

`NODE_IMAGE` and `SHELLCHECK_IMAGE` replace the stock images, and `CHECK_ADMISSION` names another admission script. For Make checks other than `make pack`, set `CHECK_CPUS` to a decimal above zero and at most four to use fewer CPUs, `CHECK_MEMORY` to lower the memory limit (a Docker size such as `2g`; default and maximum 4 GiB), `CHECK_NOFILE` to change the open-file limit (default 256) and `CHECK_TIMEOUT_SECONDS` to change the run limit (default 900). `CHECK_WORK_SIZE` (default 2g), `CHECK_SCRATCH_SIZE` and `CHECK_TMP_SIZE` (default 1g each) size the `/work`, `/scratch` and `/tmp` tmpfs mounts. The shared helper rejects an invalid `CHECK_CPUS`, `CHECK_MEMORY` or `CHECK_TIMEOUT_SECONDS` before Docker starts.

Run one test file, or pass options to `node --test`, with `ARGS`. Write an option's value as `--option=value`:

```sh
make test ARGS="node/tests/draw.test.mjs"
make test ARGS="--test-name-pattern=arc"
```

`make pack OUT=<empty-directory>` writes `art-kit-<version>.tgz`, `SOURCE_COMMIT` and `SHA256SUMS` from the committed `HEAD`; uncommitted changes are left out. It builds the package and checks its imports and declarations, but does not run lint or the tests. It runs `scripts/pack.mts` with host Node through type stripping, so the host needs a Node that runs `.mts` files without a flag; CI uses the `.nvmrc` version. One container installs that commit's lockfile with network access, and a second packs offline. Both run admission first, then run as uid 19001 with four CPUs, 4 GiB of memory, a read-only root and a per-run `/tmp` volume. Dependencies pass between them through a host scratch directory. The containers, volumes and scratch directory are removed on exit.

`tests/container/check-stock` and `scripts/pack.mts` print their usage for `--help` or `-h`. They exit with status 2 for arguments they refuse and 75 when admission refuses; Make itself reports any failure as status 2.

Formatting follows `.prettierrc`; `node/tests/fixtures` is excluded because the tests compare it byte for byte, and npm writes the lockfiles. Lint rules are in `eslint.config.mjs` and the shared `eslint.config.base.mjs`. ESLint layers the `node/src` areas, lowest first: `raster` imports no other area, `codecs` and `fonts` import `raster`, `atlas` imports `raster` and `codecs`, and `build` imports no other area. Type-only imports follow the same layers. In TypeScript sources, scripts and container checks, an import with only type specifiers must use `import type` so it does not load the module at runtime. `import-x/no-cycle` rejects runtime import cycles in `node/src`, `scripts`, `tests/container` and `node/tests`, and TypeScript `erasableSyntaxOnly` rejects parameter properties, enums and namespaces. On a branch push or pull request, CI runs `make lint` and the attribution scan. A newer Test run on the same branch or pull request cancels the older one; runs on `main` and tags are never cancelled. The verification job skips changes confined to `docs/` when CI can compare against the base commit. Changes outside `docs/`, including `README.md`, and events without a usable base also run `make test` with the `.nvmrc` Node version, then provision, pack and upload the committed release artifacts. Game projects test their own adapters and authored output; no game build is part of the package gate.

## Publish a release

Run these steps from a checkout whose `origin` is the GitHub repository. Release tags are annotated
and never move.

1. Choose the semantic version. In the release commit, set `version` in `node/package.json`, both
   root `version` fields in `node/package-lock.json` and the example `version=` in
   [README.md](../../README.md) and in [Try a released build](using-art-kit.md#try-a-released-build), together
   with the changes, docs and work records it ships.
2. Fast-forward `main` to the release commit and push it. Record its SHA as `sha`.
3. Wait until every required CI workflow has passed on that exact commit, using
   `gh run list --branch main --commit "$sha"`. Fix forward and start again on any failure.
4. Download the artifacts that the Test workflow run from step 3 built into an empty scratch
   directory with `gh run download <run-id> --name "art-kit-$sha" --dir <scratch-directory>`.
5. Tag the commit and push the tag with `git tag -a "v$version" -m "Art Kit $version" "$sha"` and
   `git push origin "v$version"`.
6. In the scratch directory, run the [checksum and fresh-install commands](using-art-kit.md#try-a-released-build).
   They derive `source_commit` from the pushed tag with `git ls-remote`, so they also confirm that
   the tag names the commit CI built.
7. Publish the tarball, `SHA256SUMS` and `SOURCE_COMMIT` as the release assets with
   `gh release create "v$version" --verify-tag --title "Art Kit $version" --notes-file <notes>`
   followed by the three file paths. The notes list what changed and any upgrade steps consumers
   need.
