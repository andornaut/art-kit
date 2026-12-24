# Packaging

Art-kit ships an ESM package with declarations and explicit build subpaths. Source checks use
container-backed Make targets. Release packaging uses committed source and produces a GitHub
release tarball.

Every Boolean that can be omitted, in options, parameters, fields, test tables, CLI options and
environment, defaults to false. Where callers usually want true, either keep the name and have them
pass true, name the other state with a positive word, such as `aliased` or `unhinted`, or use an
enum; avoid no, disable, skip and without prefixes and double negatives. Required Booleans,
computed state and external schemas are exempt.

Reference: [Boundaries](../reference/api-reference.md#boundaries), [Runtime and checks](../guides/development.md#runtime-and-checks), [Version and licence](../reference/package.md#version-and-licence), [Released dependency](../guides/using-art-kit.md#released-dependency), [API entry points](../reference/api-entry-points.md),
[container tooling](../../tests/container/README.md).

Decisions: [Checks and packaging](../summaries/checks-and-packaging.md), [Public API](../summaries/public-api.md).
