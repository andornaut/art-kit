---
title: Art builds
read-when: You change the build runner, its check modes or how a game declares its build sets
---

## Current state

A game gives `buildCommand` a table of build sets. The runner orders them by their needs and runs
them one at a time, with every set downstream of a selected one. Routine gates use `--validate`,
which compares the inputs and shipped files with a committed receipt and runs no producer.
`--regenerate` rebuilds the affected sets and updates the receipt. `--check` rebuilds and compares
the files under the check paths before and after. The [build runner
reference](../reference/build-runner.md) covers the options, receipts and recovery.

## Decisions

### Receipts

- Validate committed art without a rebuild, so that a routine gate stays cheap, and keep targeted
  and full rebuilds as separate commands (ak-0098).
- Scan `inputPaths` and `check.paths` independently of the set table, so that a file missing from
  the table is reported as unclaimed (ak-0098,
  [declarations](../reference/build-runner.md#committed-art-validation)).
- Declare an input as derived when a producer uses only a value read from it, such as the characters
  a font needs. A change that keeps the value then runs no producer, unless a raw input also
  claims the file (ak-0098, [declarations](../reference/build-runner.md#committed-art-validation)).
  A derived input cannot name a path in the output scan roots, so generated outputs stay out of it
  (ak-0099).
- The one exception is a hand-kept shipped file, which can feed a derived input when
  `check.static` and `derivedInput.paths` both name that exact file. A changed file fails
  validation until `--regenerate` updates the receipt. Other changed static files need `--regenerate-all` after a review (ak-0099).
- `needsOutputs` lets `--regenerate` skip a downstream set when the exact files it reads did not
  change. Nothing is skipped when any possible work includes a file with several writers, because a
  later set may need an earlier co-writer to run again (ak-0098,
  [code](../../node/src/build/validation.ts)).
- Expected failures, such as stale evidence, a corrupt receipt or an invalid declaration, print a
  message and exit 1. Other errors keep their stack, except those from a derived input's `read`,
  which print only a message ([code](../../node/src/build/validation.ts)). An incomplete rollback
  keeps its stack and the backup directory (ak-0103).
- A receipt without `derivedInputs` is a current shape. A receipt with another `schema` is rejected,
  not migrated (ak-0111, [code](../../node/src/build/receipt.ts)).

### Checks

- Checks compare snapshots of the files and do not use Git (ak-0017, ak-0049), so they work in a
  copy without `.git` ([check modes](../reference/build-runner.md#check-modes)).
- A check path that is still missing after the rebuild fails `--check`, so a mistyped path cannot
  pass it (ak-0103, [check modes](../reference/build-runner.md#check-modes)).
- Sets declare their outputs, because a rebuild alone does not show that a producer stopped writing
  a file. With `outputs: true` the check fails on each file that no output or static entry claims,
  and deletes nothing (ak-0038).
- A partial rebuild counts the outputs of every set, so it does not report the files of sets it did
  not run (ak-0038, [check modes](../reference/build-runner.md#check-modes)).

### Runner

- The runner imports only Node built-ins and its own modules (ak-0017).
- `buildCommand` is the only exported way to run a table; the self-checks and the plain runner stay
  private because no game calls them (ak-0087).
- `nodeBuild` runs a TypeScript module named after its set with the argument `build`, the only form
  the games use (ak-0088).
- The table self-checks, `strictOrder` and `modules`, are opt-in, so tables whose sets build in
  process keep working (ak-0021).
- The `modules` self-check counts only `.ts` files, symlinks to files included (ak-0057).

## Limits

- The comparison in `--check` ignores differences that existed before the run, though
  `outputs: true` still reports unclaimed files that were already there. It includes files Git
  ignores, so run it on a clean checkout
  ([check modes](../reference/build-runner.md#check-modes)).
- A killed regeneration leaves its lock and backups behind, and recovery is manual
  ([steps](../reference/build-runner.md#interrupted-regeneration), ak-0103).
