import { lstat, mkdir, rmdir } from "node:fs/promises";
import { join } from "node:path";

import {
  type BuildValidation,
  covered,
  type Declarations,
  declarations,
  digest,
  sorted,
  within,
} from "./declarations.js";
import { fingerprintFiles } from "./fingerprints.js";
import { withFreshOutputs, withOutputTransaction } from "./outputTransaction.js";
import {
  type Fingerprints,
  readReceipt,
  type Receipt,
  receiptExists,
  writeReceipt,
} from "./receipt.js";
import { ArtValidationError, buildOrder, type BuildSets } from "./sets.js";
import { compareSnapshots } from "./snapshot.js";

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

const RECOVERY =
  'if no regeneration is running, follow "Interrupted regeneration" in the Art Kit build ' +
  "runner reference (docs/reference/build-runner.md)";

const recordedLine = (count: number): string =>
  `Recorded art fingerprints for ${count} rebuilt set${count === 1 ? "" : "s"}`;

type ValidationMode = "--validate" | "--plan" | "--regenerate" | "--regenerate-all";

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
  await receiptExists(root, manifest);
  const lock = join(root, `${manifest}.lock`);
  await mkdir(lock).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "EEXIST") {
      throw new ArtValidationError(`Art regeneration already holds ${manifest}.lock; ${RECOVERY}`, {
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

// A hand-kept derived input is never replaced by a producer. Only accept it for resealing
// when both snapshots attest to the same file as an input and as a shipped output.
function handKeptDerivedInput(
  config: Declarations,
  prior: Receipt,
  before: Omit<Receipt, "derivedInputs">,
  path: string,
): boolean {
  return (
    config.staticPaths.includes(path) &&
    config.derivedPaths.includes(path) &&
    prior.inputs.has(path) &&
    before.inputs.has(path) &&
    prior.inputs.get(path) === prior.outputs.get(path) &&
    before.inputs.get(path) === before.outputs.get(path)
  );
}

// Check that regeneration changed only the built sets' outputs and no input, then write the receipt.
async function sealReceipt(
  root: string,
  manifest: string,
  config: Declarations,
  before: Receipt,
  built: ReadonlySet<string>,
  unchanged?: ReadonlySet<string>,
): Promise<void> {
  // Take the closing byte snapshot after readers finish so their reads are bracketed too.
  const derivedInputs = await captureDerivedInputs(config.sets);
  const after = await captureFiles(root, config);
  if (changedPaths(before.inputs, after.inputs).length) {
    throw new ArtValidationError("Art inputs changed during regeneration");
  }
  const changedDerivedInputs = changedPaths(before.derivedInputs, derivedInputs);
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

// What differs between the receipt and the current files, and the sets those differences select.
function changesSinceReceipt(config: Declarations, prior: Receipt, current: Receipt) {
  const inputs = changedPaths(prior.inputs, current.inputs).filter(
    (path) => !covered(path, config.derivedPaths) || covered(path, config.rawClaims),
  );
  const changedDerivedInputs = changedPaths(prior.derivedInputs, current.derivedInputs);
  const outputs = new Set(changedPaths(prior.outputs, current.outputs));
  const modifiedSets = changedPaths(prior.sets, current.sets);
  for (const path of config.writers.keys()) {
    if (!current.outputs.has(path) || !prior.outputs.has(path)) {
      outputs.add(path);
    }
  }
  const changedOutputs = sorted(outputs);
  const outputsToRepair = changedOutputs.filter(
    (path) => !handKeptDerivedInput(config, prior, current, path),
  );
  const direct = directlyAffectedSets(
    config,
    [...modifiedSets, ...changedDerivedInputs],
    inputs,
    outputsToRepair,
  );
  return { changedDerivedInputs, changedOutputs, direct, inputs, modifiedSets };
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

  const opening = { ...before, derivedInputs: derivedBefore };
  let order: readonly string[];
  let conditional: readonly string[] = [];
  let recorded: Receipt | undefined;
  if (mode === "--regenerate-all") {
    order = buildOrder(config.sets);
  } else {
    const prior = await readReceipt(root, manifest);
    if (!prior || prior.contract !== config.contract) {
      throw new ArtValidationError(
        `Art declarations lack matching evidence; review and use --regenerate-all (${manifest})`,
      );
    }
    recorded = prior;
    const { changedDerivedInputs, changedOutputs, direct, inputs, modifiedSets } =
      changesSinceReceipt(config, prior, opening);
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

  const seal = (built: ReadonlySet<string>, unchanged?: ReadonlySet<string>) =>
    sealReceipt(root, manifest, config, opening, built, unchanged);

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
    log(recordedLine(count));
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
  log(recordedLine(built.size));
}
