// Builds the release files of the committed HEAD: provisions its locked dependencies, then packs offline.
// Host Node only assembles arguments, streams inputs and copies results; every build and download runs in a
// container as uid 19001, which owns nothing on the host. Host paths are read-only bind mounts readable through
// their group or world bits. Writable state lives in a per-run named volume at /tmp (copied up from the image's
// 1777 /tmp), results leave through docker cp as the host user, and the container and volume are removed on exit.
import { type ChildProcess, spawn, spawnSync } from "node:child_process";
import { randomInt } from "node:crypto";
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  realpathSync,
  rmSync,
  statSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = realpathSync(fileURLToPath(new URL("..", import.meta.url)));

class Failure extends Error {
  readonly code: number;
  constructor(message: string, code = 1) {
    super(message);
    this.code = code;
  }
}

// Processes

const children = new Set<ChildProcess>();

/** A spawn error as a one-line failure; a command missing from PATH is named. */
function spawnFailure(command: string, error: NodeJS.ErrnoException): Failure {
  return new Failure(
    error.code === "ENOENT" ? `${command} is not on PATH` : `${command}: ${error.message}`,
  );
}

/** The failure of a command that ended by a signal or with a non-zero status, which it keeps. */
function exitFailure(
  command: readonly string[],
  code: number | null,
  signal: NodeJS.Signals | null,
): Failure {
  const name = command.slice(0, 2).join(" ");
  return new Failure(`${name} failed: ${signal ?? `exit ${code}`}`, code ?? 1);
}

interface RunOptions {
  /** Text written to stdin, or a running process whose stdout feeds stdin. */
  input?: string | ChildProcess;
  capture?: boolean;
}

function run(options: RunOptions, command: string, args: readonly string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      stdio: [
        options.input === undefined ? "ignore" : "pipe",
        options.capture ? "pipe" : "inherit",
        "inherit",
      ],
    });
    children.add(child);
    let stdout = "";
    child.stdout?.setEncoding("utf8").on("data", (chunk: string) => {
      stdout += chunk;
    });
    // A consumer that exits early reports through its exit status, not a pipe error.
    child.stdin?.on("error", () => {});
    if (typeof options.input === "string") {
      child.stdin?.end(options.input);
    } else if (options.input) {
      options.input.stdout?.pipe(child.stdin!);
    }
    child.on("error", (error) => {
      reject(spawnFailure(command, error));
    });
    child.on("close", (code, signal) => {
      children.delete(child);
      if (code === 0) {
        resolve(stdout);
      } else {
        reject(exitFailure([command, ...args], code, signal));
      }
    });
  });
}

/** Runs the consumer with the producer's stdout on its stdin; both must succeed. */
async function pipeline(producer: readonly string[], consumer: readonly string[]): Promise<void> {
  const source = spawn(producer[0], producer.slice(1), { stdio: ["ignore", "pipe", "inherit"] });
  children.add(source);
  const produced = new Promise<void>((resolve, reject) => {
    source.on("error", (error) => {
      reject(spawnFailure(producer[0], error));
    });
    source.on("close", (code, signal) => {
      children.delete(source);
      if (code === 0) {
        resolve();
      } else {
        reject(exitFailure(producer, code, signal));
      }
    });
  });
  await Promise.all([produced, run({ input: source }, consumer[0], consumer.slice(1))]);
}

function git(args: readonly string[]): string {
  const result = spawnSync("git", ["-C", root, ...args], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "inherit"],
  });
  if (result.status !== 0) {
    throw new Failure(`git ${args[0]} failed`);
  }
  return result.stdout;
}

function emptyOutput(path: string): string {
  mkdirSync(path, { recursive: true });
  const output = realpathSync(path);
  if (readdirSync(output).length) {
    throw new Failure(`Output directory ${path} must be empty`);
  }
  return output;
}

