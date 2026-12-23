import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

import * as raster from "@andornaut/art-kit/build/raster";
import { blankImage, blitExtruded, opaqueRect } from "@andornaut/art-kit/build/rgbaImage";

const fixtures = process.env.ART_KIT_TEST_FIXTURES;
assert.ok(fixtures, "Required fixture directory");
// Frozen Pillow 13.0.0 references; see fixtures/README.md.
const reference = JSON.parse(readFileSync(join(fixtures, "raster", "pillow.json"), "utf8"));

function decode({ data, height, width }) {
  return { data: new Uint8Array(Buffer.from(data, "base64")), height, width };
}
const inputs = () =>
  Object.fromEntries(
    Object.entries(reference.inputs).map(([name, image]) => [name, decode(image)]),
  );
const point = ([x, y]) => ({ x, y });
const rect = ([x, y, width, height]) => ({ height, width, x, y });
const resolveRgb = (name) => reference.palette[name];

function apply(c, all) {
  const target = all[c.target];
  switch (c.op) {
    case "fill":
      raster.fill({ rect: rect(c.rect), ...(c.mask && { mask: all[c.mask] }) }, c.rgba, target);
      return target;
    case "paste":
      raster.paste(
        {
          at: point(c.at),
          ...(c.mask && { mask: c.mask }),
          ...(c.keepAlpha && { keepAlpha: true }),
        },
        all[c.source],
        target,
      );
      return target;
    case "composite":
      raster.composite(point(c.at), all[c.source], target);
      return target;
    case "crop":
      return raster.crop(rect(c.rect), all[c.source]);
    case "resizeNearest":
      return raster.resizeNearest(c.size[0], c.size[1], all[c.source]);
    case "rotateNearest":
      return raster.rotateNearest(c.angle, all[c.source]);
    case "opaque":
      return raster.opaque(all[c.source]);
    case "grayscale":
      return raster.grayscale(all[c.source]);
    case "channel":
      return raster.channel(c.index, all[c.source]);
    case "copy":
      return { ...all[c.source], data: all[c.source].data.slice() };
    case "composeContactSheet":
      return raster.composeContactSheet(
        { resolveRgb, background: c.background, cellSize: c.cellSize, scale: c.scale, gap: c.gap },
        c.sprites,
        c.grounds,
      );
    default:
      throw new Error(`Unknown fixture operation ${c.op}`);
  }
}

test("raster output is byte-equal to Pillow 13.0.0 references, including partial alpha", () => {
  assert.equal(reference.pillow, "13.0.0");
  const ops = new Set(reference.cases.map(({ op }) => op));
  for (const op of ["fill", "paste", "composite", "composeContactSheet", "rotateNearest"]) {
    assert.ok(ops.has(op), op);
  }
  reference.cases.forEach((c, i) => {
    const all = inputs();
    const before = all.a.data.slice();
    const actual = apply(c, all);
    const expected = decode(c.expected);
    assert.equal(actual.width, expected.width, `case ${i} ${c.op} width`);
    assert.equal(actual.height, expected.height, `case ${i} ${c.op} height`);
    assert.deepEqual(Buffer.from(actual.data), Buffer.from(expected.data), `case ${i} ${c.op}`);
    if (c.target !== "a") {
      assert.deepEqual(all.a.data, before, `case ${i} ${c.op} leaves its source unchanged`);
    }
  });
});

const at = { x: 0, y: 0 };
for (const [name, draw] of [
  ["paste", (source, target) => raster.paste({ at }, source, target)],
  [
    "paste keeping alpha",
    (source, target) => raster.paste({ at, keepAlpha: true }, source, target),
  ],
  ["masked paste", (source, target) => raster.paste({ at, mask: "alpha" }, source, target)],
  [
    "masked paste keeping alpha",
    (source, target) => raster.paste({ at, keepAlpha: true, mask: "alpha" }, source, target),
  ],
  ["composite", (source, target) => raster.composite(at, source, target)],
]) {
  test(`${name} reads original source pixels from overlapping byte views`, () => {
    const pixels = [10, 20, 30, 128, 40, 50, 60, 200, 70, 80, 90, 64, 100, 110, 120, 255, 140];
    for (const backing of [Uint8Array.from(pixels), Buffer.from(pixels)]) {
      const source = { data: backing.subarray(0, 16), height: 2, width: 2 };
      const target = { data: backing.subarray(1), height: 2, width: 2 };
      const expected = { ...target, data: new Uint8Array(target.data) };
      draw({ ...source, data: new Uint8Array(source.data) }, expected);
      draw(source, target);
      assert.deepEqual([...backing], [pixels[0], ...expected.data], backing.constructor.name);
    }
  });
}

