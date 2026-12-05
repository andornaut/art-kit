import { composite, crop } from "../raster/pixels.js";
import type { RgbaImage } from "../raster/rgbaImage.js";
import type { Point, Rect, Rgb } from "../raster/types.js";
import {
  type BitmapFont,
  glyphRect,
  integer,
  SAFE_MAX,
  SAFE_MIN,
  scalar,
} from "./bitmapFontModel.js";
import type { BitmapGlyph } from "./glyphAtlas.js";

export type { BitmapFont } from "./bitmapFontModel.js";
export { readBitmapFont } from "./readBitmapFont.js";

export interface BitmapTextOptions {
  font: BitmapFont;
  /** Added to lineHeight to form a positive integer line pitch; no implicit leading. */
  lineSpacing: number;
  missing: "reject" | "skip" | { fallback: number; absent: "reject" | "skip" };
}

export interface BitmapTextMeasurement {
  /** Final pen positions relative to the line origin, including spaces; may be negative. */
  lineAdvances: number[];
  /** Line-box height, including empty and trailing LF-delimited lines. */
  height: number;
  /** Union of declared nonempty glyph rectangles, including transparent bleed, not opaque ink. */
  glyphBounds: Rect | undefined;
}

export interface DrawBitmapTextOptions extends BitmapTextOptions {
  atlas: RgbaImage;
  /** First line's top-left, rather than its ink or baseline. */
  at: Point;
  tint: Rgb;
}

// value, when it is a safe integer text coordinate.
function position(value: number) {
  return integer("Text position", SAFE_MIN, SAFE_MAX, value);
}

interface Placement extends Point {
  glyph: BitmapGlyph;
}

function layout({ font, lineSpacing, missing }: BitmapTextOptions, origin: Point, text: string) {
  integer("Font base", SAFE_MIN, SAFE_MAX, font.base);
  integer("Font line height", 1, 16384, font.lineHeight);
  integer("Font width", 1, 16384, font.width);
  integer("Font height", 1, 16384, font.height);
  integer("Line spacing", SAFE_MIN, SAFE_MAX, lineSpacing);
  const pitch = integer("Line pitch", 1, SAFE_MAX, font.lineHeight + lineSpacing);
  if (missing !== "reject" && missing !== "skip") {
    if (!missing || typeof missing !== "object" || !["reject", "skip"].includes(missing.absent)) {
      throw new RangeError('missing must be "reject", "skip" or { fallback, absent }');
    }
    scalar(missing.fallback);
  }
  if (typeof text !== "string") {
    throw new RangeError("Text must be a string");
  }
  const pairs = new Map<string, number>();
  for (const { amount, first, second } of font.kernings) {
    scalar(first);
    scalar(second);
    pairs.set(`${first},${second}`, integer("Kerning amount", SAFE_MIN, SAFE_MAX, amount));
  }
  const placements: Placement[] = [];
  const lineAdvances: number[] = [];
  let left = Infinity,
    right = -Infinity,
    top = Infinity,
    bottom = -Infinity;
  for (const [row, line] of text.split("\n").entries()) {
    const y = position(row * pitch);
    position(origin.y + y);
    let cursor = 0;
    let previous: number | undefined;
    for (const character of line) {
      const code = scalar(character.codePointAt(0)!);
      const g =
        font.glyphs.get(code) ??
        (typeof missing === "object" ? font.glyphs.get(missing.fallback) : undefined);
      if (!g) {
        if (missing === "reject" || (typeof missing === "object" && missing.absent === "reject")) {
          throw new RangeError(`Glyph U+${code.toString(16).toUpperCase()} must be in the font`);
        }
        continue;
      }
      glyphRect(font, g);
      if (previous !== undefined) {
        cursor = position(cursor + (pairs.get(`${previous},${code}`) ?? 0));
        position(origin.x + cursor);
      }
      if (g.width && g.height) {
        const x0 = position(cursor + g.xoffset),
          y0 = position(y + g.yoffset);
        const x1 = position(x0 + g.width),
          y1 = position(y0 + g.height);
        left = Math.min(left, x0);
        right = Math.max(right, x1);
        top = Math.min(top, y0);
        bottom = Math.max(bottom, y1);
        placements.push({ glyph: g, x: x0, y: y0 });
      }
      cursor = position(cursor + g.xadvance);
      position(origin.x + cursor);
      previous = code;
    }
    lineAdvances.push(cursor);
  }
  const measurement: BitmapTextMeasurement = {
    glyphBounds:
      left === Infinity
        ? undefined
        : {
            height: integer("Text bounds height", 0, SAFE_MAX, bottom - top),
            width: integer("Text bounds width", 0, SAFE_MAX, right - left),
            x: left,
            y: top,
          },
    height: integer(
      "Text height",
      1,
      SAFE_MAX,
      (lineAdvances.length - 1) * pitch + font.lineHeight,
    ),
    lineAdvances,
  };
  position(origin.y + measurement.height);
  return { measurement, placements };
}

/** Pure layout: literal LF lines, Unicode scalars, signed metrics and original-code-point kerning. */
export function measureBitmapText(options: BitmapTextOptions, text: string): BitmapTextMeasurement {
  return layout(options, { x: 0, y: 0 }, text).measurement;
}

function image(name: string, value: RgbaImage) {
  integer(`${name} width`, 0, SAFE_MAX, value.width);
  integer(`${name} height`, 0, SAFE_MAX, value.height);
  if (
    !(value.data instanceof Uint8Array) ||
    value.data.length !==
      integer(`${name} byte length`, 0, SAFE_MAX, value.width * value.height * 4)
  ) {
    throw new RangeError(`${name} data must be a Uint8Array of width * height * 4 bytes`);
  }
}

/**
 * Tint every cropped RGB pixel, retain glyph coverage alpha, then use raster.composite's exact
 * source-over/clipping contract. Zero-alpha source pixels preserve the target's hidden RGB.
 * Validate the complete layout before drawing. Only target mutates; atlas/target buffers must differ.
 */
export function drawBitmapText(
  options: DrawBitmapTextOptions,
  text: string,
  target: RgbaImage,
): void {
  const { at, atlas, font, tint } = options;
  image("Atlas", atlas);
  image("Target", target);
  if (
    atlas.width !== font.width ||
    atlas.height !== font.height ||
    atlas.data.buffer === target.data.buffer
  ) {
    throw new RangeError("Atlas must match the font size and be separate from target");
  }
  integer("at.x", SAFE_MIN, SAFE_MAX, at.x);
  integer("at.y", SAFE_MIN, SAFE_MAX, at.y);
  if (
    !Array.isArray(tint) ||
    tint.length !== 3 ||
    !Array.from(tint).every((v) => Number.isInteger(v) && v >= 0 && v <= 255)
  ) {
    throw new RangeError("Tint must be three integers in 0..255");
  }
  const { placements } = layout(options, at, text);
  const positioned = placements.map(({ glyph, x, y }) => {
    const point = { x: position(at.x + x), y: position(at.y + y) };
    position(point.x + glyph.width);
    position(point.y + glyph.height);
    return { glyph, point };
  });
  for (const { glyph, point } of positioned) {
    const ink = crop(glyph, atlas);
    for (let i = 0; i < ink.data.length; i += 4) {
      ink.data.set(tint, i);
    }
    composite(point, ink, target);
  }
}
