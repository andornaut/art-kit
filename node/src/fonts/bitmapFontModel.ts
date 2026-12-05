import { integerRange } from "../raster/checks.js";
import type { BitmapGlyph, GlyphKerning } from "./glyphAtlas.js";

/** One unpacked RGBA page. Pixels, decoding, paths and caching remain caller-owned. */
export interface BitmapFont {
  base: number;
  lineHeight: number;
  width: number;
  height: number;
  page: string;
  glyphs: ReadonlyMap<number, BitmapGlyph>;
  kernings: readonly GlyphKerning[];
}

export const SAFE_MIN = Number.MIN_SAFE_INTEGER;
export const SAFE_MAX = Number.MAX_SAFE_INTEGER;

// value, when it is a safe integer in min..max.
export function integer(name: string, min: number, max: number, value: number) {
  if (!Number.isSafeInteger(value) || value < min || value > max) {
    throw new RangeError(`${name} must be ${integerRange(min, max)}`);
  }
  return value;
}

export function scalar(value: number) {
  integer("Code point", 0, 0x10ffff, value);
  if (value >= 0xd800 && value <= 0xdfff) {
    throw new RangeError("Code point must be a Unicode scalar");
  }
  return value;
}

export function glyphRect(font: Pick<BitmapFont, "width" | "height">, g: BitmapGlyph) {
  scalar(g.id);
  integer("Glyph x", 0, font.width, g.x);
  integer("Glyph y", 0, font.height, g.y);
  integer("Glyph width", 0, font.width - g.x, g.width);
  integer("Glyph height", 0, font.height - g.y, g.height);
  integer("Glyph xoffset", SAFE_MIN, SAFE_MAX, g.xoffset);
  integer("Glyph yoffset", SAFE_MIN, SAFE_MAX, g.yoffset);
  integer("Glyph xadvance", SAFE_MIN, SAFE_MAX, g.xadvance);
}
