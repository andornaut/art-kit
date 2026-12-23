import assert from "node:assert/strict";
import {
  cp,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rename,
  rm,
  stat,
  utimes,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { buildCommand } from "@andornaut/art-kit/build/build";

const manifest = "fingerprints.json";
const allSets = ["tiles", "atlas", "preview"];
const stamped = new Date("2000-01-01T00:00:00Z");

// Each test file runs in its own process. Restore its CWD before removing the fixture.
async function fixture(t) {
  const cwd = process.cwd();
  const dir = await mkdtemp(join(tmpdir(), "art-kit-build-validation-"));
  t.after(async () => {
    process.chdir(cwd);
    await rm(dir, { recursive: true, force: true });
  });
  process.chdir(dir);
  await mkdir("inputs");
  await mkdir("output");
  await writeFile("inputs/ground.txt", "ground");
  await writeFile("inputs/colours.txt", "green");
  await writeFile("inputs/caption.txt", "caption");
  await writeFile("output/LICENSE.txt", "licence");

  const ran = [];
  const messages = [];
  const record = (line) => messages.push(line);

  const sets = {
    tiles: {
      inputs: ["inputs/ground.txt"],
      outputs: ["output/terrain.txt"],
      build: async () => {
        ran.push("tiles");
        await writeFile("output/terrain.txt", await readFile("inputs/ground.txt"));
      },
    },
    atlas: {
      inputs: ["inputs/colours.txt"],
      outputs: ["output/sheet.txt"],
      needs: ["tiles"],
      build: async () => {
        ran.push("atlas");
        const terrain = await readFile("output/terrain.txt", "utf8");
        const colours = await readFile("inputs/colours.txt", "utf8");
        await writeFile("output/sheet.txt", `${terrain} ${colours}`);
      },
    },
    preview: {
      inputs: ["inputs/caption.txt"],
      outputs: ["output/card.txt"],
      build: async () => {
        ran.push("preview");
        await writeFile("output/card.txt", await readFile("inputs/caption.txt"));
      },
    },
  };
  const options = {
    sets,
    check: { paths: ["output"], static: ["output/LICENSE.txt"] },
    validation: { manifest, inputPaths: ["inputs"] },
    error: record,
    log: record,
  };

  async function run(flag, status, expected = []) {
    ran.length = 0;
    messages.length = 0;
    const actual = await buildCommand(options, [flag]);
    const report = messages.join("\n");
    assert.equal(actual, status, `${flag}\n${report}`);
    assert.deepEqual(ran, expected, `${flag} producer calls\n${report}`);
    return report;
  }

  async function seal() {
    await run("--regenerate-all", 0, allSets);
    await utimes(manifest, stamped, stamped);
    return receipt();
  }

  return { options, run, seal };
}

async function receipt() {
  return { bytes: await readFile(manifest), mtime: (await stat(manifest)).mtimeMs };
}

async function file(path) {
  return readFile(path, "utf8");
}

function assertAffected(report, expected) {
  const names = report.match(/\b(?:tiles|atlas|preview)\b/g) ?? [];
  assert.deepEqual([...new Set(names)].sort(), [...expected].sort(), report);
}

test("full regeneration seals all outputs and clean validation and regeneration leave them alone", async (t) => {
  const { run, seal } = await fixture(t);
  const before = await seal();
  assert.equal(await file("output/terrain.txt"), "ground");
  assert.equal(await file("output/sheet.txt"), "ground green");
  assert.equal(await file("output/card.txt"), "caption");
  await utimes("output/card.txt", stamped, stamped);
  await run("--validate", 0);
  await run("--regenerate", 0);
  assert.deepEqual(await receipt(), before);
  assert.equal((await stat("output/card.txt")).mtimeMs, stamped.getTime());
  assert.equal(await file("output/LICENSE.txt"), "licence");
});

test("regeneration reports how many sets it rebuilt", async (t) => {
  const { run } = await fixture(t);
  const report = /^Recorded art fingerprints for (.*)$/m;
  assert.equal((await run("--regenerate-all", 0, allSets)).match(report)[1], "3 rebuilt sets");
  await writeFile("inputs/caption.txt", "changed caption");
  assert.equal((await run("--regenerate", 0, ["preview"])).match(report)[1], "1 rebuilt set");
});

test("a changed producer input selects its consumer and downstream sets deterministically", async (t) => {
  const { run, seal } = await fixture(t);
  const before = await seal();
  await writeFile("inputs/ground.txt", "stone");
  const report = await run("--validate", 1);
  assertAffected(report, ["tiles", "atlas"]);
  assert.equal(await run("--validate", 1), report);
  assert.deepEqual(await receipt(), before);
  assert.equal(await file("output/terrain.txt"), "ground");
  assert.equal(await file("output/sheet.txt"), "ground green");

  await run("--regenerate", 0, ["tiles", "atlas"]);
  assert.equal(await file("output/terrain.txt"), "stone");
  assert.equal(await file("output/sheet.txt"), "stone green");
  assert.equal(await file("output/card.txt"), "caption");
  assert.notDeepEqual((await receipt()).bytes, before.bytes);
  await run("--validate", 0);
});

for (const { damage, name, verify } of [
  {
    name: "modified",
    damage: () => writeFile("output/sheet.txt", "tampered"),
    verify: async () => assert.equal(await file("output/sheet.txt"), "tampered"),
  },
  {
    name: "missing",
    damage: () => rm("output/sheet.txt"),
    verify: () => assert.rejects(file("output/sheet.txt"), { code: "ENOENT" }),
  },
]) {
  test(`a ${name} output selects only its writer when the writer has no downstream sets`, async (t) => {
    const { run, seal } = await fixture(t);
    const before = await seal();
    await damage();
    assertAffected(await run("--validate", 1), ["atlas"]);
    await verify();
    assert.deepEqual(await receipt(), before);

    await run("--regenerate", 0, ["atlas"]);
    assert.equal(await file("output/sheet.txt"), "ground green");
    await run("--validate", 0);
  });
}

test("a change to a shared input selects every producer", async (t) => {
  const { options, run, seal } = await fixture(t);
  options.validation.sharedInputs = ["inputs/theme.txt"];
  await writeFile("inputs/theme.txt", "summer");
  const before = await seal();
  await writeFile("inputs/theme.txt", "winter");
  assertAffected(await run("--validate", 1), allSets);
  assert.deepEqual(await receipt(), before);
  await run("--regenerate", 0, allSets);
  await run("--validate", 0);
});

test("a shared output selects all its writers when an input or the shared file changes", async (t) => {
  const { options, run, seal } = await fixture(t);
  const shared = "output/shared.json";
  const owners = ["atlas", "preview"];
  options.validation.sharedOutputs = { [shared]: owners };
  for (const owner of owners) {
    const set = options.sets[owner];
    const build = set.build;
    set.outputs.push(shared);
    set.build = async () => {
      await build();
      const prior = owner === "atlas" ? "" : await file(shared);
      await writeFile(shared, `${prior}${owner}\n`);
    };
  }
  const before = await seal();
  await run("--validate", 0);

  await writeFile("inputs/colours.txt", "blue");
  assertAffected(await run("--validate", 1), owners);
  assert.deepEqual(await receipt(), before);
  await run("--regenerate", 0, owners);
  assert.equal(await file("output/sheet.txt"), "ground blue");
  await run("--validate", 0);

  await writeFile(shared, '{"changed":true}\n');
  assertAffected(await run("--validate", 1), owners);
  assert.equal(await file(shared), '{"changed":true}\n');
  await run("--regenerate", 0, owners);
  assert.equal(await file(shared), "atlas\npreview\n");
  await run("--validate", 0);
});

test("an unclaimed artifact fails validation and cannot be sealed by regeneration", async (t) => {
  const { run, seal } = await fixture(t);
  const before = await seal();
  await writeFile("output/orphan.txt", "orphan");
  assert.match(await run("--validate", 1), /orphan\.txt/);
  assert.deepEqual(await receipt(), before);
  assert.match(await run("--regenerate", 1), /orphan\.txt/);
  assert.deepEqual(await receipt(), before);
  assert.equal(await file("output/orphan.txt"), "orphan");
});

test("a producer that adds an unclaimed artifact cannot seal a new receipt", async (t) => {
  const { options, run, seal } = await fixture(t);
  const before = await seal();
  const build = options.sets.preview.build;
  options.sets.preview.build = async () => {
    await build();
    await writeFile("output/orphan.txt", "orphan");
  };
  await writeFile("inputs/caption.txt", "new caption");
  assert.match(await run("--regenerate", 1, ["preview"]), /orphan\.txt/);
  assert.deepEqual(await receipt(), before);
});

for (const { edit, name } of [
  {
    name: "an output that escapes the checkout",
    edit: (options) => options.sets.preview.outputs.push("../escape.txt"),
  },
  {
    name: "a directory declared as a generated file",
    edit: async (options) => {
      await mkdir("output/folder");
      options.sets.preview.outputs.push("output/folder");
    },
  },
  {
    name: "an exact output overlap without a shared-output declaration",
    edit: (options) => options.sets.preview.outputs.push("output/sheet.txt"),
  },
  {
    name: "a shared-output declaration with the wrong writers",
    edit: (options) => {
      options.sets.preview.outputs.push("output/sheet.txt");
      options.validation.sharedOutputs = { "output/sheet.txt": ["atlas", "tiles"] };
    },
  },
]) {
  test(`full regeneration rejects ${name} and leaves the receipt alone`, async (t) => {
    const { options, run, seal } = await fixture(t);
    const before = await seal();
    await edit(options);
    await run("--validate", 1);
    await run("--regenerate-all", 1);
    assert.deepEqual(await receipt(), before);
  });
}

test("changed declarations require explicit full regeneration even when output bytes are current", async (t) => {
  const { options, run, seal } = await fixture(t);
  const before = await seal();
  options.sets.preview.needs = ["tiles"];
  await run("--validate", 1);
  await run("--regenerate", 1);
  assert.deepEqual(await receipt(), before);
  await run("--regenerate-all", 0, allSets);
  assert.notDeepEqual((await receipt()).bytes, before.bytes);
  await run("--validate", 0);
});

test("existing outputs cannot be adopted without a valid receipt", async (t) => {
  const { run, seal } = await fixture(t);
  await seal();
  await rm(manifest);
  const missing =
    "Art declarations lack matching evidence; review and use --regenerate-all (fingerprints.json)";
  assert.equal(await run("--validate", 1), missing);
  assert.equal(await run("--regenerate", 1), missing);
  await assert.rejects(file(manifest), { code: "ENOENT" });

  const invalid = async (text) => {
    await writeFile(manifest, text);
    const corrupt = await receipt();
    assert.equal(await run("--validate", 1), "Invalid art validation manifest: fingerprints.json");
    await run("--regenerate", 1);
    assert.deepEqual(await receipt(), corrupt);
  };
  await invalid("{");
  await invalid("{}");
  await run("--regenerate-all", 0, allSets);
  await run("--validate", 0);
});

test("a new output declaration rebuilds only its owning group", async (t) => {
  const { options, run, seal } = await fixture(t);
  await seal();
  const { build, outputs } = options.sets.preview;
  outputs.push("output/caption.txt");
  options.sets.preview.build = async () => {
    await build();
    await writeFile("output/caption.txt", "caption footprint");
  };
  assertAffected(await run("--validate", 1), ["preview"]);
  await run("--regenerate", 0, ["preview"]);
  assert.equal(await file("output/caption.txt"), "caption footprint");
  await run("--validate", 0);
});

test("a producer that skips a stale output fails and preserves the prior files and receipt", async (t) => {
  const { options, run, seal } = await fixture(t);
  const before = await seal();
  await writeFile("inputs/caption.txt", "changed caption");
  options.sets.preview.build = async () => {};
  assert.match(await run("--regenerate", 1), /Missing generated art output output\/card\.txt/);
  assert.equal(await file("output/card.txt"), "caption");
  assert.deepEqual(await receipt(), before);
});

test("a failed first regeneration deletes the outputs it created", async (t) => {
  const { options, run } = await fixture(t);
  options.sets.preview.build = async () => {
    throw new Error("producer failed");
  };
  assert.match(await run("--regenerate-all", 1, ["tiles", "atlas"]), /producer failed/);
  assert.deepEqual(await readdir("output"), ["LICENSE.txt"]);
  assert.deepEqual(await readdir("."), ["inputs", "output"]);
});

test("a producer that changes another set's output cannot seal a new receipt", async (t) => {
  const { options, run, seal } = await fixture(t);
  const before = await seal();
  await writeFile("inputs/caption.txt", "changed caption");
  const build = options.sets.preview.build;
  options.sets.preview.build = async () => {
    await build();
    await writeFile("output/terrain.txt", "overwritten");
  };
  assert.match(
    await run("--regenerate", 1, ["preview"]),
    /Regeneration changed output outside the selected sets: output\/terrain\.txt/,
  );
  assert.equal(await file("output/card.txt"), "caption");
  assert.deepEqual(await receipt(), before);
});

test("the JSON plan reports an input change and downstream outputs without launching producers", async (t) => {
  const { run, seal } = await fixture(t);
  const before = await seal();
  const clean = JSON.parse(await run("--plan", 0));
  assert.deepEqual(clean.sets, []);
  assert.deepEqual(clean.expectedOutputs, []);
  await writeFile("inputs/ground.txt", "stone");

  assert.deepEqual(JSON.parse(await run("--plan", 0)), {
    changedInputs: ["inputs/ground.txt"],
    changedOutputs: [],
    changedSets: [],
    expectedOutputs: ["output/sheet.txt", "output/terrain.txt"],
    producersLaunched: 0,
    sets: ["tiles", "atlas"],
  });
  assert.equal(await file("output/terrain.txt"), "ground");
  assert.deepEqual(await receipt(), before);
});

test("a receipt path that is a directory fails before the lock or any producer", async (t) => {
  const { run } = await fixture(t);
  await mkdir(manifest);
  await writeFile(join(manifest, "stray.txt"), "x");
  assert.match(
    await run("--regenerate-all", 1),
    /Art validation manifest must be a file: fingerprints\.json/,
  );
  assert.deepEqual(await readdir("."), [manifest, "inputs", "output"]);
});

// Without the lock the second run waits on the first producer forever, so the timeout fails it.
test(
  "a second regeneration cannot change outputs while a producer is running",
  { timeout: 10_000 },
  async (t) => {
    const { options, run, seal } = await fixture(t);
    await seal();
    await writeFile("inputs/caption.txt", "changed caption");

    const entered = Promise.withResolvers();
    const finish = Promise.withResolvers();
    const build = options.sets.preview.build;
    options.sets.preview.build = async () => {
      entered.resolve();
      await finish.promise;
      await build();
    };
    const first = buildCommand(options, ["--regenerate"]);
    try {
      await Promise.race([entered.promise, first]);
      assert.equal(
        await run("--regenerate", 1),
        "Art regeneration already holds fingerprints.json.lock; if no regeneration is running, " +
          'follow "Interrupted regeneration" in the Art Kit build runner reference ' +
          "(docs/reference/build-runner.md)",
      );
    } finally {
      finish.resolve();
      assert.equal(await first, 0);
    }
    await run("--validate", 0);
    assert.equal(await file("output/card.txt"), "changed caption");
  },
);

test("watched dependencies skip untouched consumers and rebuild when exports differ", async (t) => {
  const { options, run, seal } = await fixture(t);
  options.sets.atlas.needsOutputs = { tiles: ["output/terrain.txt"] };
  options.sets.preview.needs = ["atlas"];
  options.sets.tiles.inputs.push("inputs/extra.txt");
  options.sets.tiles.outputs.push("output/extra.txt");
  const build = options.sets.tiles.build;
  options.sets.tiles.build = async () => {
    await build();
    await writeFile("output/extra.txt", await file("inputs/extra.txt"));
  };
  await writeFile("inputs/extra.txt", "first");
  const recorded = await seal();
  await utimes("output/sheet.txt", stamped, stamped);
  await writeFile("inputs/extra.txt", "second");

  const plan = JSON.parse(await run("--plan", 0));
  assert.deepEqual(plan.sets, allSets);
  assert.deepEqual(plan.conditionalSets, ["atlas", "preview"]);
  await run("--validate", 1);
  assert.deepEqual(await receipt(), recorded);
  assert.match(
    await run("--regenerate", 0, ["tiles"]),
    /^Recorded art fingerprints for 1 rebuilt set$/m,
  );
  assert.equal(await file("output/extra.txt"), "second");
  assert.equal((await stat("output/sheet.txt")).mtimeMs, stamped.getTime());
  await run("--validate", 0);

  await rm("output/terrain.txt");
  await run("--regenerate", 0, allSets);
  await writeFile("inputs/ground.txt", "stone");
  await run("--regenerate", 0, allSets);
  assert.equal(await file("output/sheet.txt"), "stone green");
});

test("watched dependency rejects invalid paths before starting a producer", async (t) => {
  const { options, run } = await fixture(t);
  options.sets.atlas.needsOutputs = { tiles: ["output/card.txt"] };
  assert.match(await run("--regenerate-all", 1), /is not written by tiles/);
});

test("a later conditional failure restores earlier outputs and the old receipt", async (t) => {
  const { options, run, seal } = await fixture(t);
  options.sets.atlas.needsOutputs = { tiles: ["output/terrain.txt"] };
  const before = await seal();
  const build = options.sets.atlas.build;
  options.sets.atlas.build = async () => {
    await build();
    throw new Error("producer failed");
  };
  await writeFile("inputs/ground.txt", "stone");
  assert.match(await run("--regenerate", 1, ["tiles", "atlas"]), /producer failed/);
  assert.equal(await file("output/terrain.txt"), "ground");
  assert.equal(await file("output/sheet.txt"), "ground green");
  assert.deepEqual(await receipt(), before);
});

test("conditional admission retains eager execution for a possible shared writer", async (t) => {
  const { options, run, seal } = await fixture(t);
  const shared = "output/shared.txt";
  options.sets.atlas.needsOutputs = { tiles: ["output/terrain.txt"] };
  options.validation.sharedOutputs = { [shared]: ["atlas", "preview"] };
  for (const name of ["atlas", "preview"]) {
    const set = options.sets[name];
    const build = set.build;
    set.outputs.push(shared);
    set.build = async () => {
      await build();
      const prior = name === "atlas" ? "" : await file(shared);
      await writeFile(shared, prior + name);
    };
  }

  await seal();
  const build = options.sets.tiles.build;
  options.sets.tiles.build = async () => {
    await build();
    await writeFile("output/terrain.txt", "ground");
  };
  await writeFile("inputs/ground.txt", "changed input, unchanged output");
  const plan = JSON.parse(await run("--plan", 0));
  assert.deepEqual(plan.sets, allSets);
  assert.equal(plan.conditionalSets, undefined);
  await run("--regenerate", 0, allSets);
  assert.equal(await file(shared), "atlaspreview");
});

test("a later write cannot invalidate an unchanged output used to skip a consumer", async (t) => {
  const { options, run, seal } = await fixture(t);
  options.sets.atlas.needsOutputs = { tiles: ["output/terrain.txt"] };
  const before = await seal();
  const buildTiles = options.sets.tiles.build;
  options.sets.tiles.build = async () => {
    await buildTiles();
    await writeFile("output/terrain.txt", "ground");
  };
  const buildPreview = options.sets.preview.build;
  options.sets.preview.build = async () => {
    await buildPreview();
    await writeFile("output/terrain.txt", "invalid after skip");
  };
  await writeFile("inputs/ground.txt", "changed input, unchanged output");
  await writeFile("inputs/caption.txt", "different caption");

  assert.match(
    await run("--regenerate", 1, ["tiles", "preview"]),
    /after its consumer was skipped/,
  );
  assert.equal(await file("output/terrain.txt"), "ground");
  assert.equal(await file("output/card.txt"), "caption");
  assert.deepEqual(await receipt(), before);
});

test("receipt modes report usage and configuration errors and propagate unexpected ones", async (t) => {
  const { options, seal } = await fixture(t);
  await seal();
  const errors = [];
  const command = { ...options, error: (line) => errors.push(line), usage: "USAGE" };
  const unchecked = { ...command, check: undefined };
  assert.equal(await buildCommand({ ...unchecked, validation: undefined }, ["--validate"]), 2);
  assert.equal(await buildCommand(unchecked, ["--validate"]), 1);
  assert.equal(await buildCommand(command, ["--plan", "tiles"]), 2);
  assert.deepEqual(errors, [
    "unknown option --validate",
    "USAGE",
    "validation needs check paths",
    "--plan takes no set arguments",
    "USAGE",
  ]);
  const bug = new TypeError("log failed");
  const failing = {
    ...command,
    log: () => {
      throw bug;
    },
  };
  await assert.rejects(buildCommand(failing, ["--plan"]), bug);
});

async function backupDirectory() {
  const entries = await readdir(".");
  const [name] = entries.filter((entry) => entry.startsWith(".art-output-backup-"));
  return name;
}

for (const fails of [false, true]) {
  test(`a replaced backup directory is never ${fails ? "restored from" : "removed"}`, async (t) => {
    const { options, run, seal } = await fixture(t);
    const before = await seal();
    await writeFile("inputs/caption.txt", "changed caption");
    const build = options.sets.preview.build;
    options.sets.preview.build = async () => {
      const backup = await backupDirectory();
      await rename(backup, "moved");
      await cp("moved", backup, { recursive: true });
      await build();
      if (fails) {
        throw new Error("producer failed");
      }
    };
    const changed = /Art output backup directory changed: .*\.art-output-backup-/;
    if (fails) {
      await assert.rejects(buildCommand(options, ["--regenerate"]), (caught) => {
        assert.match(caught.message, /producer failed\. Art output rollback incomplete\./);
        assert.match(caught.errors[1].message, changed);
        return true;
      });
      assert.deepEqual(await receipt(), before);
    } else {
      assert.match(await run("--regenerate", 1, ["preview"]), changed);
      await run("--validate", 0);
    }
    assert.equal(await file(`${await backupDirectory()}/output/card.txt`), "caption");
    assert.equal(await file("moved/output/card.txt"), "caption");
  });
}

test("preparing an output never overwrites a file already in the backup", async (t) => {
  const { options, run, seal } = await fixture(t);
  options.sets.atlas.needsOutputs = { tiles: ["output/terrain.txt"] };
  const before = await seal();
  const build = options.sets.tiles.build;
  options.sets.tiles.build = async () => {
    await build();
    await mkdir(`${await backupDirectory()}/output`, { recursive: true });
    await writeFile(`${await backupDirectory()}/output/sheet.txt`, "planted");
  };
  await writeFile("inputs/ground.txt", "stone");
  assert.match(
    await run("--regenerate", 1, ["tiles"]),
    /Art output backup already exists: \.art-output-backup-[^/]+\/output\/sheet\.txt/,
  );
  assert.equal(await file("output/terrain.txt"), "ground");
  assert.equal(await file("output/sheet.txt"), "ground green");
  assert.deepEqual(await receipt(), before);
  assert.equal(await backupDirectory(), undefined);
});

test("a missing backup file stops the rollback and keeps the backup directory", async (t) => {
  const { options, seal } = await fixture(t);
  const before = await seal();
  await writeFile("inputs/caption.txt", "changed caption");
  options.sets.preview.build = async () => {
    await rm(`${await backupDirectory()}/output/card.txt`);
    throw new Error("producer failed");
  };
  await assert.rejects(buildCommand(options, ["--regenerate"]), (caught) => {
    assert.match(caught.message, /rollback incomplete\. Check backups at .*\.art-output-backup-/);
    assert.match(
      caught.errors[1].message,
      /Missing art output backup: \.art-output-backup-[^/]+\/output\/card\.txt/,
    );
    return true;
  });
  assert.deepEqual(await receipt(), before);
  assert.notEqual(await backupDirectory(), undefined);
});
