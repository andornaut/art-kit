// The PNG encoders must write exactly the bytes pngjs 7.0.0 PNG.sync.write writes, which this
// suite calls as the oracle.
import assert from "node:assert/strict";
import test from "node:test";

import { encodeRgbaPng, encodeRgbPng } from "@andornaut/art-kit/build/png";
import { PNG } from "pngjs";

const ENCODERS = [
  { name: "RGBA", encode: encodeRgbaPng, pngjsOptions: { colorType: 6 } },
  { name: "RGB", encode: encodeRgbPng, pngjsOptions: { colorType: 2, inputHasAlpha: true } },
];

function pngjsBytes(pngjsOptions, options, { data, height, width }) {
  const png = new PNG({ height, width });
  png.data = Buffer.from(data);
  return PNG.sync.write(png, { ...pngjsOptions, ...options });
}

// Bytes or the thrown error's name and message, so failures compare like results.
function outcome(encode) {
  try {
    return Buffer.from(encode()).toString("hex");
  } catch (error) {
    return `${error.name}: ${error.message}`;
  }
}

function assertMatchesPngjs(options, image, label) {
  for (const { encode, name, pngjsOptions } of ENCODERS) {
    const source =
      name === "RGB"
        ? { ...image, data: image.data.map((value, i) => (i % 4 === 3 ? 255 : value)) }
        : image;
    assert.equal(
      outcome(() => encode(options, source)),
      outcome(() => pngjsBytes(pngjsOptions, options, source)),
      `${name} ${label} ${JSON.stringify(options)}`,
    );
  }
}

let seed = 1;
const random = () => ((seed = (seed * 1103515245 + 12345) >>> 0) >>> 16) & 255;
const CONTENT = {
  random: () => random(),
  flat: (x, y, channel) => [77, 120, 3, 255][channel],
  gradient: (x, y, channel) => (x * 3 + y * 5 + channel * 40) & 255,
  sparse: (x, y, channel) => (random() < 24 ? random() : (x >> 3) * 16 + channel),
};

function image(content, width, height) {
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      for (let channel = 0; channel < 4; channel++) {
        data[(y * width + x) * 4 + channel] = CONTENT[content](x, y, channel);
      }
    }
  }
  return { data, height, width };
}

function assertCasesMatchPngjs(cases) {
  for (const [content, width, height, settings] of cases) {
    const pixels = image(content, width, height);
    for (const [deflateLevel, deflateStrategy, filterType] of settings) {
      assertMatchesPngjs(
        { deflateLevel, deflateStrategy, filterType },
        pixels,
        `${content} ${width}x${height}`,
      );
    }
  }
}

test("small images match pngjs across filter algorithms, compression settings and shape edges", () => {
  // The multirow gradient exercises left, above and upper-left neighbours for every filter.
  // The other shapes isolate missing neighbours and the adaptive filter uses varied contents.
  assertCasesMatchPngjs([
    ["flat", 0, 0, [[9, 3, -1]]],
    ["flat", 0, 3, [[9, 3, -1]]],
    ["flat", 3, 0, [[9, 3, -1]]],
    ["random", 1, 1, [[9, 3, -1]]],
    ["gradient", 1, 17, [[9, 3, 4]]],
    ["random", 17, 1, [[9, 3, 3]]],
    [
      "gradient",
      7,
      5,
      [
        [9, 3, -1],
        [9, 3, 0],
        [9, 3, 1],
        [9, 3, 2],
        [9, 3, 3],
        [9, 3, 4],
      ],
    ],
    [
      "flat",
      7,
      5,
      [
        [9, 3, -1],
        [1, 0, -1],
      ],
    ],
    [
      "random",
      7,
      5,
      [
        [9, 3, -1],
        [6, 2, -1],
      ],
    ],
    [
      "sparse",
      7,
      5,
      [
        [9, 3, -1],
        [-1, 0, -1],
        [9, 1, -1],
        [6, 4, -1],
      ],
    ],
  ]);
});

// Span both zlib's input batches and output chunks, including a row wider than one RGBA
// batch, a narrow image with many rows, and stored deflate's one-shot fallback.
test("multi-batch images match pngjs", () => {
  assertCasesMatchPngjs([
    [
      "sparse",
      300,
      200,
      [
        [0, 0, 0],
        [6, 0, -1],
        [9, 1, 4],
      ],
    ],
    [
      "random",
      257,
      63,
      [
        [6, 0, 0],
        [9, 2, -1],
      ],
    ],
    [
      "gradient",
      16400,
      2,
      [
        [6, 0, 4],
        [4, 4, -1],
      ],
    ],
    [
      "sparse",
      5,
      20000,
      [
        [1, 0, -1],
        [9, 3, 0],
      ],
    ],
  ]);
});

test("options and images pngjs treats specially match pngjs, including its errors", () => {
  const pixels = image("random", 9, 4);
  const valid = { deflateLevel: 9, deflateStrategy: 0, filterType: -1 };
  for (const [options, source] of [
    [{ deflateLevel: 9, deflateStrategy: 0 }, pixels],
    [{ deflateLevel: undefined, deflateStrategy: null, filterType: 2 }, pixels],
    [{ deflateLevel: 9, deflateStrategy: 0, filterType: 7 }, pixels],
    [{ deflateLevel: 9, deflateStrategy: 0, filterType: undefined }, pixels],
    [{ ...valid, bitDepth: 16 }, pixels],
    [{ ...valid, colorType: 0 }, pixels],
    [{ ...valid, deflateLevel: 12 }, pixels],
    [{ ...valid, deflateStrategy: 9 }, pixels],
    [valid, { ...pixels, data: pixels.data.subarray(0, 100) }],
    [valid, { ...pixels, height: 2 }],
    [valid, { ...pixels, width: 8.5 }],
  ]) {
    assertMatchesPngjs(options, source, `${source.width}x${source.height}/${source.data.length}`);
  }
});