test("nearest resize matches Pillow 13.0.0 sample indices for non-integer ratios", () => {
  // Pillow 13.0.0 resize(NEAREST) of an image whose pixels hold their own index.
  const cases = [
    [
      [3, 2],
      [7, 5],
      [0, 0, 1, 1, 1, 2, 2],
      [0, 0, 1, 1, 1],
    ],
    [
      [5, 4],
      [3, 3],
      [0, 2, 4],
      [0, 2, 3],
    ],
    [
      [7, 3],
      [4, 5],
      [0, 2, 4, 6],
      [0, 0, 1, 2, 2],
    ],
    [
      [4, 4],
      [6, 2],
      [0, 1, 1, 2, 2, 3],
      [1, 3],
    ],
    [
      [3, 3],
      [8, 8],
      [0, 0, 0, 1, 1, 2, 2, 2],
      [0, 0, 0, 1, 1, 2, 2, 2],
    ],
    [
      [6, 5],
      [4, 2],
      [0, 2, 3, 5],
      [1, 3],
    ],
  ];
  for (const [[iw, ih], [ow, oh], xs, ys] of cases) {
    const source = raster.filledImage([0, 0, 0, 255], iw, ih);
    for (let y = 0; y < ih; y++) {
      for (let x = 0; x < iw; x++) {
        source.data.set([x, y], (y * iw + x) * 4);
      }
    }
    const out = raster.resizeNearest(ow, oh, source);
    assert.deepEqual(
      [...Array(ow).keys()].map((x) => out.data[x * 4]),
      xs,
    );
    assert.deepEqual(
      [...Array(oh).keys()].map((y) => out.data[y * ow * 4 + 1]),
      ys,
    );
  }
});

test("frameToRgba resolves palette names, hex colours and callbacks", () => {
  const frame = [
    ["a", null, "102030"],
    [null, "toString", "a"],
  ];
  const palette = { a: "ff8000", toString: "0000ff" };
  const image = raster.frameToRgba(palette, frame);
  assert.deepEqual(
    [...image.data],
    [255, 128, 0, 255, 0, 0, 0, 0, 16, 32, 48, 255, 0, 0, 0, 0, 0, 0, 255, 255, 255, 128, 0, 255],
  );
  assert.deepEqual([...image.data.subarray(4, 8)], [0, 0, 0, 0]);
  const resolved = raster.frameToRgba({ resolveRgb: () => [1, 2, 3] }, frame);
  assert.deepEqual([...resolved.data.subarray(0, 4)], [1, 2, 3, 255]);
  assert.throws(() => raster.frameToRgba(palette, [["a"], []]), RangeError);
});

test("rgbaToFrame reads a rect as hex cells, the inverse of frameToRgba", () => {
  const frame = [
    ["ff8000", null, "102030"],
    [null, "0000ff", "ff8000"],
  ];
  const image = raster.frameToRgba({}, frame);
  image.data.set([9, 9, 9, 0], 4);
  const before = image.data.slice();
  assert.deepEqual(raster.rgbaToFrame({}, image), frame);
  assert.deepEqual(raster.rgbaToFrame({ rect: { x: 1, y: 1, width: 2, height: 1 } }, image), [
    ["0000ff", "ff8000"],
  ]);
  assert.deepEqual(raster.rgbaToFrame({}, raster.frameToRgba({}, [["FFaa00"]])), [["ffaa00"]]);
  assert.deepEqual(image.data, before);
  image.data[11] = 128;
  assert.throws(() => raster.rgbaToFrame({}, image), {
    name: "RangeError",
    message: "Pixel 2,0 alpha must be 0 or 255",
  });
  const clear = raster.filledImage([0, 0, 0, 0], 2, 2);
  for (const rect of [
    { x: 1, y: 0, width: 2, height: 1 },
    { x: -1, y: 0, width: 1, height: 1 },
    { x: 0, y: 0, width: 0, height: 1 },
    { x: 0.5, y: 0, width: 1, height: 1 },
  ]) {
    assert.throws(() => raster.rgbaToFrame({ rect }, clear), RangeError);
  }
  assert.throws(() => raster.rgbaToFrame({}, raster.filledImage([0, 0, 0, 0], 0, 0)), RangeError);
});

