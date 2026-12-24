---
title: Art builds
read-when: You change the build runner, its check modes or how a game declares its build sets
updated: 2026-12-24
---

## Current state

A game gives `buildCommand` a table of build sets. The runner orders them by their needs and runs
them one at a time, with every set downstream of a selected one. `--regenerate` can skip a
downstream set when the exact files it reads did not change. `--check` rebuilds and compares the
files under the check paths before and after. Routine gates use `--validate` instead, which compares
the committed receipt without running producers. The [build runner
reference](../reference/build-runner.md) covers the options, receipts and recovery.

## Decisions

- The runner imports only Node built-ins (ak-0017).
- Checks compare snapshots of the files and do not use Git (ak-0017, ak-0049), so they work in a
  copy without `.git` ([check modes](../reference/build-runner.md#check-modes)).
- Sets declare their outputs, because a rebuild alone does not show that a producer stopped writing
  a file. With `outputs: true` the check fails on each file that no output or static entry claims,
  and deletes nothing (ak-0038).
- A partial rebuild counts the outputs of every set, so it does not report the files of sets it did
  not run (ak-0038, [check modes](../reference/build-runner.md#check-modes)).
- The table self-checks, `strictOrder` and `modules`, are opt-in, so tables whose sets build in
  process keep working (ak-0021).
- The `modules` self-check counts only files, symlinks to files included (ak-0057).

## Limits

- The comparison in `--check` ignores differences that existed before the run, though
  `outputs: true` still reports unclaimed files that were already there. It includes files Git
  ignores, so run it on a clean checkout
  ([check modes](../reference/build-runner.md#check-modes)).