/** The contents of a file at commit. */
function committed(commit: string, path: string): string {
  return git(["show", `${commit}:${path}`]);
}

function revision(): string {
  return git(["rev-parse", "HEAD"]).trim();
}

/** The NODE_IMAGE override, or the stock Node image for the .nvmrc at commit. */
function nodeImage(commit: string): string {
  if (process.env.NODE_IMAGE) {
    return process.env.NODE_IMAGE;
  }
  const version = committed(commit, ".nvmrc").trim().replace(/^v/, "");
  if (!/^\d+\.\d+\.\d+$/.test(version)) {
    throw new Failure(".nvmrc must name an exact Node version");
  }
  return `node:${version}`;
}

// Containers

const containers = new Set<string>();

interface Container {
  readonly name: string;
}

interface ContainerSpec {
  image: string;
  network: "none" | "bridge";
  /** [host source, container target] pairs, each bound read-only with its group added. */
  mounts?: ReadonlyArray<readonly [string, string]>;
  env?: Readonly<Record<string, string>>;
}

function policyArguments(spec: ContainerSpec, name: string): string[] {
  const args = [
    "--name",
    name,
    "--network",
    spec.network,
    "--read-only",
    "--cpus",
    "4",
    "--memory",
    "4g",
    "--user",
    "19001:19001",
    "-e",
    "HOME=/tmp",
    "--cap-drop",
    "ALL",
    "--security-opt",
    "no-new-privileges",
    "--mount",
    `type=volume,source=${name},target=/tmp`,
    "-w",
    "/tmp",
  ];
  for (const [source, target] of spec.mounts ?? []) {
    args.push(
      "--mount",
      `type=bind,source=${source},target=${target},readonly`,
      "--group-add",
      String(statSync(source).gid),
    );
  }
  for (const [key, value] of Object.entries(spec.env ?? {})) {
    args.push("-e", `${key}=${value}`);
  }
  return args;
}

function remove(name: string): void {
  spawnSync("docker", ["rm", "-f", name], { stdio: "ignore" });
  spawnSync("docker", ["volume", "rm", name], { stdio: "ignore" });
  containers.delete(name);
}

/** Starts an idle policy container, runs body against it and removes the container and its volume. */
async function withContainer(
  spec: ContainerSpec,
  prefix: string,
  body: (container: Container) => Promise<void>,
): Promise<void> {
  await run({}, process.env.CHECK_ADMISSION || join(root, "tests/container/admit"), []);
  const name = `${prefix}-${process.pid}-${randomInt(1 << 30)}`;
  containers.add(name);
  try {
    await run({ capture: true }, "docker", [
      "run",
      "--detach",
      ...policyArguments(spec, name),
      spec.image,
      "sleep",
      "infinity",
    ]);
    await body({ name });
  } finally {
    remove(name);
  }
}

function exec(
  options: RunOptions & { workdir?: string },
  container: Container,
  command: readonly string[],
): Promise<string> {
  const args = ["exec"];
  if (options.input !== undefined) {
    args.push("-i");
  }
  if (options.workdir) {
    args.push("-w", options.workdir);
  }
  return run(options, "docker", [...args, container.name, ...command]);
}

/** Streams the archive of the given paths at revision into directory inside the container. */
function extractArchive(
  container: Container,
  revision: string,
  paths: readonly string[],
  directory: string,
): Promise<void> {
  return pipeline(
    ["git", "-C", root, "archive", revision, ...paths],
    ["docker", "exec", "-i", container.name, "tar", "-x", "-C", directory],
  );
}

/** Writes text to a container path with mode 0644 under the container umask. */
async function writeFile(container: Container, path: string, text: string): Promise<void> {
  await exec({ input: text, capture: true }, container, ["tee", path]);
}

function copyOut(container: Container, source: string, destination: string): Promise<string> {
  return run({}, "docker", ["cp", `${container.name}:${source}`, destination]);
}

