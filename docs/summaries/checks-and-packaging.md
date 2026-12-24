---
title: Checks and packaging
read-when: You change Make targets, container scripts, CI, Dependabot or how release files are built
updated: 2026-12-24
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
  scripts ([Makefile](../../Makefile)).
- Run every container as uid 19001 with a read-only root and at most four CPUs and 4 GiB of memory.
  They drop all capabilities. Checks mount their copy of the source read-only, and packing streams
  the commit in and takes the results out through `docker cp`. Only `make build` mounts a writable
  host directory, for its output (ak-0001, ak-0045, [pack script](../../scripts/pack.mts),
  [`stock`](../../tests/container/stock), [`check-stock`](../../tests/container/check-stock)).
- Use stock images, with no Dockerfile (ak-0026).
- Copy `tests/container/stock` verbatim from Game Kit, so every repository runs the same core
  (ak-0026, [container tooling](../../tests/container/README.md)).
- Keep source fingerprints out of the checks, which carry no more guards than the gate needs
  (ak-0027).

### Packaging

- `make pack` takes the source from the commit that `SOURCE_COMMIT` names, so uncommitted changes
  stay out of a release. `scripts/node-package.mts` comes from that commit too, but
  `scripts/pack.mts` and the admission script run from the working tree (ak-0046, [pack
  script](../../scripts/pack.mts)).
- `make build` refuses to replace `node/dist` when Git tracks it (ak-0046).
- The version lives in `node/package.json`, and the package is TypeScript only (ak-0009).

### CI and dependencies

- Changes confined to `docs/` skip the tests. A diff that CI cannot classify runs everything
  (ak-0041).
- The Markdown file list lives in `.markdownlint-cli2.yaml`, so local runs check the same files as
  CI (ak-0024).
- Dependabot checks each ecosystem weekly with a seven-day cooldown (ak-0061,
  [configuration](../../.github/dependabot.yml)).
- Vulnerable Markdown tool dependencies are patched with overrides scoped to the pinned CLI, until
  upstream resolves patched versions (ak-0025, [container
  tooling](../../tests/container/README.md)).

## Limits

- The root `lint:markdown` script runs on the host when called directly
  ([manifest](../../package.json)). Use `make lint`.
