import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, relative, sep } from "node:path";
import test from "node:test";

import { decodePng } from "@andornaut/art-kit/build/png";
import { spriteSheet, writeSpriteSheet } from "@andornaut/art-kit/build/spriteSheet";

const fixtures = process.env.ART_KIT_TEST_FIXTURES;
assert.ok(fixtures, "Required fixture directory");
// Frozen Aseprite 1.2.30 exports; see fixtures/README.md.
const directory = join(fixtures, "sprite-sheet");
const { cases } = JSON.parse(readFileSync(join(directory, "cases.json"), "utf8"));
const reference = (name) => ({
  data: readFileSync(join(directory, `${name}.json`), "utf8"),
  sheet: new Uint8Array(readFileSync(join(directory, `${name}.png`))),
});

// A generated case's frames are rows of palette indices, "." for clear.
const decodeRows = (palette, rows) =>
  rows.map((row) => [...row].map((c) => (c === "." ? null : palette[Number(c)])));

function generatedTags({ palette, tags }) {
  return tags.map(([name, frames, ms]) => [
    name,
    frames.map((rows) => decodeRows(palette, rows)),
    ms,
  ]);
}

// A frozen export's tags, read back from its decoded sheet and metadata.
function exportedTags(data, image) {
  const json = JSON.parse(data);
  const entries = Object.values(json.frames);
  const frames = entries.map(({ frame: r }) =>
    Array.from({ length: r.h }, (_, y) =>
      Array.from({ length: r.w }, (__, x) => {
        const i = ((r.y + y) * image.width + r.x + x) * 4;
        return image.data[i + 3] === 0
          ? null
          : Array.from(image.data.subarray(i, i + 3), (v) => v.toString(16).padStart(2, "0")).join(
              "",
            );
      }),
    ),
  );
  return json.meta.frameTags.map(({ from, name, to }) => [
    name,
    frames.slice(from, to + 1),
    entries.slice(from, to + 1).map(({ duration }) => duration),
  ]);
}

// Repeat a duration strip, a sliced grid and a production grid that spans PNG batches.
const repeatCases = new Set(["strip-durations", "slices-columns", "chibi-background-deer-large"]);

for (const c of cases) {
  test(`${c.name} (${c.source}) preserves JSON and RGBA`, () => {
    const expected = reference(c.name);
    const pixels = decodePng(expected.sheet);
    const tags = c.source === "generated" ? generatedTags(c) : exportedTags(expected.data, pixels);
    const options = { key: c.key, image: c.image, ...c.options };
    const actual = spriteSheet(options, tags);
    assert.equal(actual.data, expected.data);
    assert.deepEqual(decodePng(actual.sheet), pixels);
    if (repeatCases.has(c.name)) {
      assert.deepEqual(spriteSheet(options, tags), actual);
    }
  });
}

const frame = [
  [null, "ff0000"],
  ["00ff00", null],
];
const tags = [
  ["walk", [frame, frame], [100, 200]],
  ["idle", [frame], 1000],
];

test("writeSpriteSheet creates directories and names the sheet file as meta.image", async () => {
  const scratch = await mkdtemp(join(tmpdir(), "sprite-sheet-test-"));
  try {
    const paths = { sheet: join(scratch, "a", "b sheet.png"), data: join(scratch, "c", "b.json") };
    await writeSpriteSheet(paths, { key: "b", columns: 2 }, tags);
    const expected = spriteSheet({ key: "b", image: "b sheet.png", columns: 2 }, tags);
    assert.equal(await readFile(paths.data, "utf8"), expected.data);
    assert.deepEqual(new Uint8Array(await readFile(paths.sheet)), expected.sheet);
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
});

test("writeSpriteSheet rejects colliding paths before creating outputs", async () => {
  const scratch = await mkdtemp(join(tmpdir(), "sprite-sheet-test-"));
  try {
    const sheet = join(scratch, "output", "sheet.png");
    const data = [relative(process.cwd(), scratch), "other", "..", "output", "sheet.png"].join(sep);
    await assert.rejects(writeSpriteSheet({ sheet, data }, { key: "b" }, tags), {
      name: "RangeError",
      message: /PNG and JSON must resolve to different paths/,
    });
    assert.deepEqual(await readdir(scratch), []);
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
});

test("spriteSheet rejects invalid columns, margins, durations and frames", () => {
  const options = { key: "k", image: "k.png" };
  const cases = [
    ...[0, -1, 1.5, true, NaN].map((columns) => [
      { ...options, columns },
      tags,
      /Columns must be a positive safe integer/,
    ]),
    ...[
      [0, 0, 2, 0],
      [0, 1, 0, 1],
      [-1, 0, 0, 0],
      [0.5, 0, 0, 0],
    ].map((margins) => [{ ...options, margins }, tags, /leave a centre/]),
    [options, [["t", [frame, frame], [100]]], /Tag t must have one duration per frame/],
    [options, [["t", [frame], NaN]], /Duration must be finite/],
    [options, [["t", [frame, [["ff0000"]]], 100]], /2x2/],
    [
      options,
      [
        ["t", [frame], 100],
        ["empty", [], 100],
      ],
      /Tag empty must have frames/,
    ],
    [options, [], /First frame must have pixels/],
  ];
  for (const [opts, t, error] of cases) {
    assert.throws(() => spriteSheet(opts, t), error);
  }
});
