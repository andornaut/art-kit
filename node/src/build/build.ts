// Sequential art build runner: dependency order, downstream selection, set table self-checks and a
// byte-snapshot check. Node built-ins only. Only `nodeBuild` spawns a process.
import { spawnSync } from "node:child_process";
import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";

import type { BuildValidation } from "./declarations.js";
import {
  ArtValidationError,
  buildOrder,
  type BuildSets,
  type ModuleDirectory,
  type SetChecks,
  setProblems,
  UsageError,
} from "./sets.js";
import {
  type Changes,
  compareSnapshots,
  formatChanges,
  missingPaths,
  snapshot,
  unclaimedFiles,
} from "./snapshot.js";
import { validateOrRegenerate } from "./validation.js";

export type { BuildValidation } from "./declarations.js";
export {
  buildOrder,
  type BuildSet,
  type BuildSets,
  type ModuleCheck,
  type ModuleDirectory,
  type SetChecks,
} from "./sets.js";

/**
 * Files and directories to snapshot before and after the rebuild. Each must exist after the
 * rebuild.
 */
export interface BuildCheck {
  readonly paths: readonly string[];
  /**
   * Also fail on files under the paths, after the rebuild, that no set's `outputs` and no `static`
   * entry contains, such as a file a set no longer writes. Every set counts, selected or not; false
   * by default.
   */
  readonly outputs?: boolean;
  /** Hand-kept files and directories under the paths that no set writes, such as a licence. */
  readonly static?: readonly string[];
}

export interface BuildOptions extends SetChecks {
  readonly sets: BuildSets;
  readonly check?: BuildCheck;
  readonly validation?: BuildValidation;
  /** Progress lines; defaults to `console.log`. */
  readonly log?: (line: string) => void;
}

export interface CommandOptions extends BuildOptions {
  /**
   * Usage text printed through `error` after a usage error and through `log` for `--help` or
   * `-h`.
   */
  readonly usage?: string;
  /** Error lines; defaults to `console.error`. */
  readonly error?: (line: string) => void;
}

/** A set's build threw or rejected; `cause` is the original error. */
class BuildError extends Error {
  readonly set: string;
  override name = "BuildError";
  constructor(set: string, cause: unknown) {
    super(`${set} build failed: ${cause instanceof Error ? cause.message : String(cause)}`, {
      cause,
    });
    this.set = set;
  }
}

// A nodeBuild process exited nonzero or on a signal. Its stack names only the runner, so the
// command prints the message alone.
class ProcessFailure extends Error {}

const pathCount = (count: number): string => `${count} path${count === 1 ? "" : "s"}`;

/** The rebuild changed files under the check paths or left unclaimed files. */
class CheckError extends Error {
  readonly changes: Changes;
  override name = "CheckError";
  constructor(changes: Changes) {
    const changed = changes.added.length + changes.removed.length + changes.changed.length;
    const unclaimed = changes.unclaimed?.length ?? 0;
    const parts = [
      ...(changed || !unclaimed
        ? [`the rebuild changed ${pathCount(changed)} under the check paths`]
        : []),
      ...(unclaimed
        ? [`the check found ${pathCount(unclaimed)} outside every set output and static entry`]
        : []),
    ];
    super(parts.join("; "));
    this.changes = changes;
  }
}

// The names, without the extension, of the files in directory that end with it.
function moduleNames({ directory }: ModuleDirectory): Set<string> {
  const extension = ".ts";
  const names = new Set<string>();
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const { name } = entry;
    if (!name.endsWith(extension) || name.length <= extension.length) {
      continue;
    }
    if (entry.isFile() || (entry.isSymbolicLink() && linksToFile(join(directory, name)))) {
      names.add(name.slice(0, -extension.length));
    }
  }
  return names;
}

function linksToFile(path: string): boolean {
  try {
    return statSync(path).isFile();
  } catch (error) {
    const { code } = error as NodeJS.ErrnoException;
    if (code === "ENOENT" || code === "ENOTDIR" || code === "ELOOP") {
      return false;
    }
    throw error;
  }
}

/**
 * Throw `RangeError` listing every problem the requested self-checks find, separated by `; `: with
 * `modules`, each file in the directory with the extension that is neither a set nor a non-set, each
 * set or non-set without a module, and each name listed as both; with `strictOrder`, each set
 * declared before a set it needs. Unknown needs and cycles are left to `buildOrder`.
 */
function checkSets(checks: SetChecks, sets: BuildSets): void {
  const problems = setProblems(checks, checks.modules && moduleNames(checks.modules), sets);
  if (problems.length) {
    throw new RangeError(problems.join("; "));
  }
}

/**
 * A build step that runs `node <directory>/<set>.ts build` in its own process with the
 * current Node executable and inherited stdio. A spawn failure throws its error; a nonzero exit
 * throws `exit <status>` and a signal `signal <name>`, which the build runner wraps in `BuildError`.
 */
