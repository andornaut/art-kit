import { createHash } from "node:crypto";
import { lstat, mkdir, mkdtemp, readFile, rename, rm, rmdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

import { checkFingerprintPath, fingerprintFiles } from "./fingerprints.js";
import { withFreshOutputs, withOutputTransaction } from "./outputTransaction.js";
import { ArtValidationError, buildOrder, type BuildSets, byCodeUnit } from "./sets.js";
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
  readonly derivedInputs: Fingerprints;
  /** All scanned source bytes, including paths claimed only by a projection. */
  readonly inputs: Fingerprints;
  readonly outputs: Fingerprints;
  readonly sets: Fingerprints;
}

interface Declarations {
  readonly derivedPaths: readonly string[];
  readonly rawClaims: readonly string[];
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
  const derivedPaths: string[] = [];
  const writers = new Map<string, string[]>();
  const order = buildOrder(sets);
  if (!order.length || !inputPaths.length || !outputPaths.length) {
    throw new ArtValidationError("Art validation requires sets, input paths and output paths");
  }
  for (const name of order) {
    const { derivedInput, inputs, outputs } = sets[name];
    if (!inputs || !outputs?.length) {
      throw new ArtValidationError(
        `Art validation set ${name} must declare inputs and output files`,
      );
    }
    inputClaims.push(...inputs);
    if (derivedInput !== undefined) {
      const { paths, read } = derivedInput ?? {};
      if (
        !Array.isArray(paths) ||
        !paths.length ||
        [...paths].some((path) => typeof path !== "string") ||
        new Set(paths).size !== paths.length ||
        typeof read !== "function"
      ) {
        throw new ArtValidationError(`Invalid derived art input for set ${name}`);
      }
      for (const path of paths) {
        checkFingerprintPath(path);
        if (
          !staticPaths.includes(path) &&
          (covered(path, outputPaths) || outputPaths.some((output) => within(output, path)))
        ) {
          throw new ArtValidationError(
            `Derived art input ${path} for set ${name} overlaps output scan paths`,
          );
        }
        derivedPaths.push(path);
      }
    }
    for (const output of outputs) {
      const owners = writers.get(output) ?? [];
      if (owners.includes(name)) {
        throw new ArtValidationError(`Duplicate output ${output} in set ${name}`);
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
    throw new ArtValidationError(
      "Art validation manifest must be outside input and output scan paths",
    );
  }
  for (const input of [...inputClaims, ...derivedPaths]) {
    if (!covered(input, inputPaths)) {
      throw new ArtValidationError(`Input ${input} is outside input scan paths`);
    }
  }
  for (const path of [...staticPaths, ...writers.keys()]) {
    if (!covered(path, outputPaths)) {
      throw new ArtValidationError(`Output ${path} is outside output scan paths`);
    }
  }
  for (const [path, owners] of writers) {
    if (covered(path, staticPaths)) {
      throw new ArtValidationError(`Generated output ${path} is also static`);
    }
    const shared = Object.hasOwn(sharedOutputs, path) ? sharedOutputs[path] : undefined;
    if (owners.length > 1 || shared) {
      if (owners.length < 2 || !shared || sorted(owners).join("\0") !== sorted(shared).join("\0")) {
        throw new ArtValidationError(
          `Art validation needs exact shared writers for ${path}: ${owners.join(", ")}`,
        );
      }
    }
  }
  for (const path of Object.keys(sharedOutputs)) {
    if (!writers.has(path)) {
      throw new ArtValidationError(`Shared output ${path} is not declared by any set`);
    }
  }
  for (const name of order) {
    const { needs = [], needsOutputs = {} } = sets[name];
    for (const [upstream, paths] of Object.entries(needsOutputs)) {
      if (!needs.includes(upstream) || !paths.length || new Set(paths).size !== paths.length) {
        throw new ArtValidationError(`Invalid watched art outputs for ${name} from ${upstream}`);
      }
      for (const path of paths) {
        checkFingerprintPath(path);
        if (!writers.get(path)?.includes(upstream)) {
          throw new ArtValidationError(`Watched art output ${path} is not written by ${upstream}`);
        }
      }
    }
  }
  const graph = order.map((name) => [name, sorted(sets[name].needs ?? [])]);
  const setContracts = new Map(
    sorted(order).map((name) => {
      const { derivedInput, inputs = [], needsOutputs = {}, outputs = [] } = sets[name];
      const watches = sorted(Object.keys(needsOutputs)).map((upstream) => [
        upstream,
        sorted(needsOutputs[upstream]),
      ]);
      const signature = [
        sorted(inputs),
        sorted(outputs),
        ...(watches.length ? [watches] : []),
        ...(derivedInput ? [{ derivedPaths: sorted(derivedInput.paths) }] : []),
      ];
      return [name, digest(JSON.stringify(signature))];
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
    derivedPaths,
    inputPaths,
    outputPaths,
    rawClaims: inputClaims,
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

async function captureFiles(
  root: string,
  config: Declarations,
): Promise<Omit<Receipt, "derivedInputs">> {
  const {
    contract,
    derivedPaths,
    inputPaths,
    outputPaths,
    rawClaims,
    setContracts,
    staticPaths,
    writers,
  } = config;
  const [inputs, outputs] = await Promise.all([
    fingerprintFiles(root, inputPaths),
    fingerprintFiles(root, outputPaths, true),
  ]);
  const claims = [...rawClaims, ...derivedPaths];
  const inputFiles = [...inputs.keys()];
  const outputFiles = [...outputs.keys()];
  for (const input of inputFiles) {
    if (!covered(input, claims)) {
      throw new ArtValidationError(`Unclaimed art input ${input}`);
    }
  }
  for (const input of claims) {
    if (!inputFiles.some((path) => within(path, input))) {
      throw new ArtValidationError(`Missing declared art input ${input}`);
    }
  }
  for (const output of outputFiles) {
    if (!writers.has(output) && !covered(output, staticPaths)) {
      throw new ArtValidationError(`Unclaimed art output ${output}`);
    }
  }
  for (const path of staticPaths) {
    if (!outputFiles.some((output) => within(output, path))) {
      throw new ArtValidationError(`Missing static art path ${path}`);
    }
    if (derivedPaths.includes(path) && !outputs.has(path)) {
      throw new ArtValidationError(`Static derived art input must name a file: ${path}`);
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
      throw new ArtValidationError(`Art output must be a regular file: ${path}`);
    }
  }
  return { contract, inputs, outputs, schema: 1, sets: setContracts };
}

async function captureDerivedInputs(sets: BuildSets): Promise<Fingerprints> {
  const fingerprints = new Map<string, string>();
  for (const name of sorted(Object.keys(sets))) {
    const { derivedInput } = sets[name];
    if (derivedInput === undefined) {
      continue;
    }
    try {
      // eslint-disable-next-line no-await-in-loop
      const key = await derivedInput.read();
      if (typeof key !== "string") {
        throw new TypeError("read() must return a string");
      }
      fingerprints.set(name, digest(JSON.stringify(key)));
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      throw new ArtValidationError(`Cannot read derived art input for set ${name}: ${detail}`, {
        cause: error,
      });
    }
  }
  return fingerprints;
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

async function readReceipt(root: string, manifest: string): Promise<Receipt | undefined> {
  const paths = await fingerprintFiles(root, [manifest], true);
  if (!paths.size) {
    return undefined;
  }
  if (!paths.has(manifest)) {
    throw new ArtValidationError(`Art validation manifest must be a file: ${manifest}`);
  }
  const text = await readFile(join(root, manifest), "utf8");
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (error) {
    throw new ArtValidationError("Invalid art validation manifest", { cause: error });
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
    throw new ArtValidationError("Invalid art validation manifest");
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

async function writeReceipt(root: string, manifest: string, value: Receipt): Promise<void> {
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

function directlyAffectedSets(
  config: Declarations,
  declarations: readonly string[],
  inputs: readonly string[],
  outputs: readonly string[],
): ReadonlySet<string> {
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
      throw new ArtValidationError(
        `Art input no longer has a consumer: ${path}; use --regenerate-all after review`,
      );
    }
  }
  for (const path of outputs) {
    const owners = config.writers.get(path);
    if (!owners) {
      throw new ArtValidationError(
        `Static or retired art changed at ${path}; use --regenerate-all after review`,
      );
    }
    owners.forEach((owner) => selected.add(owner));
  }
  return selected;
}

function affectedOrder(config: Declarations, selected: ReadonlySet<string>): readonly string[] {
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

function conditionalSets(
  config: Declarations,
  order: readonly string[],
  direct: ReadonlySet<string>,
): readonly string[] {
  const possible = new Set(order);
  // A later admission may need an earlier co-writer. Keep that transaction eager.
  for (const writers of config.writers.values()) {
    if (writers.length > 1 && writers.some((writer) => possible.has(writer))) {
      return [];
    }
  }
  const definite = new Set(direct);
  for (const name of order) {
    const { needs = [], needsOutputs = {} } = config.sets[name];
    if (
      needs.some((upstream) => definite.has(upstream) && !Object.hasOwn(needsOutputs, upstream))
    ) {
      definite.add(name);
    }
  }
  return order.filter((name) => !definite.has(name));
}

async function regenerateConditional(
  root: string,
  manifest: string,
  config: Declarations,
  order: readonly string[],
  conditional: readonly string[],
  beforeOutputs: Fingerprints,
  recordedOutputs: Fingerprints,
  build: (order: readonly string[]) => Promise<unknown>,
  seal: (built: ReadonlySet<string>, unchanged: ReadonlySet<string>) => Promise<void>,
): Promise<number> {
  const delayed = new Set(conditional);
  const built = new Set<string>();
  const unchanged = new Set<string>();
  await withOutputTransaction(root, manifest, async (prepare) => {
    for (const name of order) {
      if (delayed.has(name)) {
        const { needs = [], needsOutputs = {} } = config.sets[name];
        const runningNeeds = needs.filter((need) => built.has(need));
        if (runningNeeds.every((need) => Object.hasOwn(needsOutputs, need))) {
          const watchedPaths = runningNeeds.flatMap((need) => needsOutputs[need]);
          // eslint-disable-next-line no-await-in-loop
          const current = await fingerprintFiles(root, watchedPaths, true);
          if (
            watchedPaths.every((path) => {
              const prior = beforeOutputs.get(path);
              return (
                prior !== undefined &&
                prior === recordedOutputs.get(path) &&
                prior === current.get(path)
              );
            })
          ) {
            watchedPaths.forEach((path) => unchanged.add(path));
            continue;
          }
        }
      }
      // eslint-disable-next-line no-await-in-loop
      await prepare(config.sets[name].outputs ?? []);
      // eslint-disable-next-line no-await-in-loop
      await build([name]);
      built.add(name);
    }
    await seal(built, unchanged);
  });
  return built.size;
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
      throw new ArtValidationError(`Art regeneration already holds ${manifest}.lock`, {
        cause: error,
      });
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
    throw new ArtValidationError(`Art validation manifest must be a file: ${manifest}`);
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
  const before = await captureFiles(root, config);
  const derivedBefore = await captureDerivedInputs(config.sets);

  let order: readonly string[];
  let conditional: readonly string[] = [];
  let recorded: Receipt | undefined;
  if (mode === "--regenerate-all") {
    order = buildOrder(config.sets);
  } else {
    const prior = await readReceipt(root, manifest);
    if (!prior || prior.contract !== config.contract) {
      throw new ArtValidationError(
        "Art declarations lack matching evidence; review and use --regenerate-all",
      );
    }
    recorded = prior;
    const inputs = changedPaths(prior.inputs, before.inputs).filter(
      (path) => !covered(path, config.derivedPaths) || covered(path, config.rawClaims),
    );
    const changedDerivedInputs = changedPaths(prior.derivedInputs, derivedBefore);
    const outputs = new Set(changedPaths(prior.outputs, before.outputs));
    const modifiedSets = changedPaths(prior.sets, before.sets);
    for (const path of config.writers.keys()) {
      if (!before.outputs.has(path) || !prior.outputs.has(path)) {
        outputs.add(path);
      }
    }
    const changedOutputs = sorted(outputs);
    // A hand-kept derived input is never replaced by a producer. Only accept it for resealing
    // when both snapshots attest to the same file as an input and as a shipped output.
    const outputsToRepair = changedOutputs.filter(
      (path) =>
        !(
          config.staticPaths.includes(path) &&
          config.derivedPaths.includes(path) &&
          prior.inputs.has(path) &&
          before.inputs.has(path) &&
          prior.inputs.get(path) === prior.outputs.get(path) &&
          before.inputs.get(path) === before.outputs.get(path)
        ),
    );
    const direct = directlyAffectedSets(
      config,
      [...modifiedSets, ...changedDerivedInputs],
      inputs,
      outputsToRepair,
    );
    order = affectedOrder(config, direct);
    conditional = conditionalSets(config, order, direct);
    if (mode === "--plan") {
      const selected = new Set(order);
      const expectedOutputs = sorted(
        [...config.writers]
          .filter(([, owners]) => owners.some((owner) => selected.has(owner)))
          .map(([path]) => path),
      );
      log(
        JSON.stringify({
          ...(changedDerivedInputs.length && { changedDerivedInputs }),
          changedInputs: inputs,
          changedOutputs,
          changedSets: modifiedSets,
          ...(conditional.length && { conditionalSets: conditional }),
          expectedOutputs,
          producersLaunched: 0,
          sets: order,
        }),
      );
      return;
    }
    if (!order.length && !changedOutputs.length) {
      log(`Art validation passed (${before.inputs.size} inputs, ${before.outputs.size} outputs)`);
      return;
    }
    if (order.length) {
      log(`Affected art sets: ${order.join(", ")}`);
    }
    if (mode === "--validate") {
      throw new ArtValidationError("Art validation is stale; use --regenerate");
    }
  }

  async function seal(built: ReadonlySet<string>, unchanged?: ReadonlySet<string>): Promise<void> {
    // Take the closing byte snapshot after readers finish so their reads are bracketed too.
    const derivedInputs = await captureDerivedInputs(config.sets);
    const after = await captureFiles(root, config);
    if (changedPaths(before.inputs, after.inputs).length) {
      throw new ArtValidationError("Art inputs changed during regeneration");
    }
    const changedDerivedInputs = changedPaths(derivedBefore, derivedInputs);
    if (changedDerivedInputs.length) {
      throw new ArtValidationError(
        `Derived art inputs changed during regeneration: ${changedDerivedInputs.join(", ")}`,
      );
    }
    for (const path of config.writers.keys()) {
      if (!after.outputs.has(path)) {
        throw new ArtValidationError(`Missing generated art output ${path}`);
      }
    }
    for (const path of changedPaths(before.outputs, after.outputs)) {
      if (unchanged?.has(path)) {
        throw new ArtValidationError(
          `Regeneration changed a watched art output after its consumer was skipped: ${path}`,
        );
      }
      if (!config.writers.get(path)?.some((set) => built.has(set))) {
        throw new ArtValidationError(
          `Regeneration changed output outside the selected sets: ${path}`,
        );
      }
    }
    await writeReceipt(root, manifest, { ...after, derivedInputs });
  }

  if (recorded && conditional.length) {
    const count = await regenerateConditional(
      root,
      manifest,
      config,
      order,
      conditional,
      before.outputs,
      recorded.outputs,
      build,
      seal,
    );
    log(`Recorded art fingerprints for ${count} rebuilt sets`);
    return;
  }

  const built = new Set(order);
  const replacements = [...config.writers]
    .filter(([, owners]) => owners.every((owner) => built.has(owner)))
    .map(([path]) => path);
  await withFreshOutputs(root, manifest, replacements, async () => {
    if (order.length) {
      await build(order);
    }
    await seal(built);
  });
  log(`Recorded art fingerprints for ${built.size} rebuilt sets`);
}
