# Development checks

Use these commands to check, build or package an Art Kit source checkout. For rebuilding a
consumer's assets, see the [build runner](../reference/build-runner.md#builds).

## Runtime and checks

See the [package requirements](../reference/package.md#runtime-and-peers) for the supported Node
version and peers. The checks, packaging and CI run the Node version in `.nvmrc`. The containers
install their own dependencies from `node/package-lock.json` with `npm ci`.

Run `make check` for the full package gate. Use `make lint` for formatting, ESLint, TypeScript, Markdown and ShellCheck, or `make test` to build and install the package, check its public imports and declarations, and run the Node tests. Only `make build` writes to the checkout, replacing ignored `node/dist`. It exits before launching Docker if Git tracks `node/dist` or any of its contents.

The source checks use the `typescript` and `@types/node` development pins in [the package manifest](../../node/package.json). Its `devDependencies` repeat the optional peers at their exact pins so `npm ci` installs them; the package check fails if a repeated pin differs from its peer pin. Lint runs `tsc --noEmit -p node/tsconfig.json`. Build and packaging use the same project to emit ESM and declarations.

Make runs `tests/container/check-stock` using the stock images named in `tests/container/images`: Node at the `.nvmrc` version and a pinned ShellCheck. One Node container installs the locked development and peer dependencies, downloads the Skia prebuild and uses a fresh scratch source tree for each Node phase. Lint adds separate Markdown and read-only ShellCheck containers. The shared `tests/container/stock` functions copy the Git-listed source into `/work` without Git metadata or credentials. Containers run as uid 19001 with a read-only root, four CPUs by default and bounded scratch. Node and Markdown containers use the network to install dependencies. Before each container starts, `tests/container/admit` refuses with exit status 75 unless the one-minute load is below twice the CPU count. The [Markdown tooling notes](../../tests/container/README.md) describe the locked dependencies.

For Make checks, set `CHECK_CPUS` to a decimal above zero and at most four to use fewer CPUs, `CHECK_MEMORY` to lower the memory limit (a Docker size such as `2g`; default and maximum 4 GiB), `CHECK_NOFILE` to change the open-file limit (default 256) and `CHECK_TIMEOUT_SECONDS` to change the run limit (default 900). `CHECK_WORK_SIZE` (default 2g), `CHECK_SCRATCH_SIZE` and `CHECK_TMP_SIZE` (default 1g each) size the `/work`, `/scratch` and `/tmp` tmpfs mounts. The shared helper rejects an invalid `CHECK_CPUS`, `CHECK_MEMORY` or `CHECK_TIMEOUT_SECONDS` before Docker starts.

Run `scripts/provision.sh --help` or `scripts/pack.sh --help` to see the required paths. Use
`node scripts/container.mts --help` to list both commands. Help exits before launching Docker.

Check, pack and provision containers have a 4 GiB memory ceiling. `scripts/provision.sh` and `scripts/pack.sh` run `scripts/container.mts` with host Node through type stripping, so the host needs a Node that runs `.mts` files without a flag; CI uses the `.nvmrc` version. Both run the same admission before launching Docker. Pack archives the packaging script and payload from the same committed revision. Their builds and downloads run in the Node image for the `.nvmrc` version, read from the committed revision when packing, as uid 19001 (`--user 19001:19001 -e HOME=/tmp`), with four CPUs, a read-only root and no network except while provisioning. Host paths are read-only bind mounts. Writable state lives in a per-run `/tmp` volume, outputs leave through `docker cp`, and owned containers and volumes are removed on exit.

| Command                                                 | Effect                                                                                                    |
| ------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `bash scripts/provision.sh <empty-directory>`           | Installs the locked dependencies from `node/package-lock.json` into `<empty-directory>/node/node_modules` |
| `bash scripts/pack.sh <node_modules> <empty-directory>` | Builds `art-kit-<version>.tgz`, `SOURCE_COMMIT` and `SHA256SUMS` from the committed `HEAD`                |

Formatting follows `.prettierrc`; `node/tests/fixtures` is excluded because the tests compare it byte for byte, and npm writes the lockfiles. Lint rules are in `eslint.config.mjs` and the shared `eslint.config.base.mjs`. ESLint layers the `node/src` areas, lowest first: `raster` imports no other area, `codecs` and `fonts` import `raster`, `atlas` imports `raster` and `codecs`, and `build` imports no other area. Type-only imports follow the same layers. In TypeScript sources, scripts and container checks, an import with only type specifiers must use `import type` so it does not load the module at runtime. `import-x/no-cycle` rejects runtime import cycles in `node/src`, `scripts`, `tests/container` and `node/tests`, and TypeScript `erasableSyntaxOnly` rejects parameter properties, enums and namespaces. On a branch push or pull request, CI runs `make lint` and the attribution scan. A newer Test run on the same branch or pull request cancels the older one; runs on `main` and tags are never cancelled. The verification job skips changes confined to `docs/` when CI can compare against the base commit. Changes outside `docs/`, including `README.md`, and events without a usable base also run `make test` with the `.nvmrc` Node version, then provision, pack and upload the committed release artifacts. Game projects test their own adapters and authored output; no game build is part of the package gate.
