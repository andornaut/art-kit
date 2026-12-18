import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { buildCommand } from "@andornaut/art-kit/build/build";

const manifest = "fingerprints.json";
const text = "inputs/text/retry.txt";
const ttf = "inputs/regular.ttf";
const font = "output/regular.woff2";
const baseline = "Try again ’";
const neutral = "Please try again ’";
const cafe = "Try again at the café ’";

async function glyphKey() {
  const ascii = Array.from({ length: 95 }, (_, index) => 0x20 + index);
  const authored = Array.from(await readFile(text, "utf8"), (char) => char.codePointAt(0));
  return JSON.stringify([...new Set([...ascii, ...authored])].sort((a, b) => a - b));
}

async function fixture(t) {
  // Each test file runs in its own process.
  const cwd = process.cwd();
  const dir = await mkdtemp(join(tmpdir(), "art-kit-derived-inputs-"));
  t.after(async () => {
    process.chdir(cwd);
    await rm(dir, { recursive: true, force: true });
  });
  process.chdir(dir);
  await mkdir("inputs/text", { recursive: true });
  await mkdir("output");
  await writeFile(text, baseline);
  await writeFile(ttf, "TTF v1");
  await writeFile("inputs/preview.txt", "preview");
  const ran = [];
  const messages = [];
  const record = (line) => messages.push(line);
  const derivedInput = {
    paths: ["inputs/text"],
    read: () => {
      activity.reads += 1;
      return activity.read();
    },
  };
  const activity = {
    reads: 0,
    read: glyphKey,
    preview: () => readFile("inputs/preview.txt", "utf8"),
    afterBuild: async () => {},
  };
  const sets = {
    fonts: {
      derivedInput,
      inputs: [ttf],
      outputs: [font],
      build: async () => {
        ran.push("fonts");
        await writeFile(font, `${await readFile(ttf, "utf8")} ${await glyphKey()}`);
        await activity.afterBuild();
      },
    },
    preview: {
      inputs: ["inputs/preview.txt"],
      outputs: ["output/preview.txt"],
      build: async () => {
        ran.push("preview");
        await writeFile("output/preview.txt", await activity.preview());
      },
    },
  };
  const validation = { manifest, inputPaths: ["inputs"] };
  const options = { error: record, log: record, sets, check: { paths: ["output"] }, validation };

  async function run(mode, status, expected = []) {
    ran.length = 0;
    messages.length = 0;
    activity.reads = 0;
    const actual = await buildCommand(options, [mode]);
    const report = messages.join("\n");
    assert.equal(actual, status, `${mode}\n${report}`);
    assert.deepEqual(ran, expected, `${mode} producer calls`);
    return report;
  }

  async function plan() {
    const result = JSON.parse(await run("--plan", 0));
    assert.equal(result.producersLaunched, 0);
    assert.equal(activity.reads, 1);
    return result;
  }

  return { activity, derivedInput, options, plan, run, sets, validation };
}

test("live glyph membership skips neutral text and selects fonts for a new glyph or raw TTF edit", async (t) => {
  const { activity, plan, run } = await fixture(t);
  await run("--regenerate-all", 0, ["fonts", "preview"]);
  assert.equal(activity.reads, 2);
  const initial = await readFile(manifest, "utf8");
  const sealed = JSON.parse(initial);
  const priorKey = await glyphKey();
  assert.equal(JSON.parse(priorKey).length, 96);
  assert.ok(sealed.inputs[text]);
  assert.deepEqual(sealed.derivedInputs, {
    fonts: createHash("sha256").update(JSON.stringify(priorKey)).digest("hex"),
  });

  await writeFile(text, neutral);
  const neutralPlan = await plan();
  assert.deepEqual(neutralPlan.sets, []);
  assert.deepEqual(neutralPlan.changedInputs, []);
  assert.equal(neutralPlan.changedDerivedInputs, undefined);
  await run("--validate", 0);
  assert.equal(activity.reads, 1);
  await run("--regenerate", 0);
  assert.equal(activity.reads, 1);
  assert.equal(await readFile(manifest, "utf8"), initial);

  await writeFile(text, cafe);
  const beforePoints = JSON.parse(priorKey);
  const afterPoints = JSON.parse(await glyphKey());
  assert.equal(afterPoints.length, 97);
  assert.deepEqual(
    afterPoints.filter((point) => !beforePoints.includes(point)),
    [0xe9],
  );
  const changed = await plan();
  assert.deepEqual(changed.sets, ["fonts"]);
  assert.deepEqual(changed.changedDerivedInputs, ["fonts"]);
  assert.deepEqual(changed.changedInputs, []);
  assert.deepEqual(changed.expectedOutputs, [font]);
  assert.match(await run("--validate", 1), /stale/);
  assert.equal(await readFile(manifest, "utf8"), initial);
  await run("--regenerate", 0, ["fonts"]);
  assert.equal(activity.reads, 2);
  await run("--validate", 0);

  await writeFile(ttf, "TTF v2");
  const raw = await plan();
  assert.deepEqual(raw.sets, ["fonts"]);
  assert.deepEqual(raw.changedInputs, [ttf]);
  assert.equal(raw.changedDerivedInputs, undefined);
});

