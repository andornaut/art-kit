// The committed-art receipt: its JSON file format, reading and atomic replacement.
import { mkdtemp, readFile, rename, rm, rmdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

import { checkFingerprintPath, fingerprintFiles } from "./fingerprints.js";
import { ArtValidationError } from "./sets.js";

export type Fingerprints = ReadonlyMap<string, string>;

export interface Receipt {
  readonly schema: 1;
  readonly contract: string;
  readonly derivedInputs: Fingerprints;
  /** All scanned source bytes, including paths claimed only by a derived input. */
  readonly inputs: Fingerprints;
  readonly outputs: Fingerprints;
  readonly sets: Fingerprints;
}

function hexDigest(value: unknown): value is string {
  return typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
}

function parseFingerprints(input: unknown, keys: "paths" | "sets" = "paths"): Fingerprints {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new ArtValidationError("Expected art fingerprint object");
  }
  const map = new Map<string, string>();
  for (const [path, hash] of Object.entries(input)) {
    if (keys === "paths") {
      checkFingerprintPath(path);
    }
    if (!hexDigest(hash)) {
      throw new ArtValidationError(`Invalid art fingerprint for ${path}`);
    }
    map.set(path, hash);
  }
  return map;
}

/** Whether the receipt exists. Throws when its path or an ancestor is not a regular file. */
export async function receiptExists(root: string, manifest: string): Promise<boolean> {
  const paths = await fingerprintFiles(root, [manifest], true);
  if (paths.size && !paths.has(manifest)) {
    throw new ArtValidationError(`Art validation manifest must be a file: ${manifest}`);
  }
  return paths.size > 0;
}

export async function readReceipt(root: string, manifest: string): Promise<Receipt | undefined> {
  if (!(await receiptExists(root, manifest))) {
    return undefined;
  }
  const text = await readFile(join(root, manifest), "utf8");
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (error) {
    throw new ArtValidationError(`Invalid art validation manifest: ${manifest}`, { cause: error });
  }
  if (
    !data ||
    typeof data !== "object" ||
    !("schema" in data) ||
    data.schema !== 1 ||
    !("contract" in data) ||
    !hexDigest(data.contract) ||
    !("inputs" in data) ||
    !("outputs" in data) ||
    !("sets" in data)
  ) {
    throw new ArtValidationError(`Invalid art validation manifest: ${manifest}`);
  }
  return {
    contract: data.contract,
    derivedInputs:
      "derivedInputs" in data ? parseFingerprints(data.derivedInputs, "sets") : new Map(),
    inputs: parseFingerprints(data.inputs),
    outputs: parseFingerprints(data.outputs),
    schema: 1,
    sets: parseFingerprints(data.sets, "sets"),
  };
}

export async function writeReceipt(root: string, manifest: string, value: Receipt): Promise<void> {
  const file = join(root, manifest);
  const temp = await mkdtemp(join(dirname(file), ".art-validation-"));
  try {
    const staged = join(temp, "manifest.json");
    const { contract, derivedInputs, inputs, outputs, schema, sets } = value;
    const serializable = {
      contract,
      ...(derivedInputs.size && { derivedInputs: Object.fromEntries(derivedInputs) }),
      inputs: Object.fromEntries(inputs),
      outputs: Object.fromEntries(outputs),
      schema,
      sets: Object.fromEntries(sets),
    };
    await writeFile(staged, `${JSON.stringify(serializable, null, 2)}\n`);
    await rename(staged, file);
  } catch (error) {
    await rm(temp, { force: true, recursive: true });
    throw error;
  }
  // Once the rename publishes the receipt, a cleanup failure must never restore old outputs.
  await rmdir(temp).catch(() => {});
}
