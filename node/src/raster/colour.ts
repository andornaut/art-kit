// Hexadecimal RGB, the sRGB transfer functions, relative luminance and WCAG 2.0 contrast. WCAG
// 2.0's 0.03928 transfer threshold selects the same branch as 0.04045 for every byte.
// sRGB transfer: https://www.w3.org/TR/css-color-4/#color-conversion-code
type Triple = readonly [number, number, number];
/** The bytes of a six-digit hexadecimal colour without "#"; any other string throws RangeError. */
export function rgb(colour: string): [number, number, number] {
  if (!/^[0-9a-f]{6}$/i.test(colour)) {
    throw new RangeError(`Colour ${JSON.stringify(colour)} must be six hexadecimal digits`);
  }
  return [0, 2, 4].map((i) => Number.parseInt(colour.slice(i, i + 2), 16)) as [
    number,
    number,
    number,
  ];
}
/** Six lowercase hexadecimal digits without "#" for three bytes, the inverse of rgb. */
export function hex(colour: Triple): string {
  if (
    !Array.isArray(colour) ||
    colour.length !== 3 ||
    !colour.every((v) => Number.isInteger(v) && v >= 0 && v <= 255)
  ) {
    throw new RangeError("Colour must be three integers in 0..255");
  }
  return colour.map((v: number) => v.toString(16).padStart(2, "0")).join("");
}
/** The scale of an sRGB channel: a byte (an integer in 0..255) or a unit value (a number in 0..1). */
export type SrgbRange = "byte" | "unit";
/** Byte output rounds half up; unit output is unrounded. */
export type LinearToSrgbOptions =
  | { gamut: "clip" | "reject"; range: "byte"; rounding: "half-up" }
  | { gamut: "clip" | "reject"; range: "unit" };
function checkRange(range: SrgbRange): void {
  if (range !== "byte" && range !== "unit") {
    throw new RangeError('Range must be "byte" or "unit"');
  }
}
// The encoded channel in 0..1 of a byte or unit channel.
function unit(range: SrgbRange, channel: number): number {
  if (range === "byte") {
    if (!Number.isInteger(channel) || channel < 0 || channel > 255) {
      throw new RangeError("Channel must be an integer in 0..255");
    }
    return channel / 255;
  }
  if (typeof channel !== "number" || !(channel >= 0 && channel <= 1)) {
    throw new RangeError("Channel must be a number in 0..1");
  }
  return channel;
}
// Linear light of an encoded channel in 0..1.
function decoded(value: number): number {
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}
// The encoded channel in 0..1 of a linear channel in 0..1.
function encodedUnit(value: number): number {
  return value <= 0.0031308 ? 12.92 * value : 1.055 * value ** (1 / 2.4) - 0.055;
}
// The sRGB-encoded byte level, unrounded, of a linear channel clamped to 0..1.
function encoded(linear: number): number {
  return 255 * encodedUnit(Math.max(0, Math.min(1, linear)));
}
function checkRounding(rounding: string): void {
  if (rounding !== "half-even" && rounding !== "half-up") {
    throw new RangeError('Rounding must be "half-even" or "half-up"');
  }
}
// The byte of an unrounded level in 0..255: exact half-ties to even, or floor(level + 0.5).
function roundLevel(rounding: "half-even" | "half-up", level: number): number {
  if (rounding === "half-up") {
    return Math.floor(level + 0.5);
  }
  const floor = Math.floor(level);
  return level - floor === 0.5 ? floor + (floor % 2) : Math.round(level);
}
/** Linear light in 0..1 of an sRGB byte or unit channel, with the CSS Color 4 0.04045 threshold. */
export function srgbToLinear({ range }: { range: SrgbRange }, channel: number): number {
  checkRange(range);
  return decoded(unit(range, channel));
}
/**
 * The sRGB channel of a finite linear channel. gamut "clip" clamps it to 0..1 and "reject" throws
 * outside 0..1. range "byte" rounds the encoded level by rounding; "unit" returns it unrounded.
 */
