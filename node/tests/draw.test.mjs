import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

import { arc, ellipse, line, point, polygon, rectangle } from "@andornaut/art-kit/build/draw";

const fixtures = process.env.ART_KIT_TEST_FIXTURES;
assert.ok(fixtures, "Required ART_KIT_TEST_FIXTURES fixture directory");
const fixture = JSON.parse(readFileSync(join(fixtures, "draw.json"), "utf8"));

function background(width, height) {
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      data.set(
        [
          (x * 29 + y * 7) & 255,
          (x * 11 + y * 31) & 255,
          (x * 5 + y * 13 + 90) & 255,
          (x * 3 + y * 17 + 20) & 255,
        ],
        (y * width + x) * 4,
      );
    }
  }
  return { data, height, width };
}

// Fixtures record Pillow's argument shapes: [x, y] points, [x0, y0, x1, y1] boxes and line's
// joint argument, always null here.
function draw({ args, op }, image) {
  const { end, start, ...rest } = args;
  assert.equal(rest.joint ?? null, null);
  delete rest.box;
  delete rest.joint;
  delete rest.points;
  const points = args.points?.map(([x, y]) => ({ x, y }));
  const box = args.box && { x0: args.box[0], y0: args.box[1], x1: args.box[2], y1: args.box[3] };
  const style = Object.fromEntries(
    Object.entries(rest).map(([key, value]) => [
      key,
      key === "fill" || key === "outline" ? fixture.colours[value] : value,
    ]),
  );
  switch (op) {
    case "point":
      return point(style.fill, points, image);
    case "line":
      return line(style, points, image);
    case "polygon":
      return polygon(style, points, image);
    case "ellipse":
      return ellipse(style, box, image);
    case "rectangle":
      return rectangle(style, box, image);
    case "arc":
      return arc(style, box, start, end, image);
    default:
      throw new Error(`Unknown op ${op}`);
  }
}

test("draw fixtures come from Pillow 13.0.0 and cover every operation", () => {
  assert.equal(fixture.pillow, "13.0.0");
  const ops = new Set(fixture.cases.map((c) => c.op));
  assert.deepEqual([...ops].sort(), ["arc", "ellipse", "line", "point", "polygon", "rectangle"]);
  assert.ok(fixture.cases.some((c) => c.error));
  assert.ok(fixture.cases.some((c) => c.rgba));
});

for (const op of new Set(fixture.cases.map((c) => c.op))) {
  test(`${op} matches Pillow RGBA bytes exactly`, () => {
    const failures = [];
    for (const [index, c] of fixture.cases.entries()) {
      if (c.op !== op) {
        continue;
      }
      const image = background(...c.size);
      let threw = false;
      try {
        draw(c, image);
      } catch (error) {
        if (!(error instanceof RangeError)) {
          throw error;
        }
        threw = true;
      }
      const hash = createHash("sha256").update(image.data).digest("hex").slice(0, 16);
      if (threw !== Boolean(c.error) || hash !== c.sha256) {
        failures.push(index);
      }
      if (c.rgba) {
        assert.deepEqual(Buffer.from(image.data), Buffer.from(c.rgba, "base64"), `case ${index}`);
      }
    }
    assert.deepEqual(failures, []);
  });
}

test("drawing writes ink directly, including alpha, without blending", () => {
  const image = { data: new Uint8Array(4 * 4 * 4).fill(200), height: 4, width: 4 };
  rectangle({ fill: [10, 20, 30, 0] }, { x0: 1, y0: 1, x1: 2, y1: 2 }, image);
  assert.deepEqual([...image.data.subarray(20, 24)], [10, 20, 30, 0]);
  assert.deepEqual([...image.data.subarray(0, 4)], [200, 200, 200, 200]);
});

test("colours must be four bytes", () => {
  const image = { data: new Uint8Array(4), height: 1, width: 1 };
  assert.throws(() => point([255, 255, 255], [{ x: 0, y: 0 }], image), RangeError);
  assert.throws(() => point([256, 0, 0, 255], [{ x: 0, y: 0 }], image), RangeError);
});