export function nodeBuild({ directory }: ModuleDirectory, set: string): () => void {
  return () => {
    const result = spawnSync(process.execPath, [join(directory, `${set}.ts`), "build"], {
      stdio: "inherit",
    });
    if (result.error) {
      throw result.error;
    }
    if (result.signal !== null) {
      throw new ProcessFailure(`signal ${result.signal}`);
    }
    if (result.status !== 0) {
      throw new ProcessFailure(`exit ${result.status}`);
    }
  };
}

// Run the selected sets in build order, with the snapshot check around them.
async function execute(options: BuildOptions, selected?: readonly string[]): Promise<void> {
  await executeOrder(options, buildOrder(options.sets, selected));
}

async function executeOrder(options: BuildOptions, order: readonly string[]): Promise<void> {
  const { check, log = console.log, sets } = options;
  const before = check && (await snapshot(check.paths));
  const started = performance.now();
  for (const name of order) {
    log(`build ${name}`);
    try {
      // Sets build one at a time, in dependency order.
      // eslint-disable-next-line no-await-in-loop
      await sets[name].build();
    } catch (error) {
      throw new BuildError(name, error);
    }
  }
  const seconds = ((performance.now() - started) / 1000).toFixed(0);
  log(`built ${order.length} set${order.length === 1 ? "" : "s"} in ${seconds}s`);
  if (!check || !before) {
    return;
  }
  const missing = await missingPaths(check.paths);
  if (missing.length) {
    throw new RangeError(
      missing.map((path) => `Check path ${path} must exist after the rebuild`).join("; "),
    );
  }
  const after = await snapshot(check.paths);
  const claimed = [
    ...Object.values(sets).flatMap((set) => set.outputs ?? []),
    ...(check.static ?? []),
  ];
  const changes = {
    ...compareSnapshots(before, after),
    ...(check.outputs && { unclaimed: unclaimedFiles(claimed, after) }),
  };
  const found = [changes.added, changes.removed, changes.changed, changes.unclaimed ?? []].some(
    (list) => list.length,
  );
  if (found) {
    throw new CheckError(changes);
  }
}

const HELP: ReadonlySet<string> = new Set(["--help", "-h"]);

/**
 * Command line wrapper for `[--check] [SET...]` and the committed-art validation modes. A sole
 * `--help` or `-h` prints `usage` (or a default line) to `log` and returns 0. Otherwise it runs
 * `checkSets`, then the builds or the validation mode, and returns the exit status: 0 on success;
 * 1 when a self-check fails, a build fails, the check finds differences or a missing check path,
 * committed-art validation fails or the configuration is invalid (including `validation` without
 * `check`); and 2 on a usage error (an unknown option or set, set names after a validation mode,
 * or `--check` without `check` paths). Other errors, including an incomplete output rollback,
 * propagate with their stack.
 */
export async function buildCommand(
  options: CommandOptions,
  argv: readonly string[],
): Promise<number> {
  const { check, error = console.error, log = console.log, usage, validation } = options;
  if (argv.length === 1 && HELP.has(argv[0])) {
    const selection = check ? "[--check] [SET...]" : "[SET...]";
    const modes =
      check && validation ? " | --validate | --plan | --regenerate | --regenerate-all" : "";
    log(usage ?? `Usage: ${selection}${modes}`);
    return 0;
  }
  const checking = argv[0] === "--check";
  const named = checking ? argv.slice(1) : argv;
  try {
    checkSets(options, options.sets);
    const mode = argv[0];
    if (
      mode === "--validate" ||
      mode === "--plan" ||
      mode === "--regenerate" ||
      mode === "--regenerate-all"
    ) {
      if (!validation) {
        throw new UsageError(`unknown option ${mode}`);
      }
      if (!check) {
        throw new RangeError("validation needs check paths");
      }
      if (argv.length !== 1) {
        throw new UsageError(`${mode} takes no set arguments`);
      }
      await validateOrRegenerate(
        validation,
        check.paths,
        check.static ?? [],
        options.sets,
        mode,
        log,
        (order) => executeOrder({ log, sets: options.sets }, order),
      );
      return 0;
    }
    const option = named.find((arg) => arg.startsWith("-"));
    if (option !== undefined) {
      throw new UsageError(
        option === "--check" ? "--check must be the first argument" : `unknown option ${option}`,
      );
    }
    if (checking && !check) {
      throw new UsageError("--check needs check paths");
    }
    await execute({ log, sets: options.sets, ...(checking && { check }) }, named);
    return 0;
  } catch (caught) {
    if (caught instanceof UsageError) {
      error(caught.message);
      if (usage) {
        error(usage);
      }
      return 2;
    }
    if (caught instanceof CheckError) {
      for (const line of formatChanges(caught.changes)) {
        log(line);
      }
      error(caught.message);
      return 1;
    }
    if (caught instanceof BuildError) {
      const { cause } = caught;
      if (cause instanceof Error && !(cause instanceof ProcessFailure) && cause.stack) {
        error(cause.stack);
      }
      error(caught.message);
      return 1;
    }
    if (caught instanceof RangeError || caught instanceof ArtValidationError) {
      error(caught.message);
      return 1;
    }
    throw caught;
  }
}