test("flippedImage mirrors RGBA exactly and planeToRgba expands a grey plane", () => {
  const source = { width: 3, height: 2, data: Uint8Array.from({ length: 24 }, (_, i) => i) };
  const before = source.data.slice();
  const flipped = raster.flippedImage(source);
  assert.deepEqual(
    [...flipped.data],
    [8, 9, 10, 11, 4, 5, 6, 7, 0, 1, 2, 3, 20, 21, 22, 23, 16, 17, 18, 19, 12, 13, 14, 15],
  );
  assert.deepEqual(source.data, before);
  assert.deepEqual(raster.flippedImage(flipped), source);
  const empty = raster.filledImage([0, 0, 0, 0], 0, 2);
  assert.deepEqual(raster.flippedImage(empty), empty);
  const plane = { width: 3, height: 1, data: Uint8Array.of(0, 128, 255) };
  assert.deepEqual(raster.planeToRgba(plane), {
    data: Uint8Array.of(0, 0, 0, 255, 128, 128, 128, 255, 255, 255, 255, 255),
    height: 1,
    width: 3,
  });
  const grey = raster.planeToRgba(raster.grayscale(source));
  assert.deepEqual(raster.channel(0, grey), raster.grayscale(source));
  assert.deepEqual(raster.channel(3, grey).data, new Uint8Array(6).fill(255));
  assert.throws(
    () => raster.planeToRgba({ width: 2, height: 1, data: new Uint8Array(3) }),
    RangeError,
  );
  assert.throws(
    () => raster.flippedImage({ width: 2, height: 1, data: new Uint8Array(4) }),
    RangeError,
  );
});

// sha256 of each sheet's RGBA from the Skia frames.renderContactSheet of v0.16.0; see fixtures/README.md.
const SKIA_CONTACT_SHEETS = {
  "1,0": "8x14 4e6f06fa21e31073c9a6fc5f290dd61a56c2124d51c48fe50940c539a6d8aadf",
  "2,1": "20x36 cfcb7ee831814a39ccaf920750030ed1d6c156a66685e9a069eebc6a8c470393",
  "3,4": "48x90 610d46d1fb6bbd2a07f98806219b40df7db9c5d046abb9a52a467e0898fb8fc0",
};

test("largest-frame contact sheets equal the frozen Skia contact sheets", () => {
  const palette = {
    r: [200, 30, 40],
    g: [20, 180, 60],
    b: [30, 40, 220],
    s: [90, 80, 70],
    t: [250, 240, 200],
  };
  const sprites = [
    [
      "mixed",
      [
        [
          "idle",
          [
            [
              ["r", null, "g"],
              [null, "b", null],
            ],
            [
              ["g", "g"],
              ["r", null],
              [null, "b"],
              ["b", "b"],
            ],
          ],
          1,
        ],
      ],
    ],
    ["tall", [["only", [[["g"], [null], ["r"]], [["b", "r", "g", "b"]]], 1]]],
  ];
  const resolve = (name) => palette[name];
  for (const [scale, gap] of [
    [1, 0],
    [2, 1],
    [3, 4],
  ]) {
    const options = { resolveRgb: resolve, background: [1, 2, 3], scale, gap };
    const sheet = raster.composeContactSheet({ ...options, cellSize: "largest-frame" }, sprites, [
      "s",
      "t",
    ]);
    const digest = createHash("sha256").update(sheet.data).digest("hex");
    assert.equal(
      `${sheet.width}x${sheet.height} ${digest}`,
      SKIA_CONTACT_SHEETS[`${scale},${gap}`],
    );
  }
  assert.throws(
    () =>
      raster.composeContactSheet({ resolveRgb: resolve, background: [0, 0, 0] }, sprites, ["s"]),
    RangeError,
  );
});

