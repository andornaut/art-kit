# Build runner

<a name="builds-and-checks"></a>

## Builds

`build` runs a game's art build sets one at a time. The module uses only Node built-ins and spawns a process only for a `nodeBuild` step.

| Export                                                                               | Contract                                                                                                                                                                                                                  |
| ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `BuildSets`                                                                          | Set name to `{ build, needs?, outputs? }`. `needs` names the sets whose outputs it reads. `outputs` lists the files and directories the set writes.                                                                       |
| `buildOrder(sets, selected?)`                                                        | Each set after its needs, ties in declaration order. Selected sets run with everything downstream, not their needs. Unknown needs and cycles throw `RangeError`; unknown selected names throw an error named `UsageError` |
| `check: { paths, outputs?, static? }`                                                | SHA-256 before/after snapshot under each path (symlinks by target). Changes or unclaimed files throw `CheckError` with sorted `{ added, changed, removed, unclaimed? }` lists.                                            |
| `nodeBuild({ directory }, set)`                                                      | A build step running `node <directory>/<set>.ts build` with `process.execPath` and inherited stdio; throws `exit <status>` or `signal <name>`                                                                             |
| `buildCommand({ sets, check?, strictOrder?, modules?, usage?, log?, error? }, argv)` | `[--check] [SET...]`; resolves to 0, 1 for a failed self-check, a failing build, check differences or invalid build configuration, or 2 for a usage error                                                                 |

### Self-checks

`strictOrder: true` throws `Set <set> must be declared after <need>, which it needs` when a set precedes a declared dependency. A valid table that passes runs in declaration order. `modules: { directory, nonSets }` reconciles a directory of one module per set (`.ts`) with the table. It counts regular files and symlinks to regular files ending in `.ts`. The check lists each module that is neither a set nor in `nonSets`, each set or non-set without a module, and each name listed as both. Both checks are off by default. `buildCommand` skips them for a sole help flag and otherwise runs them before validating the arguments, so a failed self-check exits 1 even when the arguments also hold an unknown set.

### Command line

A sole `--help` or `-h` prints `usage` (or `Usage: [--check] [SET...]` when none is given) through `log`, which defaults to stdout, and returns 0 without running the self-checks. With other arguments either is an unknown option, exit 2.

`--check` must be the first argument and requires a configured `check`. Usage errors print the error and any supplied `usage` text through `error`, which defaults to stderr.

### Check modes

The snapshot check compares the tree before and after the rebuild without Git, so it works in a copy with no `.git`. It ignores differences that existed before the run and includes ignored files under the check paths: run it on a clean checkout to compare the rebuild with the committed outputs. Relative paths resolve against the working directory.

`outputs: true` catches stale outputs without Git: each set lists the files and directories it writes in `outputs`, and `static` lists hand-kept files under the check paths, such as a licence. After the rebuild, every file under the check paths must equal or sit inside one of them, or the check fails with it in `unclaimed`, printed as `!\tpath`. Every set's `outputs` count, selected or not, so a partial rebuild does not flag other sets' files. A file a set stopped writing therefore fails the check even though the rebuild left it unchanged. Nothing is deleted.

```ts
import { buildCommand, nodeBuild } from "@andornaut/art-kit/build/build";

const tools = { directory: "art/tools" };
process.exitCode = await buildCommand(
  {
    check: { outputs: true, paths: ["public/art"], static: ["public/art/fonts/OFL.txt"] },
    modules: { ...tools, nonSets: ["build", "pixel"] },
    sets: {
      sprites: { build: nodeBuild(tools, "sprites"), outputs: ["public/art/sprites"] },
      silhouettes: {
        build: nodeBuild(tools, "silhouettes"),
        needs: ["sprites"],
        outputs: ["public/art/silhouettes.json"],
      },
    },
    strictOrder: true,
    usage: "Usage: node art/tools/build.ts [--check] [SET...]",
  },
  process.argv.slice(2),
);
```

### Committed art validation

Use `--validate` in routine gates that ship committed art. The command hashes declared inputs
and shipped files, compares them with the committed receipt, and exits 1 when the evidence is
stale. It reports affected sets in build order and never runs producers.

Use `--plan` to print JSON with `changedInputs`, `changedOutputs`, `changedSets`,
`expectedOutputs`, `producersLaunched` (always zero) and ordered `sets`. It exits 0 when
it can compute a plan, including a clean plan with empty lists. It exits 1 when the
declarations or receipt cannot support scoped regeneration.

- Add `validation: { manifest, inputPaths }` to the existing build command. Choose independent
  source roots in `inputPaths` and shipped roots in `check.paths` so the checker can catch
  files missing from the ownership table. Put the receipt outside both sets of roots.
- Declare each group's source files or directories in `inputs` and exact generated files in
  `outputs`. Include producer code and data it reads. Use `sharedInputs` for inputs that affect
  every group and `check.static` for shipped files maintained by hand.
- Use `derivedInput: { paths, read }` for a deterministic string derived from source data.
  Include its paths in the independent input scan. For a font subset, `read` can return the
  JSON of the sorted required code points. A wording change that preserves the list leaves the
  font set clean. Keep font files, collector code, producer code and toolchain pins as raw inputs.
  A separate raw claim on the same path still tracks its bytes. The producer must consume the
  same value, and it must stay stable during regeneration. The plan reports sets with a changed
  value in `changedDerivedInputs`.
- If a hand-kept shipped file also provides a derived input, name the exact file in both
  `check.static` and `derivedInput.paths`. Validation rejects changed shipped bytes until
  `--regenerate` updates the receipt. The hand-kept file stays in place. Producers run only when
  the derived value or other declared inputs change. Other static output changes still require
  review and `--regenerate-all`.
- Use `needs` for downstream dependencies. A changed group's downstream groups also rebuild.
  For a generated file with multiple writers, list its complete set of writers in
  `sharedOutputs`. Those writers regenerate together in build order.
- When a downstream group reads only specific files from an upstream group, declare those exact
  files in `needsOutputs` keyed by the upstream group name. During `--regenerate`, the downstream
  group can be skipped when those files still match the receipt and have been verified unchanged.
  This preserves shared-writer order by using the conservative plan whenever possible work
  includes shared writers. If `--plan` returns `conditionalSets`, those sets are possible
  successors and will be evaluated during regeneration.
- Use `--regenerate` to rebuild the affected groups and update the receipt. Use
  `--regenerate-all` for the first receipt or after reviewing a change that affects the whole
  contract. The selected files must be recreated by their producers. Commit the receipt with
  the corresponding source and generated files.

Keep `--check` for a deliberate deterministic rebuild of selected sets or the whole tree.
