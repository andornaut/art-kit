import { createHash } from "node:crypto";
import { lstat, readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

import { ArtValidationError, byCodeUnit } from "./sets.js";

/** Require a canonical checkout-relative path with slash separators. */
export function checkFingerprintPath(path: string): void {
  if (
    Buffer.from(path).toString("utf8") !== path ||
    path.includes("\\") ||
    path.includes("\0") ||
    /^[A-Za-z]:/.test(path) ||
    path.split("/").some((part) => part === "" || part === "." || part === "..")
  ) {
    throw new ArtValidationError(`Invalid fingerprint path ${JSON.stringify(path)}`);
  }
}

/** Fingerprint regular files under the requested paths in code-unit path order. */
export async function fingerprintFiles(
  root: string,
  paths: readonly string[],
  allowMissing = false,
): Promise<ReadonlyMap<string, string>> {
  for (const path of paths) {
    checkFingerprintPath(path);
  }

  const fingerprints = new Map<string, string>();
  const scanned = new Set<string>();

  async function scan(path: string): Promise<void> {
    if (scanned.has(path)) {
      return;
    }
    const absolutePath = join(root, path);
    const stat = await lstat(absolutePath);
    if (stat.isDirectory()) {
      for (const entry of await readdir(absolutePath, { encoding: "buffer" })) {
        const name = entry.toString("utf8");
        if (!Buffer.from(name).equals(entry)) {
          throw new ArtValidationError(
            `Invalid filename encoding under fingerprint path ${JSON.stringify(path)}`,
          );
        }
        const child = `${path}/${name}`;
        checkFingerprintPath(child);
        // eslint-disable-next-line no-await-in-loop
        await scan(child);
      }
    } else if (stat.isFile()) {
      const bytes = await readFile(absolutePath);
      fingerprints.set(path, createHash("sha256").update(bytes).digest("hex"));
    } else {
      throw new ArtValidationError(
        `Fingerprint path is neither a regular file nor a directory: ${JSON.stringify(path)}`,
      );
    }
    scanned.add(path);
  }

  for (const path of paths) {
    try {
      // Check ancestors before accessing the leaf so lstat never traverses a symlink.
      let ancestor = "";
      for (const part of path.split("/").slice(0, -1)) {
        ancestor = ancestor === "" ? part : `${ancestor}/${part}`;
        // eslint-disable-next-line no-await-in-loop
        const stat = await lstat(join(root, ancestor));
        if (!stat.isDirectory()) {
          throw new ArtValidationError(
            `Fingerprint path ancestor is not a directory: ${JSON.stringify(ancestor)}`,
          );
        }
      }
      // eslint-disable-next-line no-await-in-loop
      await scan(path);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
        throw error;
      }
      if (!allowMissing) {
        throw new ArtValidationError(`Missing fingerprint path ${JSON.stringify(path)}`, {
          cause: error,
        });
      }
    }
  }

  return new Map([...fingerprints].sort(([left], [right]) => byCodeUnit(left, right)));
}
