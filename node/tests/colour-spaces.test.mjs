import assert from "node:assert/strict";
import test from "node:test";

import {
  contrast,
  hex,
  linearToSrgb,
  oklchToSrgb,
  relativeLuminance,
  rgb,
  srgbToLinear,
  srgbToOklab,
  srgbToOklch,
} from "@andornaut/art-kit/build/colour";

const BYTES = Array.from({ length: 256 }, (_, i) => i);

test("reference vectors, byte roundtrips and neutral hue", () => {
  for (const [rgb, expected] of [
    [
      [0, 0, 0],
      [0, 0, 0],
    ],
    [
      [255, 255, 255],
      [1, 0, 0],
    ],
    [
      [255, 0, 0],
      [0.62795536, 0.22486306, 0.1258463],
    ],
  ]) {
    srgbToOklab(rgb).forEach((v, i) => assert.ok(Math.abs(v - expected[i]) < 1e-6));
  }
  for (const rgb of [
    [0, 0, 0],
    [255, 255, 255],
    [255, 0, 0],
    [12, 90, 184],
    [128, 128, 128],
  ]) {
    assert.deepEqual(oklchToSrgb(srgbToOklch(rgb)), rgb);
  }
  assert.deepEqual(srgbToOklch([128, 128, 128]).slice(1), [0, 0]);
});
test("gamut mapping reduces chroma at fixed lightness and hue", () => {
  const [L, C, h] = srgbToOklch(oklchToSrgb([0.6, 0.9, 40]));
  assert.ok(Math.abs(L - 0.6) < 0.003);
  assert.ok(C < 0.9 && C > 0.1);
  assert.ok(Math.abs(h - 40) < 1);
  assert.deepEqual(oklchToSrgb([0.6, 0.9, -320]), oklchToSrgb([0.6, 0.9, 40]));
  assert.deepEqual(oklchToSrgb([-1, 1, 40]), [0, 0, 0]);
  assert.deepEqual(oklchToSrgb([2, 1, 40]), [255, 255, 255]);
  assert.deepEqual(oklchToSrgb([0.6, -1, 40]), oklchToSrgb([0.6, 0, 0]));
});
test("reject nonfinite triples and invalid bytes", () => {
  for (const fn of [srgbToOklab, srgbToOklch, oklchToSrgb]) {
    for (const value of [
      [NaN, 0, 0],
      [0, Infinity, 0],
      [0, 0],
      [true, 0, 0],
    ]) {
      assert.throws(() => fn(value), RangeError);
    }
  }
  for (const value of [
    [-1, 0, 0],
    [256, 0, 0],
    [0.5, 0, 0],
  ]) {
    assert.throws(() => srgbToOklab(value), RangeError);
  }
});

test("hex formats bytes as the lowercase six digits rgb parses", () => {
  const colour = Object.freeze([1, 171, 255]);
  assert.equal(hex(colour), "01abff");
  assert.deepEqual(colour, [1, 171, 255]);
  assert.equal(hex(rgb("01aBff")), "01abff");
  for (const byte of BYTES) {
    assert.deepEqual(rgb(hex([byte, 0, 255 - byte])), [byte, 0, 255 - byte]);
  }
  for (const value of [
    [256, 0, 0],
    [-1, 0, 0],
    [0.5, 0, 0],
    [NaN, 0, 0],
    ["1", 0, 0],
    [0, 0],
    [0, 0, 0, 0],
    Uint8Array.of(1, 2, 3),
    "010203",
  ]) {
    assert.throws(() => hex(value), RangeError);
  }
});

