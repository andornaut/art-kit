import { blankImage, blitExtruded, type RgbaImage } from "../raster/rgbaImage.js";
import { integer, SAFE_MAX, SAFE_MIN, scalar } from "./bitmapFontModel.js";

/** A packed glyph's code point, atlas rect and metrics, as the BMFont char element writes them. */
export interface BitmapGlyph {
  id: number;
  x: number;
  y: number;
  width: number;
  height: number;
  xoffset: number;
  yoffset: number;
  xadvance: number;
}
export interface SuppliedBitmapGlyph {
  image: RgbaImage | undefined;
  xoffset: number;
  yoffset: number;
  xadvance: number;
}
export interface GlyphKerning {
  first: number;
  second: number;
  amount: number;
}
interface GlyphAtlasCommonOptions {
  key: string;
  face: string;
  size: number;
  base: number;
  lineHeight: number;
  atlasWidth: number;
  kernings?: readonly GlyphKerning[];
}
/** Inset and spaced by `padding` (default 1); the atlas height fits the last row. */
export interface PaddedGlyphAtlasOptions extends GlyphAtlasCommonOptions {
  layout?: "padded";
  padding?: number;
}
/**
 * From (0, 0) with 1 px spacing, a power-of-two height and the full info attribute set, with
 * `smooth` and `aa` from `antialias`. The frozen packed references match byte for byte for
 * unique kerning pairs.
 */
export interface PackedGlyphAtlasOptions extends GlyphAtlasCommonOptions {
  layout: "packed";
  antialias: boolean;
}
export type GlyphAtlasOptions = PaddedGlyphAtlasOptions | PackedGlyphAtlasOptions;
export type GlyphAtlasLayout = NonNullable<GlyphAtlasOptions["layout"]>;
/** The packed atlas image, its metadata and BMFont XML; `antialias` is set only when packed. */
export interface GlyphAtlas {
  image: RgbaImage;
  metadata: {
    antialias?: boolean | undefined;
    base: number;
    face: string;
    glyphs: Map<string, BitmapGlyph>;
    kernings: GlyphKerning[];
    layout: GlyphAtlasLayout;
    lineHeight: number;
    size: number;
  };
  xml: string;
}
function quote(name: string, singleQuotes: boolean, value: string) {
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ud800-\udfff\ufffe\uffff]/u.test(value)) {
    throw new RangeError(`${name} must have only XML characters`);
  }
  const text = value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll("\t", "&#9;")
    .replaceAll("\n", "&#10;")
    .replaceAll("\r", "&#13;");
  // With singleQuotes, a value holding double quotes but no single quotes is wrapped in single
  // quotes and its double quotes are left unescaped.
  if (singleQuotes && !text.includes("'")) {
    return text.includes('"') ? `'${text}'` : `"${text}"`;
  }
  return `"${text.replaceAll('"', "&quot;")}"`;
}
// options.kernings checked and copied: scalar pairs of packed glyphs, each pair at most once.
function checkedKernings(
  glyphs: ReadonlyMap<string, BitmapGlyph>,
  supplied: readonly GlyphKerning[],
): GlyphKerning[] {
  const pairs = new Set<string>();
  return supplied.map((k) => {
    const first = scalar(k.first),
      second = scalar(k.second);
    if (!glyphs.has(String.fromCodePoint(first)) || !glyphs.has(String.fromCodePoint(second))) {
      throw new RangeError("Kerning pair must belong to supplied glyphs");
    }
    const pair = `${first},${second}`;
    if (pairs.has(pair)) {
      throw new RangeError(`Kerning pair (${first}, ${second}) must be unique`);
    }
    pairs.add(pair);
    return { amount: integer("Kerning amount", SAFE_MIN, SAFE_MAX, k.amount), first, second };
  });
}

// The BMFont XML text. info, face and page are already attribute text; emptyKernings writes a
// kernings element even when there are no pairs.
function bmfontXml(
  {
    common,
    emptyKernings,
    face,
    info,
    page,
  }: { common: string; emptyKernings: boolean; face: string; info: string; page: string },
  glyphs: ReadonlyMap<string, BitmapGlyph>,
  kernings: readonly GlyphKerning[],
): string {
  const lines = [
    '<?xml version="1.0"?>',
    "<font>",
    `  <info face=${face} ${info}/>`,
    `  <common ${common} pages="1" packed="0"/>`,
    `  <pages><page id="0" file=${page}/></pages>`,
    `  <chars count="${glyphs.size}">`,
  ];
  for (const g of glyphs.values()) {
    lines.push(
      `    <char ${Object.entries(g)
        .map(([k, v]) => `${k}="${v}"`)
        .join(" ")} page="0" chnl="15"/>`,
    );
  }
  lines.push("  </chars>");
  if (emptyKernings || kernings.length) {
    lines.push(`  <kernings count="${kernings.length}">`);
    for (const k of kernings) {
      lines.push(`    <kerning first="${k.first}" second="${k.second}" amount="${k.amount}"/>`);
    }
    lines.push("  </kernings>");
  }
  lines.push("</font>", "");
  return lines.join("\n");
}

const ATLAS_LIMIT = 16384;

