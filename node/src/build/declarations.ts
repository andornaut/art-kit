// The committed-art declarations: checks on a build's validation options and set table, and the
// contract digests that tie a receipt to them. No I/O.
import { createHash } from "node:crypto";

import { checkFingerprintPath } from "./fingerprints.js";
import type { Fingerprints } from "./receipt.js";
import {
  ArtValidationError,
  buildOrder,
  type BuildSet,
  type BuildSets,
  byCodeUnit,
} from "./sets.js";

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

export interface Declarations {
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

export function within(path: string, base: string): boolean {
  return path === base || path.startsWith(`${base}/`);
}

export function covered(path: string, roots: readonly string[]): boolean {
  return roots.some((root) => within(path, root));
}

export function sorted(items: Iterable<string>): string[] {
  return [...items].sort(byCodeUnit);
}

export function digest(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

type Writers = ReadonlyMap<string, readonly string[]>;

// The derived input's paths, once the declaration and each path pass their checks.
function checkedDerivedPaths(
  name: string,
  derivedInput: NonNullable<BuildSet["derivedInput"]>,
  outputPaths: readonly string[],
  staticPaths: readonly string[],
): readonly string[] {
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
  }
  return paths;
}

// No generated output is static, and each shared output lists exactly its writers.
function checkWriters(
  writers: Writers,
  sharedOutputs: NonNullable<BuildValidation["sharedOutputs"]>,
  staticPaths: readonly string[],
): void {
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
}

// Each set's needsOutputs names sets it needs and distinct files those sets write.
function checkWatchedOutputs(order: readonly string[], sets: BuildSets, writers: Writers): void {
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
}

// A digest of each set's declared inputs, outputs, watched outputs and derived input paths.
function setContractsOf(order: readonly string[], sets: BuildSets): Fingerprints {
  return new Map(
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
}

export function declarations(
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
      derivedPaths.push(...checkedDerivedPaths(name, derivedInput, outputPaths, staticPaths));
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
  checkWriters(writers, sharedOutputs, staticPaths);
  checkWatchedOutputs(order, sets, writers);
  const graph = order.map((name) => [name, sorted(sets[name].needs ?? [])]);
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
    setContracts: setContractsOf(order, sets),
    sets,
    sharedInputs,
    staticPaths,
    writers,
  };
}
