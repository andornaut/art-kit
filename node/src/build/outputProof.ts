import { lstat, mkdir, mkdtemp, rename, rm, unlink } from "node:fs/promises";
import { basename, dirname, join, posix, resolve } from "node:path";

async function statWithin(root: string, path: string) {
  const parts = path.split("/");
  let current = root;
  try {
    for (const part of parts.slice(0, -1)) {
      current = join(current, part);
      // eslint-disable-next-line no-await-in-loop
      const stat = await lstat(current);
      if (!stat.isDirectory()) {
        throw new Error(`Art path ancestor must be a directory: ${current}`);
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
    throw new Error(`Art path must be a regular file: ${path}`);
  }
  return true;
}

/** Move replacement files aside while the caller produces, verifies and seals fresh outputs. */
export async function withFreshOutputs<T>(
  root: string,
  manifest: string,
  paths: readonly string[],
  run: () => Promise<T>,
): Promise<T> {
  if (!paths.length) {
    return run();
  }

  const checkout = resolve(root);
  await regularFileExists(checkout, manifest);
  const directory = await mkdtemp(join(dirname(join(checkout, manifest)), ".art-output-backup-"));
  const relativeDirectory = posix.join(posix.dirname(manifest), basename(directory));
  const originalDirectory = await lstat(directory);
  const tracked: { backedUp: boolean; path: string }[] = [];
  let started = false;
  let result: T;

  async function checkBackupDirectory(): Promise<void> {
    const stat = await statWithin(checkout, relativeDirectory);
    if (
      !stat?.isDirectory() ||
      stat.dev !== originalDirectory.dev ||
      stat.ino !== originalDirectory.ino
    ) {
      throw new Error(`Art output backup directory changed: ${directory}`);
    }
  }

  async function cleanup(): Promise<void> {
    await checkBackupDirectory();
    await rm(directory, { recursive: true });
  }

  async function restore(path: string): Promise<void> {
    await checkBackupDirectory();
    const backup = `${relativeDirectory}/${path}`;
    if (!(await regularFileExists(checkout, backup))) {
      throw new Error(`Missing art output backup: ${backup}`);
    }
    const file = join(checkout, path);
    await mkdir(dirname(file), { recursive: true });
    await rename(join(checkout, backup), file);
  }

  try {
    for (const path of new Set(paths)) {
      // eslint-disable-next-line no-await-in-loop
      const backedUp = await regularFileExists(checkout, path);
      if (backedUp) {
        const backup = join(directory, path);
        // eslint-disable-next-line no-await-in-loop
        await mkdir(dirname(backup), { recursive: true });
        // eslint-disable-next-line no-await-in-loop
        await rename(join(checkout, path), backup);
      }
      tracked.push({ backedUp, path });
    }
    started = true;
    result = await run();
  } catch (cause) {
    const failures: unknown[] = [];
    for (const { backedUp, path } of tracked.reverse()) {
      if (!backedUp && !started) {
        continue;
      }
      try {
        // eslint-disable-next-line no-await-in-loop
        const exists = await regularFileExists(checkout, path);
        if (backedUp) {
          // eslint-disable-next-line no-await-in-loop
          await restore(path);
        } else if (exists) {
          // eslint-disable-next-line no-await-in-loop
          await unlink(join(checkout, path));
        }
      } catch (error) {
        failures.push(error);
      }
    }
    if (!failures.length) {
      try {
        await cleanup();
      } catch (error) {
        failures.push(error);
      }
    }
    if (failures.length) {
      const reason = cause instanceof Error ? cause.message : String(cause);
      throw new AggregateError(
        [cause, ...failures],
        `${reason}. Art output rollback incomplete. Check backups at ${directory}`,
        { cause },
      );
    }
    throw cause;
  }

  // The caller has sealed the manifest. Failure to discard backups must not roll outputs back.
  await cleanup();
  return result;
}
