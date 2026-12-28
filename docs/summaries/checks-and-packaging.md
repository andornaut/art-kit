---
title: Checks and packaging
read-when: You change Make targets, container scripts, CI, Dependabot or how release files are built
---

## Current state

`make check`, `lint`, `test` and `build` run in stock Docker images through
`tests/container/check-stock`. `make pack` builds the release tarball, `SOURCE_COMMIT` and
`SHA256SUMS` from the committed `HEAD`. CI runs lint on each push and pull request, and also tests
and packs when a file outside `docs/` changed. [Development and releases](../guides/development.md)
has the commands, limits and release steps.

## Decisions

### Containers

- Run checks through Make, because it runs them in containers. A Make target may delegate to npm
  scripts, as the format check does ([`format`](../../tests/container/format)).
- Run every container as uid 19001 with a read-only root and at most four CPUs and 4 GiB of memory.
  `make build` runs as the calling user instead, which owns the output, and refuses root
  ([ak-0130](../work/ak-0130.md)).
  They drop all capabilities. Checks mount their copy of the source read-only, and packing streams
  the commit in and takes the results out through `docker cp`. Only `make build` mounts a writable
  host directory, for its output (ak-0001, ak-0045, [pack script](../../scripts/pack.mts),
  [`stock`](../../tests/container/stock), [`check-stock`](../../tests/container/check-stock)).
- `CHECK_CPUS` can only lower the CPU limit. A value that is not above zero and at most four stops
  the check before Docker starts (ak-0073, ak-0106).
- Use stock images, with no Dockerfile (ak-0026).
- Copy `tests/container/stock` verbatim from Game Kit, so every repository runs the same core
  (ak-0026, [container tooling](../../tests/container/README.md)).
- The helper times each run itself instead of using `timeout(1)`, so that an interrupt stops and
  removes the container at once (ak-0107).
- Before each container starts, `tests/container/admit`, a copy of the games' script, exits 75
  unless the one-minute load is below twice the CPU count. The limit is Delivery Kit's
  default (ak-0120). It refuses rather than waits (ak-0121).
- Keep source fingerprints out of the checks, which carry no more guards than the gate needs
  (ak-0027).

### Tool versions

- `.nvmrc` is the one place that names the Node version of the checks, packaging and CI (ak-0105).
  The package minimum is a separate pin in `node/package.json` and its lockfile
  ([ak-0129](../work/ak-0129.md)).
- Checks install the working tree's lockfiles and packing the committed one, with `npm ci`.
  The `devDependencies` of `node/package.json` repeat the optional peers at their exact pins, because `npm ci` does not
  install optional peers. The package check fails when an installed version differs from its pin
  (ak-0105).
- Vulnerable Markdown tool dependencies are patched with overrides, until upstream resolves patched
  versions (ak-0025, [container tooling](../../tests/container/README.md)). The override key names
  the exact CLI version, so change it together with the CLI pin (ak-0074).
- The [Test workflow](../../.github/workflows/test.yml) pins actions by exact version tag (ak-0079).
- Dependabot checks GitHub Actions and both npm manifests weekly with a seven-day cooldown, but not
  the images in `tests/container/images` (ak-0061,
  [configuration](../../.github/dependabot.yml)).

### Packaging

- `make pack` takes the source from the commit that `SOURCE_COMMIT` names, so uncommitted changes
  stay out of a release. `scripts/node-package.mts`, `.nvmrc` and the lockfile
  come from that commit too, but `scripts/pack.mts` and the admission script run from the working tree (ak-0046, [pack
  script](../../scripts/pack.mts)).
- Check a downloaded release against `SHA256SUMS` and the commit of its tag before installing it
  (ak-0096). The commands read that commit with `git ls-remote`, so they also work without a clone
  (ak-0105, [steps](../guides/using-art-kit.md#try-a-released-build)).
- `make build` refuses to replace `node/dist` when Git tracks it (ak-0046).
- `--help` prints the usage of the pack and check scripts before any container starts (ak-0091,
  [pack script](../../scripts/pack.mts), [`check-stock`](../../tests/container/check-stock)).
- The version lives in `node/package.json`, and there is no Python package (ak-0009).
- The package check imports every public path except `build/fonts` with the optional peers removed,
  so an export that loads one on import fails (ak-0082, [script](../../scripts/node-package.mts)).

### CI

- Changes confined to `docs/` skip the tests. A diff that CI cannot classify runs everything
  (ak-0041).
- The Markdown file list lives in `.markdownlint-cli2.yaml`, so local runs check the same files as
  CI (ak-0024).

## Limits

- TypeScript stays at 6.0.3 until the TypeScript ESLint peer range admits a newer release (ak-0090).
- The stock Node image is named by version, without a digest (ak-0105).
- The root `lint:markdown` and `lint:node` scripts run on the host when called directly
  ([manifest](../../package.json)). Use `make lint`.