// WCAG 2.0 relative luminance as contrast computed it before the shared transfer functions.
function wcag20Contrast(a, b) {
  const luminance = (colour) => {
    const v = rgb(colour).map((channel) => {
      const value = channel / 255;
      return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
  };
  const la = luminance(a),
    lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

test("byte and unit channels share the 0.04045 transfer, equal to WCAG 2.0 for every byte", () => {
  assert.equal(srgbToLinear({ range: "byte" }, 0), 0);
  assert.equal(srgbToLinear({ range: "byte" }, 255), 1);
  assert.equal(srgbToLinear({ range: "byte" }, 10), 10 / 255 / 12.92);
  assert.equal(srgbToLinear({ range: "byte" }, 11), ((11 / 255 + 0.055) / 1.055) ** 2.4);
  for (const byte of BYTES) {
    const linear = srgbToLinear({ range: "byte" }, byte);
    assert.equal(srgbToLinear({ range: "unit" }, byte / 255), linear);
    const value = byte / 255;
    assert.equal(value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4, linear);
  }
  const levels = ["00", "0a", "0b", "33", "80", "c4", "ff"];
  const colours = levels.flatMap((r) => levels.flatMap((g) => levels.map((b) => r + g + b)));
  for (const a of colours) {
    for (const b of ["000000", "0a0b0a", "777777", "ffffff"]) {
      assert.equal(contrast(a, b), wcag20Contrast(a, b), `${a} ${b}`);
    }
  }
  assert.equal(contrast("000000", "ffffff"), 21);
});

test("linear channels encode back to sRGB with explicit gamut and rounding", () => {
  for (const rounding of ["half-even", "half-up"]) {
    for (const byte of BYTES) {
      const linear = srgbToLinear({ range: "byte" }, byte);
      assert.equal(linearToSrgb({ gamut: "reject", range: "byte", rounding }, linear), byte);
    }
  }
  for (const value of [0, 0.002, 0.5, 1]) {
    const encoded = linearToSrgb({ gamut: "reject", range: "unit" }, value);
    assert.ok(Math.abs(srgbToLinear({ range: "unit" }, encoded) - value) < 1e-12);
  }
  // Encoded levels of exactly 0.5 and 2.5 on the linear branch. No fuzzy tie tolerance.
  for (const [linear, even, up] of [
    [0.00015176349177441873, 0, 1],
    [0.0007588174588720937, 2, 3],
  ]) {
    assert.equal(
      linearToSrgb({ gamut: "clip", range: "byte", rounding: "half-even" }, linear),
      even,
    );
    assert.equal(linearToSrgb({ gamut: "clip", range: "byte", rounding: "half-up" }, linear), up);
  }
  // Unit output is the unrounded transfer: linear 1 encodes to 1.055 - 0.055.
  for (const [linear, byte, unit] of [
    [-0.5, 0, 0],
    [1.5, 255, 1.055 - 0.055],
  ]) {
    assert.equal(linearToSrgb({ gamut: "clip", range: "byte", rounding: "half-up" }, linear), byte);
    assert.equal(linearToSrgb({ gamut: "clip", range: "unit" }, linear), unit);
    assert.throws(() => linearToSrgb({ gamut: "reject", range: "unit" }, linear), RangeError);
  }
  for (const call of [
    () => linearToSrgb({ gamut: "clip", range: "unit" }, NaN),
    () => linearToSrgb({ gamut: "clip", range: "unit" }, Infinity),
    () => linearToSrgb({ gamut: "clip", range: "unit", rounding: "half-up" }, 0.5),
    () => linearToSrgb({ gamut: "clip", range: "byte" }, 0.5),
    () => linearToSrgb({ gamut: "wrap", range: "unit" }, 0.5),
    () => linearToSrgb({ gamut: "clip", range: "float" }, 0.5),
    () => srgbToLinear({ range: "byte" }, 256),
    () => srgbToLinear({ range: "byte" }, 1.5),
    () => srgbToLinear({ range: "byte" }, -1),
    () => srgbToLinear({ range: "unit" }, 1.01),
    () => srgbToLinear({ range: "unit" }, NaN),
    () => srgbToLinear({ range: "unit" }, "0.5"),
    () => srgbToLinear({ range: "float" }, 0.5),
  ]) {
    assert.throws(call, RangeError);
  }
});

test("relative luminance weights linear channels in byte or unit range", () => {
  assert.equal(relativeLuminance({ range: "byte" }, [0, 0, 0]), 0);
  assert.equal(relativeLuminance({ range: "byte" }, [255, 255, 255]), 1);
  assert.equal(relativeLuminance({ range: "unit" }, [1, 0, 0]), 0.2126);
  const colour = Object.freeze([12, 90, 184]);
  const [r, g, b] = colour.map((c) => srgbToLinear({ range: "byte" }, c));
  assert.equal(relativeLuminance({ range: "byte" }, colour), 0.2126 * r + 0.7152 * g + 0.0722 * b);
  assert.equal(
    relativeLuminance(
      { range: "unit" },
      colour.map((c) => c / 255),
    ),
    relativeLuminance({ range: "byte" }, colour),
  );
  for (const [range, value] of [
    ["byte", [256, 0, 0]],
    ["byte", [0.5, 0, 0]],
    ["unit", [1.5, 0, 0]],
    ["unit", [0, 0]],
    ["unit", "000"],
    ["float", [0, 0, 0]],
  ]) {
    assert.throws(() => relativeLuminance({ range }, value), RangeError);
  }
});
