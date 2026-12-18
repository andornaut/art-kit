# Packaging

Art-kit ships an ESM package with declarations and explicit build subpaths. Source checks use
container-backed Make targets. Release packaging uses committed source and produces a GitHub
release tarball.

Every Boolean that can be omitted, in options, parameters, fields, test tables, CLI options and
environment, defaults to false. Where callers usually want true, either keep the name and have them
pass true, name the other state with a positive word, such as `aliased` or `unhinted`, or use an
enum; avoid no, disable, skip and without prefixes and double negatives. Required Booleans,
computed state and external schemas are exempt.

Reference: [Boundaries](../reference/api-reference.md#boundaries), [Runtime and checks](../guides/development-checks.md#runtime-and-checks), [Version and licence](../reference/package.md#version-and-licence), [Released dependency](../guides/installation-and-releases.md#released-dependency), [API entry points](../reference/api-entry-points.md),
[container tooling](../../tests/container/README.md).

## Work items

| ID      | Title                                                        | Link                             |
| ------- | ------------------------------------------------------------ | -------------------------------- |
| ak-0001 | Run every container as uid 19001 with read-only host mounts  | [ak-0001.md](../work/ak-0001.md) |
| ak-0007 | Move container orchestration into a TypeScript module        | [ak-0007.md](../work/ak-0007.md) |
| ak-0009 | Release TypeScript only and remove the Python package        | [ak-0009.md](../work/ak-0009.md) |
| ak-0011 | Remove public exports neither game imports                   | [ak-0011.md](../work/ak-0011.md) |
| ak-0018 | Run Prettier and ESLint in the check container               | [ak-0018.md](../work/ak-0018.md) |
| ak-0023 | Remove unused public surface                                 | [ak-0023.md](../work/ak-0023.md) |
| ak-0024 | Add Markdown, ShellCheck and attribution CI gates            | [ak-0024.md](../work/ak-0024.md) |
| ak-0025 | Adopt the Make and isolated container check interface        | [ak-0025.md](../work/ak-0025.md) |
| ak-0026 | Run Make and CI checks in stock images                       | [ak-0026.md](../work/ak-0026.md) |
| ak-0027 | Remove internal source fingerprint checks                    | [ak-0027.md](../work/ak-0027.md) |
| ak-0029 | Prune redundant test cases                                   | [ak-0029.md](../work/ak-0029.md) |
| ak-0034 | Add canonical build entry points                             | [ak-0034.md](../work/ak-0034.md) |
| ak-0035 | Remove the flat import aliases                               | [ak-0035.md](../work/ak-0035.md) |
| ak-0041 | Adopt the design and work file convention                    | [ak-0041.md](../work/ak-0041.md) |
| ak-0042 | Record every user request as a work file                     | [ak-0042.md](../work/ak-0042.md) |
| ak-0045 | Cap Art-kit containers at 4 GiB                              | [ak-0045.md](../work/ak-0045.md) |
| ak-0046 | Harden Art-kit build tooling and asset output validation     | [ak-0046.md](../work/ak-0046.md) |
| ak-0047 | Simplify PNG filtering and package tooling                   | [ak-0047.md](../work/ak-0047.md) |
| ak-0050 | Standardize Art-kit checks on Make                           | [ak-0050.md](../work/ak-0050.md) |
| ak-0051 | Correct the Art-kit documentation                            | [ak-0051.md](../work/ak-0051.md) |
| ak-0052 | Refactor the Art-kit source structure                        | [ak-0052.md](../work/ak-0052.md) |
| ak-0053 | Apply the approved Art-kit interface proposals               | [ak-0053.md](../work/ak-0053.md) |
| ak-0054 | Finish the error wording and release Art-kit 0.34.0          | [ak-0054.md](../work/ak-0054.md) |
| ak-0055 | Adopt the shared source-structure policy                     | [ak-0055.md](../work/ak-0055.md) |
| ak-0056 | Reject inline type-only imports that load a module           | [ak-0056.md](../work/ak-0056.md) |
| ak-0057 | Apply the straightforward Art-kit review fixes               | [ak-0057.md](../work/ak-0057.md) |
| ak-0060 | Align Art-kit docs with current source                       | [ak-0060.md](../work/ak-0060.md) |
| ak-0061 | Add Art-kit Dependabot coverage                              | [ak-0061.md](../work/ak-0061.md) |
| ak-0063 | Add Dependabot coverage for Markdown lint tooling            | [ak-0063.md](../work/ak-0063.md) |
| ak-0064 | Group cohesive Art-kit internals                             | [ak-0064.md](../work/ak-0064.md) |
| ak-0065 | Organize Art-kit documentation for navigation                | [ak-0065.md](../work/ak-0065.md) |
| ak-0066 | Group Art-kit documentation by purpose                       | [ak-0066.md](../work/ak-0066.md) |
| ak-0067 | Release Art-kit 0.35.0                                       | [ak-0067.md](../work/ak-0067.md) |
| ak-0068 | Pin skia-canvas 4.0.1 and release Art-kit 0.35.1             | [ak-0068.md](../work/ak-0068.md) |
| ak-0069 | Audit the Art-kit documentation                              | [ak-0069.md](../work/ak-0069.md) |
| ak-0070 | Prune redundant Art-kit tests                                | [ak-0070.md](../work/ak-0070.md) |
| ak-0072 | Close disposable package qualification handoffs              | [ak-0072.md](../work/ak-0072.md) |
| ak-0073 | Allow a capped CPU override for stock checks                 | [ak-0073.md](../work/ak-0073.md) |
| ak-0074 | Align the Markdown lint override with its installed version  | [ak-0074.md](../work/ak-0074.md) |
| ak-0075 | Update Node tooling pins to 24.23.0                          | [ak-0075.md](../work/ak-0075.md) |
| ak-0076 | Update Markdown lint tooling to CLI 0.24.2                   | [ak-0076.md](../work/ak-0076.md) |
| ak-0077 | Add verified workflow and licence badges                     | [ak-0077.md](../work/ak-0077.md) |
| ak-0078 | Add the public release badge                                 | [ak-0078.md](../work/ak-0078.md) |
| ak-0079 | Update setup-node in the Test workflow                       | [ak-0079.md](../work/ak-0079.md) |
| ak-0084 | Release Art-kit 0.36.0                                       | [ak-0084.md](../work/ak-0084.md) |
| ak-0085 | Update Node tooling pins to 24.24.0                          | [ak-0085.md](../work/ak-0085.md) |
| ak-0086 | Remove unnecessary internal TypeScript interfaces            | [ak-0086.md](../work/ak-0086.md) |
| ak-0088 | Remove unused Art Kit option variants                        | [ak-0088.md](../work/ak-0088.md) |
| ak-0089 | Document the unreleased Art Kit cleanup                      | [ak-0089.md](../work/ak-0089.md) |
| ak-0090 | Upgrade Art Kit development tooling                          | [ak-0090.md](../work/ak-0090.md) |
| ak-0091 | Make packaging help safe and discoverable                    | [ak-0091.md](../work/ak-0091.md) |
| ak-0092 | Correct Art Kit documentation and release navigation         | [ak-0092.md](../work/ak-0092.md) |
| ak-0093 | Release Art Kit 0.37.0                                       | [ak-0093.md](../work/ak-0093.md) |
| ak-0096 | Verify release source before installation                    | [ak-0096.md](../work/ak-0096.md) |
| ak-0101 | Align Art Kit documentation with the shared kit layout       | [ak-0101.md](../work/ak-0101.md) |
| ak-0102 | Apply the uncontroversial project review fixes               | [ak-0102.md](../work/ak-0102.md) |
| ak-0105 | Lock check dependencies, pin Node once and trim release docs | [ak-0105.md](../work/ak-0105.md) |
| ak-0106 | Adopt Game Kit's canonical container helper                  | [ak-0106.md](../work/ak-0106.md) |
| ak-0107 | Adopt Game Kit's interruptible container timeout             | [ak-0107.md](../work/ak-0107.md) |
| ak-0108 | Commit the installed Coordination Kit skills                 | [ak-0108.md](../work/ak-0108.md) |
| ak-0109 | Drop the shipment work-file field                            | [ak-0109.md](../work/ak-0109.md) |
| ak-0110 | Drop the qualification handoff                               | [ak-0110.md](../work/ak-0110.md) |
| ak-0111 | Drop legacy link anchors and migration hints                 | [ak-0111.md](../work/ak-0111.md) |
| ak-0112 | Default every Boolean option to false                        | [ak-0112.md](../work/ak-0112.md) |
| ak-0113 | Default internal Booleans to false                           | [ak-0113.md](../work/ak-0113.md) |
| ak-0114 | Name inverted Booleans with positive words                   | [ak-0114.md](../work/ak-0114.md) |
| ak-0115 | Allow explicit true for default-false Booleans               | [ak-0115.md](../work/ak-0115.md) |
