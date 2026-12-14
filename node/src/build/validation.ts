import { createHash } from "node:crypto";
import { lstat, mkdir, mkdtemp, readFile, rename, rm, rmdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

import { checkFingerprintPath, fingerprintFiles } from "./fingerprints.js";
import { withFreshOutputs } from "./outputProof.js";
import { buildOrder, type BuildSets, byCodeUnit } from "./sets.js";
import { compareSnapshots } from "./snapshot.js";

/** Committed-art evidence for an existing build runner. Paths are checkout-relative. */
export interface BuildValidation {
  readonly manifest: string;
  /** Trees scanned independently of each set's declared inputs. */
  readonly inputPaths: readonly string[];
  /** Changes to these inputs affect every set. */
  readonly sharedInputs?: readonly string[];
  /** The complete writer list for each deliberately shared generated file. */
  readonly sharedOutputs?: Readonly<Record<string, readonly string[]>>;
}

type Fingerprints = ReadonlyMap<string, string>;

interface Receipt {
  readonly schema: 1;
  readonly contract: string;
  readonly inputs: Fingerprints;
  readonly outputs: Fingerprints;
  readonly sets: Fingerprints;
}

interface Declarations {
  readonly sets: BuildSets;
  readonly inputPaths: readonly string[];
  readonly outputPaths: readonly string[];
  readonly sharedInputs: readonly string[];
  readonly staticPaths: readonly string[];
  readonly writers: ReadonlyMap<string, readonly string[]>;
  readonly contract: string;
  readonly setContracts: Fingerprints;
}

function within(path: string, base: string): boolean {
  return path === base || path.startsWith(`${base}/`);
}

function covered(path: string, roots: readonly string[]): boolean {
  return roots.some((root) => within(path, root));
}

function sorted(items: Iterable<string>): string[] {
  return [...items].sort(byCodeUnit);
}

function digest(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function declarations(
  validation: BuildValidation,
  outputPaths: readonly string[],
  staticPaths: readonly string[],
  sets: BuildSets,
): Declarations {
  const { inputPaths, manifest, sharedInputs = [], sharedOutputs = {} } = validation;
  const inputClaims = [...sharedInputs];
  const writers = new Map<string, string[]>();
  const order = buildOrder(sets);
  if (!order.length || !inputPaths.length || !outputPaths.length) {
    throw new Error("Art validation requires sets, input paths and output paths");
  }
  for (const name of order) {
    const { inputs, outputs } = sets[name];
    if (!inputs || !outputs?.length) {
      throw new Error(`Art validation set ${name} must declare inputs and output files`);
    }
    inputClaims.push(...inputs);
    for (const output of outputs) {
      const owners = writers.get(output) ?? [];
      if (owners.includes(name)) {
        throw new Error(`Duplicate output ${output} in set ${name}`);
      }
      owners.push(name);
      writers.set(output, owners);
    }
  }
  [
    manifest,
    ...inputPaths,
    ...inputClaims,
    ...outputPaths,
    ...staticPaths,
    ...writers.keys(),
  ].forEach(checkFingerprintPath);
  if (covered(manifest, [...inputPaths, ...outputPaths])) {
    throw new Error("Art validation manifest must be outside input and output scan paths");
  }
  for (const input of inputClaims) {
    if (!covered(input, inputPaths)) {
      throw new Error(`Input ${input} is outside input scan paths`);
    }
  }
  for (const path of [...staticPaths, ...writers.keys()]) {
    if (!covered(path, outputPaths)) {
      throw new Error(`Output ${path} is outside output scan paths`);
    }
  }
  for (const [path, owners] of writers) {
    if (covered(path, staticPaths)) {
      throw new Error(`Generated output ${path} is also static`);
    }
    const shared = Object.hasOwn(sharedOutputs, path) ? sharedOutputs[path] : undefined;
    if (owners.length > 1 || shared) {
      if (owners.length < 2 || !shared || sorted(owners).join("\0") !== sorted(shared).join("\0")) {
        throw new Error(
          `Art validation needs exact shared writers for ${path}: ${owners.join(", ")}`,
        );
      }
    }
  }
  for (const path of Object.keys(sharedOutputs)) {
    if (!writers.has(path)) {
      throw new Error(`Shared output ${path} is not declared by any set`);
    }
  }
  const graph = order.map((name) => [name, sorted(sets[name].needs ?? [])]);
  const setContracts = new Map(
    sorted(order).map((name) => {
      const { inputs = [], outputs = [] } = sets[name];
      return [name, digest(JSON.stringify([sorted(inputs), sorted(outputs)]))];
    }),
  );
  const contract = digest(
    JSON.stringify([
      graph,
      sorted(inputPaths),
      sorted(outputPaths),
      sorted(sharedInputs),
      sorted(staticPaths),
      sorted(Object.keys(sharedOutputs)).map((path) => [path, sorted(sharedOutputs[path])]),
    ]),
  );
  return {
    contract,
    inputPaths,
    outputPaths,
    setContracts,
    sets,
    sharedInputs,
    staticPaths,
    writers,
  };
}

function changedPaths(before: Fingerprints, after: Fingerprints): string[] {
  const { added, changed, removed } = compareSnapshots(before, after);
  return sorted([...added, ...changed, ...removed]);
}

async function capture(root: string, config: Declarations): Promise<Receipt> {
  const {
    contract,
    inputPaths,
    outputPaths,
    setContracts,
    sets,
    sharedInputs,
    staticPaths,
    writers,
  } = config;
  const [inputs, outputs] = await Promise.all([
    fingerprintFiles(root, inputPaths),
    fingerprintFiles(root, outputPaths, true),
  ]);
  const claims = [...sharedInputs, ...Object.values(sets).flatMap((set) => set.inputs ?? [])];
  const inputFiles = [...inputs.keys()];
  const outputFiles = [...outputs.keys()];
  for (const input of inputFiles) {
    if (!covered(input, claims)) {
      throw new Error(`Unclaimed art input ${input}`);
    }
  }
  for (const input of claims) {
    if (!inputFiles.some((path) => within(path, input))) {
      throw new Error(`Missing declared art input ${input}`);
    }
  }
  for (const output of outputFiles) {
    if (!writers.has(output) && !covered(output, staticPaths)) {
      throw new Error(`Unclaimed art output ${output}`);
    }
  }
  for (const path of staticPaths) {
    if (!outputFiles.some((output) => within(output, path))) {
      throw new Error(`Missing static art path ${path}`);
    }
  }
  for (const path of writers.keys()) {
    if (outputs.has(path)) {
      continue;
    }
    // A missing generated file is repairable, but a directory is an invalid declaration.
    // eslint-disable-next-line no-await-in-loop
    const stat = await lstat(join(root, path)).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== "ENOENT") {
        throw error;
      }
      return undefined;
    });
    if (stat) {
      throw new Error(`Art output must be a regular file: ${path}`);
    }
  }
  return { contract, inputs, outputs, schema: 1, sets: setContracts };
}

