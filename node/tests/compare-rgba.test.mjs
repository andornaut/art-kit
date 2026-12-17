import assert from "node:assert/strict";
import test from "node:test";

import { compareRgba } from "@andornaut/art-kit/build/compareRgba";

const image = (pixels, width = pixels.length / 4, height = 1) => ({
  width,
  height,
  data: Uint8Array.from(pixels),
});

test("RGBA comparison includes hidden RGB and alpha in byte equality without mutating inputs", () => {
  const expected = image([10, 20, 30, 0, 255, 0, 0, 255]);
  const actual = image([20, 40, 60, 0, 255, 0, 0, 170]);
  const original = [expected.data.slice(), actual.data.slice()];
  assert.deepEqual(compareRgba(expected, actual), {
    kind: "compared",
    width: 2,
    height: 1,
    raw: { equal: false },
  });
  assert.equal(compareRgba(expected, expected).raw.equal, true);
  assert.equal(compareRgba(image([10, 20, 30, 0]), image([20, 20, 30, 0])).raw.equal, false);
  assert.equal(compareRgba(image([10, 20, 30, 0]), image([10, 20, 30, 1])).raw.equal, false);
  assert.deepEqual([expected.data, actual.data], original);
});

test("RGBA comparison dimension mismatch contains no pixel metrics, even with equal storage lengths", () => {
  assert.deepEqual(
    compareRgba(image(new Array(8).fill(0), 2, 1), image(new Array(8).fill(0), 1, 2)),
    {
      kind: "dimension-mismatch",
      expected: { width: 2, height: 1 },
      actual: { width: 1, height: 2 },
    },
  );
});

test("RGBA comparison validates both image buffers before reporting", () => {
  const valid = image([1, 2, 3, 255]);
  for (const invalid of [
    undefined,
    {},
    { ...valid, width: 0 },
    { ...valid, height: 1.5 },
    { ...valid, width: Number.MAX_SAFE_INTEGER, height: 2 },
    { ...valid, data: new Uint8Array(3) },
    { ...valid, data: [1, 2, 3, 255] },
  ]) {
    assert.throws(() => compareRgba(invalid, valid), {
      message: /^Expected image must /,
      name: "RangeError",
    });
    assert.throws(() => compareRgba(valid, invalid), {
      message: /^Actual image must /,
      name: "RangeError",
    });
  }
  const mismatch = image(new Array(8).fill(0), 2, 1);
  assert.throws(() => compareRgba(mismatch, { ...valid, data: new Uint8Array(3) }), RangeError);
});