test("integer-factor nearest resize replicates every pixel, including RGB under clear alpha", () => {
  const all = inputs();
  for (const [source, factor] of [
    [all.a, 1],
    [all.a, 2],
    [all.rotateWide, 3],
  ]) {
    const expected = new Uint8Array(source.width * factor * source.height * factor * 4);
    for (let y = 0; y < source.height * factor; y++) {
      for (let x = 0; x < source.width * factor; x++) {
        const read = (Math.floor(y / factor) * source.width + Math.floor(x / factor)) * 4;
        expected.set(source.data.subarray(read, read + 4), (y * source.width * factor + x) * 4);
      }
    }
    const out = raster.resizeNearest(source.width * factor, source.height * factor, source);
    assert.deepEqual(Buffer.from(out.data), Buffer.from(expected));
  }
});

test("fill, paste and composite mutate in place; other operations return new images", () => {
  const image = raster.filledImage([1, 2, 3, 0], 2, 2);
  raster.fill({ rect: { x: 1, y: 1, width: 5, height: 5 } }, [9, 9, 9, 255], image);
  assert.deepEqual([...image.data], [1, 2, 3, 0, 1, 2, 3, 0, 1, 2, 3, 0, 9, 9, 9, 255]);
  assert.deepEqual([...raster.opaque(image).data.subarray(0, 4)], [1, 2, 3, 255]);
  assert.deepEqual([...image.data.subarray(0, 4)], [1, 2, 3, 0]);
  raster.paste({ at: { x: -1, y: 0 } }, image, image);
  assert.deepEqual([...image.data], [1, 2, 3, 0, 1, 2, 3, 0, 9, 9, 9, 255, 9, 9, 9, 255]);
  const target = raster.filledImage([5, 5, 5, 200], 1, 1);
  raster.paste(
    { at: { x: 0, y: 0 }, keepAlpha: true },
    raster.filledImage([7, 8, 9, 10], 1, 1),
    target,
  );
  assert.deepEqual([...target.data], [7, 8, 9, 200]);
  raster.composite({ x: 0, y: 0 }, raster.filledImage([0, 0, 0, 0], 1, 1), target);
  assert.deepEqual([...target.data], [7, 8, 9, 200]);
  assert.deepEqual(Object.keys(raster).sort(), [
    "channel",
    "clone",
    "composeContactSheet",
    "composeSheet",
    "composite",
    "crop",
    "fill",
    "filledImage",
    "flippedImage",
    "frameToRgba",
    "gaussianBlur",
    "grayscale",
    "opaque",
    "paste",
    "planeToRgba",
    "resizeLanczos3",
    "resizeNearest",
    "rgbaToFrame",
    "rotateNearest",
  ]);
});

test("invalid geometry and plane sizes throw RangeError", () => {
  const image = raster.filledImage([0, 0, 0, 0], 2, 2);
  const plane = { width: 2, height: 2, data: new Uint8Array(4) };
  for (const call of [
    () => raster.filledImage([0, 0, 0, 0], 1.5, 2),
    () => raster.filledImage([0, 0, 0, 0], -1, 2),
    () => raster.filledImage([0, 0, 0, 256], 1, 1),
    () => raster.fill({ rect: { x: 0.5, y: 0, width: 1, height: 1 } }, [0, 0, 0, 0], image),
    () =>
      raster.fill({ rect: { x: 0, y: 0, width: 1, height: 2 }, mask: plane }, [0, 0, 0, 0], image),
    () =>
      raster.paste({ at: { x: 0, y: 0 } }, { width: 2, height: 2, data: new Uint8Array(3) }, image),
    () => raster.paste({ at: { x: 0, y: 0 }, mask: plane }, image, image),
    () =>
      raster.fill(
        {
          rect: { x: 0, y: 0, width: 2, height: 2 },
          mask: { width: 2, height: 2, data: new Uint8Array(3) },
        },
        [0, 0, 0, 0],
        image,
      ),
    () => raster.crop({ x: 0, y: 0, width: -1, height: 1 }, image),
    () => raster.resizeNearest(2.5, 1, image),
    () => raster.channel(4, image),
  ]) {
    assert.throws(call, RangeError);
  }
  raster.fill({ rect: { x: 0, y: 0, width: 2, height: 2 }, mask: plane }, [0, 0, 0, 0], image);
});