test("raw claims independently match the same path across sets, within a set, and when shared", async (t) => {
  const { plan, run, sets, validation } = await fixture(t);
  sets.preview.inputs.push(text);
  await run("--regenerate-all", 0, ["fonts", "preview"]);
  await writeFile(text, neutral);
  const raw = await plan();
  assert.deepEqual(raw.sets, ["preview"]);
  assert.deepEqual(raw.changedInputs, [text]);
  assert.equal(raw.changedDerivedInputs, undefined);
  await run("--regenerate", 0, ["preview"]);

  sets.fonts.inputs.push(text);
  await run("--regenerate", 0, ["fonts"]);
  await writeFile(text, baseline);
  assert.deepEqual((await plan()).sets, ["fonts", "preview"]);

  sets.fonts.inputs.pop();
  validation.sharedInputs = [text];
  await run("--regenerate-all", 0, ["fonts", "preview"]);
  await writeFile(text, neutral);
  assert.deepEqual((await plan()).sets, ["fonts", "preview"]);
});

test("a receipt without derived inputs stays valid and adopts one by scoped regeneration", async (t) => {
  const { activity, derivedInput, plan, run, sets } = await fixture(t);
  delete sets.fonts.derivedInput;
  sets.fonts.inputs.push(text);
  await run("--regenerate-all", 0, ["fonts", "preview"]);
  const old = await readFile(manifest, "utf8");
  assert.deepEqual(Object.keys(JSON.parse(old)), [
    "contract",
    "inputs",
    "outputs",
    "schema",
    "sets",
  ]);
  await run("--validate", 0);
  assert.equal(activity.reads, 0);
  assert.equal(await readFile(manifest, "utf8"), old);

  sets.fonts.inputs.pop();
  sets.fonts.derivedInput = derivedInput;
  const adoption = await plan();
  assert.deepEqual(adoption.changedDerivedInputs, ["fonts"]);
  assert.deepEqual(adoption.changedSets, ["fonts"]);
  assert.deepEqual(adoption.sets, ["fonts"]);
  await run("--regenerate", 0, ["fonts"]);
  await run("--validate", 0);
});

test("exact hand-kept derived inputs reseal independently of producer runs", async (t) => {
  const { activity, options, plan, run, sets, validation } = await fixture(t);
  const handKept = "output/hand-kept.txt";
  const notice = "output/notice.txt";
  await writeFile(handKept, "168x84\nfirst image");
  await writeFile(notice, "hand-kept notice");
  options.check.static = [handKept, notice];
  validation.inputPaths.push(handKept);
  activity.preview = async () => (await readFile(handKept, "utf8")).split("\n", 1)[0];
  sets.preview.derivedInput = { paths: [handKept], read: activity.preview };

  await run("--regenerate-all", 0, ["fonts", "preview"]);
  const initial = await readFile(manifest, "utf8");
  await writeFile(handKept, "168x84\ndifferent image");
  const neutral = await plan();
  assert.deepEqual(neutral.changedOutputs, [handKept]);
  assert.deepEqual(neutral.sets, []);
  assert.match(await run("--validate", 1), /stale/);
  assert.equal(await readFile(manifest, "utf8"), initial);
  await run("--regenerate", 0);
  assert.notEqual(await readFile(manifest, "utf8"), initial);
  assert.equal(await readFile("output/preview.txt", "utf8"), "168x84");
  await run("--validate", 0);

  await writeFile(handKept, "48x42\nsmaller image");
  const resized = await plan();
  assert.deepEqual(resized.changedDerivedInputs, ["preview"]);
  assert.deepEqual(resized.sets, ["preview"]);
  await run("--regenerate", 0, ["preview"]);
  assert.equal(await readFile(handKept, "utf8"), "48x42\nsmaller image");
  assert.equal(await readFile("output/preview.txt", "utf8"), "48x42");
  const scoped = await readFile(manifest, "utf8");
  await run("--regenerate-all", 0, ["fonts", "preview"]);
  assert.equal(await readFile(manifest, "utf8"), scoped);

  await writeFile(notice, "changed notice");
  assert.match(await run("--regenerate", 1), /Static or retired art changed/);
  assert.equal(await readFile(manifest, "utf8"), scoped);
  await rm(handKept);
  assert.match(await run("--validate", 1), /Missing fingerprint path "output\/hand-kept\.txt"/);
});