// Each supplied glyph's atlas rect and checked metrics in insertion order on shelves of width,
// inset by padding and separated by spacing (a row wraps when a glyph plus its trailing spacing
// overflows), and the bottom of the last shelf.
function placedGlyphs(
  { padding, spacing, width }: { padding: number; spacing: number; width: number },
  supplied: ReadonlyMap<string, SuppliedBitmapGlyph>,
): { bottom: number; glyphs: Map<string, BitmapGlyph> } {
  const glyphs = new Map<string, BitmapGlyph>();
  let x = padding,
    y = padding,
    rowHeight = 0;
  for (const [char, source] of supplied) {
    if ([...char].length !== 1) {
      throw new RangeError("Glyph key must be one Unicode scalar");
    }
    const id = scalar(char.codePointAt(0)!);
    const { image } = source;
    const w = image ? integer("Glyph width", 1, 16384, image.width) : 0;
    const h = image ? integer("Glyph height", 1, 16384, image.height) : 0;
    if (image && (!(image.data instanceof Uint8Array) || image.data.length !== w * h * 4)) {
      throw new RangeError("Glyph data must be a Uint8Array of width * height * 4 bytes");
    }
    if (image) {
      if (w + 2 * padding > width) {
        throw new RangeError(`Glyph ${char} must fit the atlas width`);
      }
      if (x + w + spacing > width) {
        x = padding;
        y += rowHeight + spacing;
        rowHeight = 0;
      }
      if (y + h + padding > ATLAS_LIMIT) {
        throw new RangeError(`Atlas height must be at most ${ATLAS_LIMIT}`);
      }
    }
    // Field order is the BMFont char attribute order.
    /* eslint-disable sort-keys */
    glyphs.set(char, {
      id,
      x: image ? x : 0,
      y: image ? y : 0,
      width: w,
      height: h,
      xoffset: integer(`Glyph ${char} xoffset`, SAFE_MIN, SAFE_MAX, source.xoffset),
      yoffset: integer(`Glyph ${char} yoffset`, SAFE_MIN, SAFE_MAX, source.yoffset),
      xadvance: integer(`Glyph ${char} xadvance`, SAFE_MIN, SAFE_MAX, source.xadvance),
    });
    /* eslint-enable sort-keys */
    if (image) {
      x += w + spacing;
      rowHeight = Math.max(rowHeight, h);
    }
  }
  return { bottom: y + rowHeight, glyphs };
}

/**
 * Packs caller-owned glyph pixels and integer metrics without rasterization or blending, in the
 * explicit `layout` ("padded" when omitted).
 */
export function buildBitmapFontFromGlyphs(
  options: GlyphAtlasOptions,
  supplied: ReadonlyMap<string, SuppliedBitmapGlyph>,
): GlyphAtlas {
  const layout: GlyphAtlasLayout = options.layout ?? "padded";
  if (layout !== "padded" && layout !== "packed") {
    throw new RangeError("Layout must be padded or packed");
  }
  const packed = layout === "packed";
  const loose = options as { padding?: unknown; antialias?: unknown };
  if (packed && loose.padding !== undefined) {
    throw new RangeError("Padding must be omitted for the packed layout");
  }
  if (!packed && loose.antialias !== undefined) {
    throw new RangeError("antialias must be omitted for the padded layout");
  }
  if (packed && typeof loose.antialias !== "boolean") {
    throw new RangeError("antialias must be a boolean for the packed layout");
  }
  const width = integer("Atlas width", 1, 16384, options.atlasWidth);
  const padding = packed
    ? 0
    : integer("Padding", 0, 16384, (options as PaddedGlyphAtlasOptions).padding ?? 1);
  const size = integer("Size", 1, 16384, options.size);
  const base = integer("Base", SAFE_MIN, SAFE_MAX, options.base);
  const lineHeight = integer("Line height", 1, 16384, options.lineHeight);
  const face = quote("Face", packed, options.face),
    page = quote("Key", packed, `${options.key}.png`);
  const { bottom, glyphs } = placedGlyphs(
    { padding, spacing: packed ? 1 : padding, width },
    supplied,
  );
  let height = Math.max(1, bottom + padding);
  if (packed) {
    for (height = 1; height < bottom + 1;) {
      height *= 2;
    }
  }
  if (height > ATLAS_LIMIT) {
    throw new RangeError(`Atlas height must be at most ${ATLAS_LIMIT}`);
  }
  const kernings = checkedKernings(glyphs, options.kernings ?? []);
  const image = blankImage(width, height);
  for (const [char, source] of supplied) {
    if (!source.image) {
      continue;
    }
    const g = glyphs.get(char)!;
    blitExtruded(
      { at: g, extrude: 0, from: { height: g.height, width: g.width, x: 0, y: 0 } },
      source.image,
      image,
    );
  }
  const aa = packed ? Number((options as PackedGlyphAtlasOptions).antialias) : 0;
  const info = packed
    ? `charset="" unicode="1" stretchH="100" smooth="${aa}" aa="${aa}" padding="0,0,0,0" spacing="1,1"`
    : 'unicode="1"';
  const xml = bmfontXml(
    {
      common: `lineHeight="${lineHeight}" base="${base}" scaleW="${width}" scaleH="${height}"`,
      // Packed omits an empty kernings element.
      emptyKernings: !packed,
      face,
      info: `size="${size}" bold="0" italic="0" ${info}`,
      page,
    },
    glyphs,
    kernings,
  );
  return {
    image,
    metadata: {
      base,
      face: options.face,
      glyphs,
      kernings,
      layout,
      lineHeight,
      size,
      ...(packed ? { antialias: Boolean(aa) } : {}),
    },
    xml,
  };
}
