# Container tooling

- `check-stock ACTION [ARGUMENTS]` runs `check`, `lint`, `test` or `build` for Make and CI; `test` takes test files and `node --test` options.
- `stock` is the shared container library, copied verbatim from [GitHub Config Drift](https://github.com/andornaut/github-config-drift) `configs/container/stock`; do not edit it here.
- `images` names the stock images: Node at the version in the repository's `.nvmrc` and a pinned ShellCheck.
- `admit`, a copy of the games' script, refuses a container start with exit status 75 unless the one-minute load is below twice the CPU count (`nproc`).
- `node ACTION` installs `node/package-lock.json` with `npm ci` and runs the Node phases through `check-node.mts` in one container.
- `format` installs the root `package-lock.json` and runs the Prettier check and Markdown lint.

The root lockfile installs `markdownlint-cli2@0.25.0` with patched versions of
[re2js](https://github.com/advisories/GHSA-gg6h-894w-4m9c) (`2.9.1`) and
[KaTeX](https://github.com/advisories/GHSA-238p-pmpm-9mq7) (`0.19.1`).
The manifest's override is scoped to `markdownlint-cli2@0.25.0`.