test("bounds are read before the style is checked", () => {
  const image = { data: new Uint8Array(4), height: 1, width: 1 };
  const style = { fill: [256, 0, 0, 255] };
  assert.throws(() => rectangle(style, undefined, image), TypeError);
  assert.throws(() => ellipse(style, undefined, image), TypeError);
  assert.throws(() => arc(style, undefined, 0, 90, image), TypeError);
});

test("boxed operations reject nonfinite bounds even at zero width", () => {
  const bounds = { x0: 0, x1: 2, y0: 0, y1: 2 };
  const style = { width: 0 };
  const arcStyle = { fill: [1, 2, 3, 4], width: 0 };
  const image = background(3, 3);
  const original = image.data.slice();
  for (const patch of [{ x0: NaN }, { x1: Infinity }, { y0: -Infinity }, { y1: NaN }]) {
    const invalid = { ...bounds, ...patch };
    assert.throws(() => ellipse(style, invalid, image), RangeError);
    assert.throws(() => arc(arcStyle, invalid, 0, 90, image), RangeError);
    assert.throws(() => rectangle(style, invalid, image), RangeError);
  }
  assert.deepEqual(image.data, original);
});

test("stroke operations reject nonfinite widths before writing any pixels", () => {
  const bounds = { x0: 0, x1: 2, y0: 0, y1: 2 };
  const points = [
    { x: 0, y: 0 },
    { x: 2, y: 0 },
    { x: 1, y: 2 },
  ];
  const image = background(3, 3);
  const original = image.data.slice();
  const style = { fill: [1, 2, 3, 4], width: Infinity };
  assert.throws(() => line({ ...style, width: NaN }, points, image), RangeError);
  assert.throws(() => arc(style, bounds, 0, 90, image), RangeError);
  assert.throws(() => ellipse(style, bounds, image), RangeError);
  assert.throws(() => polygon({ ...style, width: -Infinity }, points, image), RangeError);
  assert.throws(() => rectangle(style, bounds, image), RangeError);
  assert.deepEqual(image.data, original);
});

test("point, line and polygon reject nonfinite coordinates before writing any pixels", () => {
  const image = background(3, 3);
  const original = image.data.slice();
  const fill = [1, 2, 3, 4];
  const points = (bad) => [{ x: 0, y: 0 }, bad, { x: 1, y: 2 }];
  const finite = { name: "RangeError", message: "Points must be finite" };
  assert.throws(() => point(fill, points({ x: Infinity, y: 1 }), image), finite);
  assert.throws(() => line({ fill }, points({ x: NaN, y: 2 }), image), finite);
  assert.throws(() => line({ fill, width: 3 }, points({ x: 1, y: -Infinity }), image), finite);
  assert.throws(() => polygon({ fill }, points({ x: 1, y: Infinity }), image), finite);
  assert.throws(
    () => polygon({ outline: fill, width: 2 }, points({ x: NaN, y: 1 }), image),
    finite,
  );
  assert.deepEqual(image.data, original);
});

test("arc rejects nonfinite angles before writing any pixels", () => {
  const image = background(3, 3);
  const original = image.data.slice();
  const bounds = { x0: 0, x1: 2, y0: 0, y1: 2 };
  const finite = { name: "RangeError", message: "Angles must be finite" };
  for (const [start, end] of [
    [NaN, 90],
    [0, Infinity],
  ]) {
    assert.throws(() => arc({ fill: [1, 2, 3, 4] }, bounds, start, end, image), finite);
  }
  assert.deepEqual(image.data, original);
});

test("a polygon of one vertex throws RangeError", () => {
  assert.throws(() => polygon({ fill: [1, 2, 3, 4] }, [{ x: 0, y: 0 }], background(3, 3)), {
    name: "RangeError",
    message: "Coordinate list must contain at least 2 coordinates",
  });
});

test("draw exports one function per operation", async () => {
  const draw = await import("@andornaut/art-kit/build/draw");
  assert.deepEqual(Object.keys(draw).sort(), [
    "arc",
    "ellipse",
    "line",
    "point",
    "polygon",
    "rectangle",
  ]);
});