export function linearToSrgb(options: LinearToSrgbOptions, channel: number): number {
  checkRange(options?.range);
  if (options.gamut !== "clip" && options.gamut !== "reject") {
    throw new RangeError('Gamut must be "clip" or "reject"');
  }
  if (options.range === "byte") {
    if (options.rounding !== "half-up") {
      throw new RangeError('Rounding must be "half-up"');
    }
  } else if ("rounding" in options) {
    throw new RangeError('Rounding applies only to range "byte"');
  }
  if (typeof channel !== "number" || !Number.isFinite(channel)) {
    throw new RangeError("Linear channel must be finite");
  }
  if (options.gamut === "reject" && (channel < 0 || channel > 1)) {
    throw new RangeError("Linear channel must be inside the sRGB gamut");
  }
  return options.range === "byte"
    ? roundLevel("half-up", encoded(channel))
    : encodedUnit(Math.max(0, Math.min(1, channel)));
}
/** Relative luminance 0.2126 R + 0.7152 G + 0.0722 B of the srgbToLinear channels. */
export function relativeLuminance({ range }: { range: SrgbRange }, colour: Triple): number {
  checkRange(range);
  if (!Array.isArray(colour) || colour.length !== 3) {
    throw new RangeError("Colour must have three channels");
  }
  const [r, g, b] = colour.map((channel: number) => decoded(unit(range, channel)));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function contrast(a: string, b: string): number {
  const la = relativeLuminance({ range: "byte" }, rgb(a)),
    lb = relativeLuminance({ range: "byte" }, rgb(b));
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}
// Public-domain matrices: https://bottosson.github.io/posts/oklab/
function triple(values: Triple): Triple {
  if (values.length !== 3 || !values.every((v) => typeof v === "number" && Number.isFinite(v))) {
    throw new RangeError("Colour must be three finite numbers");
  }
  return values;
}
function linearLab([L, a, b]: Triple): [number, number, number] {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}
/** Convert D65 Oklab to sRGB bytes with explicit linear gamut and byte rounding policies. */
export function oklabToSrgb(
  options: { gamut: "clip" | "reject"; rounding: "half-even" | "half-up" },
  colour: Triple,
): [number, number, number] {
  if (options?.gamut !== "clip" && options?.gamut !== "reject") {
    throw new RangeError('Gamut must be "clip" or "reject"');
  }
  checkRounding(options.rounding);
  if (!Array.isArray(colour) || colour.length !== 3 || !Array.from(colour).every(Number.isFinite)) {
    throw new RangeError("Colour must be three finite numbers");
  }
  const values = linearLab(colour);
  if (!values.every(Number.isFinite)) {
    throw new RangeError("Linear RGB channels must be finite");
  }
  if (options.gamut === "reject" && values.some((v) => v < 0 || v > 1)) {
    throw new RangeError("Colour must be inside the sRGB gamut");
  }
  return values.map((value) => roundLevel(options.rounding, encoded(value))) as [
    number,
    number,
    number,
  ];
}
/** Convert sRGB bytes to D65 Oklab (L, a, b). */
export function srgbToOklab(colour: Triple): [number, number, number] {
  triple(colour);
  if (!colour.every((v) => Number.isInteger(v) && v >= 0 && v <= 255)) {
    throw new RangeError("Colour must be three integers in 0..255");
  }
  const [r, g, b] = colour.map((c) => decoded(c / 255));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}
/** Convert bytes to (L, C, hue degrees); neutral hue is zero. */
export function srgbToOklch(colour: Triple): [number, number, number] {
  const [L, a, b] = srgbToOklab(colour);
  return colour[0] === colour[1] && colour[1] === colour[2]
    ? [L, 0, 0]
    : [L, Math.hypot(a, b), ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360];
}
/** Clamp L/C and wrap hue; map gamut by reducing C at fixed L/h in 24 steps.
 * Quantize bytes nearest, ties upward, after mapping.
 */
export function oklchToSrgb(colour: Triple): [number, number, number] {
  let [L, C, h] = triple(colour);
  L = Math.max(0, Math.min(1, L));
  C = Math.max(0, Math.min(1, C));
  h = ((((h % 360) + 360) % 360) * Math.PI) / 180;
  if (L === 0 || L === 1) {
    return L === 0 ? [0, 0, 0] : [255, 255, 255];
  }
  const linear = (chroma: number) => linearLab([L, chroma * Math.cos(h), chroma * Math.sin(h)]);
  const inGamut = (v: Triple) => v.every((c) => Number.isFinite(c) && c >= 0 && c <= 1);
  let values = linear(C);
  if (!inGamut(values)) {
    let low = 0,
      high = Math.min(C, 1);
    for (let i = 0; i < 24; i++) {
      const mid = (low + high) / 2;
      if (inGamut(linear(mid))) {
        low = mid;
      } else {
        high = mid;
      }
    }
    values = linear(low);
  }
  return values.map((value) => roundLevel("half-up", encoded(value))) as [number, number, number];
}