test("blankImage, opaqueRect and blitExtruded reject malformed geometry", () => {
  const error = (message) => ({ name: "RangeError", message });
  const size = (name) => error(`${name} must be a nonnegative safe integer`);
  assert.throws(() => blankImage(2.5, 2), size("Width"));
  assert.throws(() => blankImage(-1, 2), size("Width"));
  assert.throws(() => blankImage(2, NaN), size("Height"));
  assert.deepEqual(blankImage(0, 3), { data: new Uint8Array(0), height: 3, width: 0 });

  const image = blankImage(4, 4);
  image.data[(1 * 4 + 0) * 4 + 3] = 255;
  const within = { height: 1, width: 4, x: 0, y: 0 };
  const outside = error("Rect must lie inside the image");
  assert.throws(() => opaqueRect({ ...within, x: 2 }, image), outside);
  assert.throws(() => opaqueRect({ ...within, height: 5 }, image), outside);
  assert.throws(() => opaqueRect({ ...within, x: -1 }, image), outside);
  assert.throws(() => opaqueRect({ ...within, x: 0.5 }, image), error("x must be a safe integer"));
  assert.throws(
    () => opaqueRect(within, { ...image, width: 5 }),
    error("Image data must hold width * height * 4 bytes"),
  );
  assert.equal(opaqueRect(within, image), undefined);
  assert.deepEqual(opaqueRect({ ...within, height: 4 }, image), {
    height: 1,
    width: 1,
    x: 0,
    y: 1,
  });

  const from = { height: 2, width: 2, x: 0, y: 0 };
  const at = { x: 1, y: 1 };
  const source = raster.filledImage([7, 7, 7, 7], 4, 4);
  for (const [options, message] of [
    [{ at: { x: 0.5, y: 1 }, extrude: 0, from }, "x must be a safe integer"],
    [{ at, extrude: 0.5, from }, "Extrude must be a nonnegative safe integer"],
    [{ at, extrude: -1, from }, "Extrude must be a nonnegative safe integer"],
    [
      { at, bounds: from, extrude: 0, from: { ...from, width: 1.5 } },
      "Width must be a nonnegative safe integer",
    ],
    [{ at, bounds: { ...from, y: 0.5 }, extrude: 0, from }, "y must be a safe integer"],
  ]) {
    const target = blankImage(4, 4);
    assert.throws(() => blitExtruded(options, source, target), error(message));
    assert.deepEqual(target, blankImage(4, 4));
  }
  assert.throws(
    () => blitExtruded({ at, extrude: 0, from }, source, { ...blankImage(4, 4), height: 5 }),
    error("Image data must hold width * height * 4 bytes"),
  );
  assert.throws(
    () => blitExtruded({ at, extrude: 0, from }, { ...source, width: 5 }, blankImage(4, 4)),
    error("Image data must hold width * height * 4 bytes"),
  );
});

test("clone copies dimensions and bytes into a new buffer", () => {
  const source = { data: new Uint8Array([1, 2, 3, 4, 5, 6, 7, 0]), height: 1, width: 2 };
  const copy = raster.clone(source);
  assert.deepEqual(copy, source);
  assert.notEqual(copy.data, source.data);
  copy.data[0] = 9;
  assert.equal(source.data[0], 1);
});

test("clone, opaque and a whole-turn rotation copy a Buffer into a plain Uint8Array", () => {
  const source = { data: Buffer.from([1, 2, 3, 0, 5, 6, 7, 8]), height: 1, width: 2 };
  for (const copy of [
    raster.clone(source),
    raster.opaque(source),
    raster.rotateNearest(360, source),
  ]) {
    assert.equal(Object.getPrototypeOf(copy.data), Uint8Array.prototype);
    copy.data[0] = 9;
  }
  assert.deepEqual([...source.data], [1, 2, 3, 0, 5, 6, 7, 8]);
});