test("invalid derived declarations and keys fail before launching any producer", async (t) => {
  const { activity, derivedInput, run, sets } = await fixture(t);
  const invalid = [
    [null, /Invalid derived art input for set fonts/],
    [{ ...derivedInput, paths: [] }, /Invalid derived art input for set fonts/],
    [{ ...derivedInput, paths: [text, text] }, /Invalid derived art input for set fonts/],
    [{ ...derivedInput, paths: [7] }, /Invalid derived art input for set fonts/],
    [{ ...derivedInput, paths: ["./inputs/text"] }, /Invalid fingerprint path/],
    [{ ...derivedInput, paths: ["outside.txt"] }, /outside input scan paths/],
    [{ ...derivedInput, paths: [font] }, /overlaps output scan paths/],
    [{ ...derivedInput, paths: [text, "inputs/missing"] }, /Missing declared art input/],
    [{ ...derivedInput, read: "read" }, /Invalid derived art input for set fonts/],
  ];
  for (const [declaration, message] of invalid) {
    sets.fonts.derivedInput = declaration;
    // eslint-disable-next-line no-await-in-loop
    assert.match(await run("--regenerate-all", 1), message);
    assert.equal(activity.reads, 0);
  }
  sets.fonts.derivedInput = derivedInput;
  activity.read = () => 7;
  assert.match(await run("--plan", 1), /fonts: read\(\) must return a string/);
  await writeFile("inputs/unclaimed.txt", "extra");
  assert.match(await run("--validate", 1), /Unclaimed art input inputs\/unclaimed.txt/);
  assert.equal(activity.reads, 0);
});

test("regeneration restores the output and receipt after raw drift, semantic drift or a failed read", async (t) => {
  const { activity, run } = await fixture(t);
  await run("--regenerate-all", 0, ["fonts", "preview"]);
  const prior = await readFile(manifest, "utf8");
  const priorFont = await readFile(font, "utf8");
  await writeFile(text, cafe);

  const attempts = [
    [() => writeFile(text, `${cafe} again`), /Art inputs changed during regeneration/],
    [
      () => {
        activity.read = () => "different key";
      },
      /Derived art inputs changed during regeneration: fonts/,
    ],
    [
      () => {
        activity.read = () => Promise.reject(new Error("collector failed"));
      },
      /Cannot read derived art input for set fonts: collector failed/,
    ],
  ];
  for (const [afterBuild, message] of attempts) {
    activity.afterBuild = afterBuild;
    // eslint-disable-next-line no-await-in-loop
    assert.match(await run("--regenerate", 1, ["fonts"]), message);
    assert.equal(activity.reads, 2);
    // eslint-disable-next-line no-await-in-loop
    assert.equal(await readFile(manifest, "utf8"), prior);
    // eslint-disable-next-line no-await-in-loop
    assert.equal(await readFile(font, "utf8"), priorFont);
    Object.assign(activity, { read: glyphKey });
    // eslint-disable-next-line no-await-in-loop
    await writeFile(text, cafe);
  }
  activity.afterBuild = async () => {};
  await run("--regenerate", 0, ["fonts"]);
  await run("--validate", 0);
});