function hexDigest(value: unknown): value is string {
  return typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
}

function parseFingerprints(input: unknown, keys: "paths" | "sets" = "paths"): Fingerprints {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new Error("Expected art fingerprint object");
  }
  const map = new Map<string, string>();
  for (const [path, hash] of Object.entries(input)) {
    if (keys === "paths") {
      checkFingerprintPath(path);
    }
    if (!hexDigest(hash)) {
      throw new Error(`Invalid art fingerprint for ${path}`);
    }
    map.set(path, hash);
  }
  return map;
}

async function readReceipt(root: string, manifest: string): Promise<Receipt | undefined> {
  const paths = await fingerprintFiles(root, [manifest], true);
  if (!paths.size) {
    return undefined;
  }
  if (!paths.has(manifest)) {
    throw new Error(`Art validation manifest must be a file: ${manifest}`);
  }
  const data: unknown = JSON.parse(await readFile(join(root, manifest), "utf8"));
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
    throw new Error("Invalid art validation manifest");
  }
  return {
    contract: data.contract,
    inputs: parseFingerprints(data.inputs),
    outputs: parseFingerprints(data.outputs),
    schema: 1,
    sets: parseFingerprints(data.sets, "sets"),
  };
}

async function writeReceipt(root: string, manifest: string, value: Receipt): Promise<void> {
  const file = join(root, manifest);
  const temp = await mkdtemp(join(dirname(file), ".art-validation-"));
  try {
    const staged = join(temp, "manifest.json");
    const { contract, inputs, outputs, schema, sets } = value;
    const serializable = {
      contract,
      inputs: Object.fromEntries(inputs),
      outputs: Object.fromEntries(outputs),
      schema,
      sets: Object.fromEntries(sets),
    };
    await writeFile(staged, `${JSON.stringify(serializable, null, 2)}\n`);
    await rename(staged, file);
  } finally {
    await rm(temp, { force: true, recursive: true });
  }
}

function affectedSets(
  config: Declarations,
  declarations: readonly string[],
  inputs: readonly string[],
  outputs: readonly string[],
): readonly string[] {
  const selected = new Set(declarations);
  for (const path of inputs) {
    let matched = false;
    for (const [name, { inputs: claims = [] }] of Object.entries(config.sets)) {
      if (covered(path, config.sharedInputs) || covered(path, claims)) {
        selected.add(name);
        matched = true;
      }
    }
    if (!matched) {
      throw new Error(
        `Art input no longer has a consumer: ${path}; use --regenerate-all after review`,
      );
    }
  }
  for (const path of outputs) {
    const owners = config.writers.get(path);
    if (!owners) {
      throw new Error(
        `Static or retired art changed at ${path}; use --regenerate-all after review`,
      );
    }
    owners.forEach((owner) => selected.add(owner));
  }
  if (!selected.size) {
    return [];
  }
  // Rebuild every writer of a shared artifact in the original build order.
  let order = buildOrder(config.sets, [...selected]);
  for (;;) {
    const needed = new Set(order);
    for (const owners of config.writers.values()) {
      if (owners.length > 1 && owners.some((owner) => needed.has(owner))) {
        owners.forEach((owner) => needed.add(owner));
      }
    }
    if (needed.size === order.length) {
      return order;
    }
    order = buildOrder(config.sets, [...needed]);
  }
}