/** Host directories this run created for its own use; removed when it ends. */
const scratchDirectories = new Set<string>();

function cleanup(): void {
  for (const child of children) {
    child.kill("SIGTERM");
  }
  for (const path of scratchDirectories) {
    rmSync(path, { recursive: true, force: true });
  }
  scratchDirectories.clear();
  for (const name of [...containers]) {
    remove(name);
  }
}

process.on("exit", cleanup);
for (const [signal, number] of [
  ["SIGHUP", 1],
  ["SIGINT", 2],
  ["SIGTERM", 15],
] as const) {
  process.on(signal, () => {
    cleanup();
    process.exit(128 + number);
  });
}

// Commands

/** Builds, checks and packs commit offline into output, using the installed dependencies. */
async function build(commit: string, dependencies: string, output: string): Promise<void> {
  const spec: ContainerSpec = {
    image: nodeImage(commit),
    network: "none",
    env: { npm_config_cache: "/tmp/npm-cache" },
    mounts: [[dependencies, "/deps"]],
  };
  await withContainer(spec, "art-kit-pack", async (container) => {
    await exec({}, container, ["mkdir", "-p", "/tmp/work/source", "/tmp/out"]);
    await extractArchive(
      container,
      commit,
      ["node", "LICENSE", "scripts/node-package.mts"],
      "/tmp/work/source",
    );
    await exec({}, container, [
      "node",
      "/tmp/work/source/scripts/node-package.mts",
      "pack",
      commit,
    ]);
    await copyOut(container, "/tmp/out/.", output);
  });
}

/** Installs the locked dependencies of commit into the new directory output. */
async function provision(commit: string, output: string): Promise<void> {
  const spec: ContainerSpec = {
    image: nodeImage(commit),
    network: "bridge",
  };
  await withContainer(spec, "art-kit-provision", async (container) => {
    await exec({}, container, ["mkdir", "/tmp/tools"]);
    const read = (name: string): string => committed(commit, `node/${name}`);
    await writeFile(container, "/tmp/tools/package.json", read("package.json"));
    await writeFile(container, "/tmp/tools/package-lock.json", read("package-lock.json"));
    await exec({ workdir: "/tmp/tools" }, container, [
      "npm",
      "ci",
      "--ignore-scripts",
      "--no-audit",
      "--no-fund",
      "--cache",
      "/tmp/npm-cache",
    ]);
    await exec({ workdir: "/tmp/tools/node_modules/skia-canvas" }, container, [
      "node",
      "lib/prebuild.mjs",
      "download",
    ]);
    await copyOut(container, "/tmp/tools/node_modules", output);
  });
}

async function pack(outputPath: string): Promise<void> {
  const output = emptyOutput(outputPath);
  const commit = revision();
  const scratch = mkdtempSync(join(tmpdir(), "art-kit-dependencies-"));
  scratchDirectories.add(scratch);
  // The packing container reads the dependencies as another user.
  chmodSync(scratch, 0o755);
  const dependencies = join(scratch, "node_modules");
  await provision(commit, dependencies);
  await build(commit, dependencies, output);
  console.log(`Release artifacts: ${output}`);
}

// Entry point

const USAGE =
  "Usage: node scripts/pack.mts <empty-directory>\n" +
  "or: make pack OUT=<empty-directory>\n" +
  "Writes the tarball, SOURCE_COMMIT and SHA256SUMS of the committed HEAD.";

const args = process.argv.slice(2);
try {
  if (args.length === 1 && ["--help", "-h"].includes(args[0])) {
    console.log(USAGE);
  } else if (args.length !== 1 || args[0].startsWith("-")) {
    throw new Failure(USAGE, 2);
  } else {
    await pack(args[0]);
  }
} catch (error) {
  console.error(error instanceof Failure ? error.message : error);
  process.exitCode = error instanceof Failure ? error.code : 1;
} finally {
  cleanup();
}
