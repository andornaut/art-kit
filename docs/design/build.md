# Build

`build` runs a game's art build sets one at a time in dependency order and uses only Node built-ins.
`buildCommand` handles `[--check] [SET...]` and `--help`, and `nodeBuild` runs a set in its own Node
process. Opt-in self-checks reconcile the declared order and a modules directory with the set table.
The `--check` flag compares a snapshot of the check paths before and after the rebuild.
With `outputs: true`, the check also fails on any file under the check paths that no set's
`outputs` or `check.static` claims. The check never deletes files.

Use committed art validation in routine gates and regenerate affected build sets when their
inputs change. The committed receipt ties the source inventory to the shipped files.
[Build runner reference](../reference/build-runner.md#committed-art-validation).

## Work items

| ID      | Title                                                             | Link                             |
| ------- | ----------------------------------------------------------------- | -------------------------------- |
| ak-0017 | Add the build subpath with a byte-snapshot check                  | [ak-0017.md](../work/ak-0017.md) |
| ak-0021 | Add build self-checks, nodeBuild, --help and an index check mode  | [ak-0021.md](../work/ak-0021.md) |
| ak-0038 | Declare build outputs and fail on unclaimed files                 | [ak-0038.md](../work/ak-0038.md) |
| ak-0049 | Remove Git-index checks from art builds                           | [ak-0049.md](../work/ak-0049.md) |
| ak-0098 | Validate committed art without a routine rebuild                  | [ak-0098.md](../work/ak-0098.md) |
| ak-0099 | Scope regeneration for hand-kept art inputs                       | [ak-0099.md](../work/ak-0099.md) |
| ak-0100 | Verify selective art regeneration in Ada the Navigator            | [ak-0100.md](../work/ak-0100.md) |
| ak-0103 | Harden art build checks, receipt errors and regeneration recovery | [ak-0103.md](../work/ak-0103.md) |
