import type { RgbaImage } from "./rgbaImage.js";

interface Dimensions {
  width: number;
  height: number;
}

export type RgbaComparison =
  | {
      kind: "dimension-mismatch";
      expected: Dimensions;
      actual: Dimensions;
    }
  | {
      kind: "compared";
      width: number;
      height: number;
      raw: {
        /** Exact RGBA byte equality, including RGB under zero alpha. */
        equal: boolean;
      };
    };

function validate(image: RgbaImage): void {
  if (
    !image ||
    ![image.width, image.height].every((v) => Number.isSafeInteger(v) && v > 0) ||
    !Number.isSafeInteger(image.width * image.height * 4) ||
    !(image.data instanceof Uint8Array) ||
    image.data.length !== image.width * image.height * 4
  ) {
    throw new RangeError("Image must have positive dimensions and width * height * 4 bytes");
  }
}

/**
 * Compare raw straight RGBA8, including RGB under zero alpha.
 * Unequal dimensions return only their dimensions. No input is mutated and no I/O occurs.
 */
export function compareRgba(
  options: { backgrounds: readonly [] },
  expected: RgbaImage,
  actual: RgbaImage,
): RgbaComparison {
  if (!Array.isArray(options?.backgrounds) || options.backgrounds.length !== 0) {
    throw new RangeError("Backgrounds must be an empty array");
  }
  validate(expected);
  validate(actual);
  if (expected.width !== actual.width || expected.height !== actual.height) {
    return {
      actual: { height: actual.height, width: actual.width },
      expected: { height: expected.height, width: expected.width },
      kind: "dimension-mismatch",
    };
  }
  return {
    height: expected.height,
    kind: "compared",
    raw: { equal: expected.data.every((value, index) => value === actual.data[index]) },
    width: expected.width,
  };
}