export type ValidationMode = "--validate" | "--plan" | "--regenerate" | "--regenerate-all";

export async function validateOrRegenerate(
  validation: BuildValidation,
  outputPaths: readonly string[],
  staticPaths: readonly string[],
  sets: BuildSets,
  mode: ValidationMode,
  log: (line: string) => void,
  build: (selected: readonly string[]) => Promise<unknown>,
): Promise<void> {
  const root = process.cwd();
  const config = declarations(validation, outputPaths, staticPaths, sets);
  const { manifest } = validation;
  if (mode === "--validate" || mode === "--plan") {
    await runValidation(root, manifest, config, mode, log, build);
    return;
  }
  // Validate the manifest's ancestors before acquiring the lock beside it.
  await verifyReceiptPath(root, manifest);
  const lock = join(root, `${manifest}.lock`);
  await mkdir(lock).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "EEXIST") {
      throw new Error(`Art regeneration already holds ${manifest}.lock`, { cause: error });
    }
    throw error;
  });
  try {
    await runValidation(root, manifest, config, mode, log, build);
  } finally {
    await rmdir(lock);
  }
}

async function verifyReceiptPath(root: string, manifest: string): Promise<void> {
  const paths = await fingerprintFiles(root, [manifest], true);
  if (paths.size && !paths.has(manifest)) {
    throw new Error(`Art validation manifest must be a file: ${manifest}`);
  }
}

async function runValidation(
  root: string,
  manifest: string,
  config: Declarations,
  mode: ValidationMode,
  log: (line: string) => void,
  build: (selected: readonly string[]) => Promise<unknown>,
): Promise<void> {
  const before = await capture(root, config);

  let order: readonly string[];
  if (mode === "--regenerate-all") {
    order = buildOrder(config.sets);
  } else {
    const recorded = await readReceipt(root, manifest);
    if (!recorded || recorded.contract !== config.contract) {
      throw new Error("Art declarations lack matching evidence; review and use --regenerate-all");
    }
    const inputs = changedPaths(recorded.inputs, before.inputs);
    const outputs = new Set(changedPaths(recorded.outputs, before.outputs));
    const modifiedSets = changedPaths(recorded.sets, before.sets);
    for (const path of config.writers.keys()) {
      if (!before.outputs.has(path) || !recorded.outputs.has(path)) {
        outputs.add(path);
      }
    }
    const changedOutputs = sorted(outputs);
    order = affectedSets(config, modifiedSets, inputs, changedOutputs);
    if (mode === "--plan") {
      const selected = new Set(order);
      const expectedOutputs = sorted(
        [...config.writers]
          .filter(([, owners]) => owners.some((owner) => selected.has(owner)))
          .map(([path]) => path),
      );
      log(
        JSON.stringify({
          changedInputs: inputs,
          changedOutputs,
          changedSets: modifiedSets,
          expectedOutputs,
          producersLaunched: 0,
          sets: order,
        }),
      );
      return;
    }
    if (!order.length) {
      log(`Art validation passed (${before.inputs.size} inputs, ${before.outputs.size} outputs)`);
      return;
    }
    log(`Affected art sets: ${order.join(", ")}`);
    if (mode === "--validate") {
      throw new Error("Art validation is stale; use --regenerate");
    }
  }

  const built = new Set(order);
  const replacements = [...config.writers]
    .filter(([, owners]) => owners.every((owner) => built.has(owner)))
    .map(([path]) => path);
  await withFreshOutputs(root, manifest, replacements, async () => {
    await build(order);
    const after = await capture(root, config);
    if (changedPaths(before.inputs, after.inputs).length) {
      throw new Error("Art inputs changed during regeneration");
    }
    for (const path of config.writers.keys()) {
      if (!after.outputs.has(path)) {
        throw new Error(`Missing generated art output ${path}`);
      }
    }
    for (const path of changedPaths(before.outputs, after.outputs)) {
      if (!config.writers.get(path)?.some((set) => built.has(set))) {
        throw new Error(`Regeneration changed output outside the selected sets: ${path}`);
      }
    }
    await writeReceipt(root, manifest, after);
  });
  log(`Recorded art fingerprints for ${order.length} rebuilt sets`);
}
