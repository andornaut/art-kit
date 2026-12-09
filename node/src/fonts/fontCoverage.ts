// Font coverage from bytes, without Skia or file access.
import { coverageOf } from "./cmap.js";

/**
 * The Unicode code points the TrueType or OpenType font bytes map to a glyph other than .notdef,
 * read from its format 12 Unicode cmap subtable, else its format 4 one: the same result as
 * fonts.fontCoverage for the same file. Throws RangeError reading `Font <constraint>` for font
 * collections, WOFF, WOFF2, other formats and malformed tables. The input is not modified.
 */
export function fontCoverageOf(font: Uint8Array): ReadonlySet<number> {
  return coverageOf("Font", font);
}
