import { lstat, mkdir, mkdtemp, rename, rm, unlink } from "node:fs/promises";
import { basename, dirname, join, posix, resolve } from "node:path";

import { ArtValidationError } from "./sets.js";

async function statWithin(root: string, path: string) {
  const parts = path.split("/");
  let current = root;
  try {
    for (const part of parts.slice(0, -1)) {
      current = join(current, part);
      // eslint-disable-next-line no-await-in-loop
      const stat = await lstat(current);
      if (!stat.isDirectory()) {
        throw new ArtValidationError(`Art path ancestor must be a directory: ${current}`);
      }
    }
    return await lstat(join(current, parts[parts.length - 1]));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return undefined;
    }
    throw error;
  }
}

async function regularFileExists(root: string, path: string): Promise<boolean> {
  const stat = await statWithin(root, path);
  if (!stat) {
    return false;
  }
  if (!stat.isFile()) {
    throw new ArtValidationError(`Art path must be a regular file: ${path}`);
  }
  return true;
}

type BackupDirectory = Awaited<ReturnType<typeof createBackup>>;

async function createBackup(checkout: string, manifest: string) {
  await regularFileExists(checkout, manifest);
  const directory = await mkdtemp(join(dirname(join(checkout, manifest)), ".art-output-backup-"));
  const relativeDirectory = posix.join(posix.dirname(manifest), basename(directory));
  const originalDirectory = await lstat(directory);
  return { directory, originalDirectory, relativeDirectory };
}

async function checkBackupDirectory(checkout: string, current: BackupDirectory): Promise<void> {
  const { directory, originalDirectory, relativeDirectory } = current;
  const stat = await statWithin(checkout, relativeDirectory);
  if (
    !stat?.isDirectory() ||
    stat.dev !== originalDirectory.dev ||
    stat.ino !== originalDirectory.ino
  ) {
    throw new ArtValidationError(`Art output backup directory changed: ${directory}`);
  }
}

async function restore(checkout: string, current: BackupDirectory, path: string): Promise<void> {
  await checkBackupDirectory(checkout, current);
  const { relativeDirectory } = current;
  const backup = `${relativeDirectory}/${path}`;
  if (!(await regularFileExists(checkout, backup))) {
    throw new ArtValidationError(`Missing art output backup: ${backup}`);
  }
  const file = join(checkout, path);
  await mkdir(dirname(file), { recursive: true });
  await rename(join(checkout, backup), file);
}

// Restore each prepared path in reverse order: move its backup back, or delete an output that had
// none. Returns the failures, so one path cannot stop the rest.
async function rollBack(
  checkout: string,
  tracked: ReadonlyMap<string, BackupDirectory | undefined>,
): Promise<unknown[]> {
  const failures: unknown[] = [];
  for (const [path, savedIn] of [...tracked].reverse()) {
    try {
      // eslint-disable-next-line no-await-in-loop
      const exists = await regularFileExists(checkout, path);
      if (savedIn) {
        // eslint-disable-next-line no-await-in-loop
        await restore(checkout, savedIn, path);
      } else if (exists) {
        // eslint-disable-next-line no-await-in-loop
        await unlink(join(checkout, path));
      }
    } catch (error) {
      failures.push(error);
    }
  }
  return failures;
}

/** Move replacement files aside while a single producer runs and seals its outputs. */
export async function withFreshOutputs<T>(
  root: string,
  manifest: string,
  paths: readonly string[],
  run: () => Promise<T>,
): Promise<T> {
  if (!paths.length) {
    return run();
  }
  return withOutputTransaction(root, manifest, async (prepare) => {
    await prepare(paths);
    return run();
  });
}

/** Await each preparation before running its producer. Seal the manifest before returning. */
export async function withOutputTransaction<T>(
  root: string,
  manifest: string,
  run: (prepare: (paths: readonly string[]) => Promise<void>) => Promise<T>,
): Promise<T> {
  const checkout = resolve(root);
  const tracked = new Map<string, BackupDirectory | undefined>();
  let backup: BackupDirectory | undefined;
  let pending = Promise.resolve();
  let closed = false;
  let result: T;

  async function cleanup(): Promise<void> {
    if (backup) {
      await checkBackupDirectory(checkout, backup);
      await rm(backup.directory, { recursive: true });
    }
  }

  async function preparePaths(paths: readonly string[]): Promise<void> {
    if (paths.length && !tracked.size) {
      await regularFileExists(checkout, manifest);
    }
    for (const path of paths) {
      if (tracked.has(path)) {
        throw new Error(`Art output already prepared: ${path}`);
      }
    }
    for (const path of paths) {
      let savedIn: BackupDirectory | undefined;
      // eslint-disable-next-line no-await-in-loop
      if (await regularFileExists(checkout, path)) {
        // eslint-disable-next-line no-await-in-loop
        savedIn = backup ?? (await createBackup(checkout, manifest));
        backup ??= savedIn;
        // eslint-disable-next-line no-await-in-loop
        await checkBackupDirectory(checkout, savedIn);
        const destination = `${savedIn.relativeDirectory}/${path}`;
        // eslint-disable-next-line no-await-in-loop
        if (await statWithin(checkout, destination)) {
          throw new ArtValidationError(`Art output backup already exists: ${destination}`);
        }
        const file = join(checkout, destination);
        // eslint-disable-next-line no-await-in-loop
        await mkdir(dirname(file), { recursive: true });
        // eslint-disable-next-line no-await-in-loop
        await rename(join(checkout, path), file);
      }
      tracked.set(path, savedIn);
    }
  }

  function prepare(paths: readonly string[]): Promise<void> {
    if (closed) {
      return Promise.reject(new Error("Art output transaction is closed"));
    }
    const batch = [...new Set(paths)];
    pending = pending.then(() => preparePaths(batch));
    // The transaction observes the queue even if the caller throws before awaiting it.
    void pending.catch(() => undefined);
    return pending;
  }

  try {
    result = await run(prepare);
    closed = true;
    await pending;
  } catch (cause) {
    closed = true;
    await pending.catch(() => undefined);
    const failures = await rollBack(checkout, tracked);
    if (!failures.length) {
      try {
        await cleanup();
      } catch (error) {
        failures.push(error);
      }
    }
    if (failures.length) {
      const reason = cause instanceof Error ? cause.message : String(cause);
      const recovery = backup ? ` Check backups at ${backup.directory}` : "";
      throw new AggregateError(
        [cause, ...failures],
        `${reason}. Art output rollback incomplete.${recovery}`,
        { cause },
      );
    }
    throw cause;
  }

  // The caller has sealed the manifest. Failure to discard backups must not roll outputs back.
  await cleanup();
  return result;
}
