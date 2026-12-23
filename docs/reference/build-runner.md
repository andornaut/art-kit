# Build runner

## Builds

`build` runs a game's art build sets one at a time. The module uses only Node built-ins and spawns a process only for a `nodeBuild` step.

| Export                                                                                            | Contract                                                                                                                                                                                                                  |
| ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `BuildSets`                                                                                       | Set name to `{ build, needs?, outputs?, inputs?, derivedInput?, needsOutputs? }`. See [committed art validation](#committed-art-validation) for input and output declarations.                                            |
| `buildOrder(sets, selected?)`                                                                     | Each set after its needs, ties in declaration order. Selected sets run with everything downstream, not their needs. Unknown needs and cycles throw `RangeError`; unknown selected names throw an error named `UsageError` |
| `check: { paths, outputs?, static? }`                                                             | SHA-256 before/after snapshot under each path (symlinks by target). With `--check`, a path still missing after the rebuild, a change or an unclaimed file exits 1; see [check modes](#check-modes).                       |
| `nodeBuild({ directory }, set)`                                                                   | A build step running `node <directory>/<set>.ts build` with `process.execPath` and inherited stdio; throws `exit <status>` or `signal <name>`                                                                             |
| `buildCommand({ sets, check?, validation?, strictOrder?, modules?, usage?, log?, error? }, argv)` | Runs `[--check] [SET...]` or a [receipt command](#command-line). Returns 0 on success, 1 on check, build, validation or configuration failure, and 2 on usage errors. Other errors propagate with their stack.            |

### Self-checks

`strictOrder: true` reports `Set <set> must be declared after <need>, which it needs` when a set precedes a declared dependency. A valid table that passes runs in declaration order. `modules: { directory, nonSets }` reconciles a directory of one module per set (`.ts`) with the table. It counts regular files and symlinks to regular files ending in `.ts`. The check lists each module that is neither a set nor in `nonSets`, each set or non-set without a module, and each name listed as both. Both checks are off by default. `buildCommand` skips them for a sole help flag and otherwise runs them before validating the arguments, so a failed self-check exits 1 even when the arguments also hold an unknown set.

### Command line

A sole `--help` or `-h` prints `usage` through `log`, which defaults to stdout, and returns 0
without running the self-checks. The default help lists `[SET...]`, adds `[--check]` when
`check` is configured and adds the four receipt commands when both `check` and `validation` are
configured. With other arguments either help flag exits 2.

`--check` must be the first argument and requires a configured `check`; after a set name it reports `--check must be the first argument` (exit 2). Usage errors print the error and any supplied `usage` text through `error`, which defaults to stderr.

`--validate`, `--plan`, `--regenerate` and `--regenerate-all` each require both `validation` and
`check`. Without `validation` the flag is an unknown option (exit 2); with `validation` but no
`check`, the command reports `validation needs check paths` and exits 1. Pass the flag on its
own, without set names (exit 2 otherwise). Expected validation failures, such as stale evidence
or an invalid declaration, print their message and exit 1. A failed producer exits 1 after its
stack and message, as in a build; a `nodeBuild` exit or signal failure prints only its message. Unexpected errors, including an
[incomplete rollback](#interrupted-regeneration), propagate with their stack.

### Check modes

A failed check prints one line per file, sorted by path: `A` (added), `D` (removed), `M` (changed) or `!` (unclaimed), a tab and the path, then a summary.

The snapshot check compares the tree before and after the rebuild without Git, so it works in a copy with no `.git`. It ignores differences that existed before the run and includes ignored files under the check paths: run it on a clean checkout to compare the rebuild with the committed outputs. Relative paths resolve against the working directory. A check path may be missing before the rebuild, but one still missing afterwards fails the check with `Check path <path> must exist after the rebuild`, so a mistyped path cannot pass without checking anything.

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

The receipt is the JSON file at `validation.manifest`; the option and the messages call it the
manifest. The four receipt commands take the current working directory as the checkout root, so
run them from the root of the checkout.

Use `--plan` to print JSON with `changedInputs`, `changedOutputs`, `changedSets`,
`expectedOutputs`, `producersLaunched` (always zero) and ordered `sets`. It exits 0 when
it can compute a plan, including a clean plan with empty lists. It exits 1 when the
declarations or receipt cannot support scoped regeneration.
`changedSets` names changed set declarations. `sets` and `expectedOutputs` include possible
downstream work, including any `conditionalSets` that regeneration may skip.

- Add `validation: { manifest, inputPaths }` to the existing build command. Choose independent
  source roots in `inputPaths` and shipped roots in `check.paths` so the checker can catch
  files missing from the ownership table. Put the receipt outside both sets of roots. Use
  checkout-relative paths with slash separators and no `.` or `..` segments. Fingerprint scans
  reject symlinks.
- Each validated set needs an `inputs` array and at least one exact generated file in `outputs`.
  Include the producer code and data it reads. Use an empty `inputs` array if the set has no raw
  inputs of its own. Use `sharedInputs` for inputs that affect every group and `check.static` for
  shipped files maintained by hand.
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
- Use `needs` to name upstream sets. A changed set selects its downstream sets. For each file
  with multiple writers, map the file path to its complete writer list in `sharedOutputs`.
  Those writers regenerate together in build order.
- When a downstream group reads only specific files from an upstream group, declare those exact
  files in `needsOutputs` keyed by the upstream group name. Each key must appear in `needs`,
  and its list must contain distinct files written by that upstream group. During `--regenerate`,
  the downstream group can be skipped when those files still match the receipt and have been
  verified unchanged.
  This preserves shared-writer order by using the conservative plan whenever possible work
  includes shared writers. If `--plan` returns `conditionalSets`, those sets are possible
  successors and will be evaluated during regeneration.
- Use `--regenerate` to rebuild the affected groups and update the receipt. Use
  `--regenerate-all` for the first receipt or after reviewing a change that affects the whole
  contract, such as a change to scan roots, the dependency graph or shared declarations.
  The selected files must be recreated by their producers. Commit the receipt with
  the corresponding source and generated files.

Keep `--check` for a deliberate deterministic rebuild of selected sets or the whole tree.

#### Interrupted regeneration

`--regenerate` and `--regenerate-all` hold the directory `<manifest>.lock` beside the receipt
for the whole run, so a second run fails with `Art regeneration already holds <manifest>.lock`
and a pointer to this section.
The new receipt is written in a `.art-validation-*` directory beside the receipt and renamed into
place.
Before a producer replaces an output, the command moves the existing file into a
`.art-output-backup-*` directory beside the receipt, at the same checkout-relative path. After
writing the receipt it removes the backups. When a producer or a receipt check fails, it moves
each backup back, deletes outputs that had no backup and removes the backup directory.

Before restoring a file or removing the backup directory, the command checks that the directory
is still the one it created, by device and inode, and otherwise fails with
`Art output backup directory changed`. It never overwrites a file already in the backup
(`Art output backup already exists`), and a restore whose backup file is gone fails with
`Missing art output backup`. When a rollback cannot finish, the error includes
`Art output rollback incomplete. Check backups at <directory>` and the backup directory stays.

A run that is killed or loses power leaves the lock and any backup directory behind. To recover,
make sure no regeneration is running, then:

1. Move each file under `.art-output-backup-*` back to the same path relative to the checkout,
   or restore committed outputs with `git restore`.
2. Delete the backup directory, any `.art-validation-*` directory beside the receipt and
   `<manifest>.lock`.
3. Run `--validate`, and `--regenerate` if it reports stale evidence.
