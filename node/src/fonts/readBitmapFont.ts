import {
  type BitmapFont,
  glyphRect,
  integer,
  SAFE_MAX,
  SAFE_MIN,
  scalar,
} from "./bitmapFontModel.js";
import type { BitmapGlyph, GlyphKerning } from "./glyphAtlas.js";

function xmlCharacters(value: string) {
  for (const char of value) {
    const cp = scalar(char.codePointAt(0)!);
    if ((cp < 32 && cp !== 9 && cp !== 10 && cp !== 13) || cp === 0xfffe || cp === 0xffff) {
      throw new RangeError("BMFont XML must have only XML characters");
    }
  }
  return value;
}

function unquote(value: string) {
  xmlCharacters(value);
  return value.replace(/&(?:([^;&]*);)?/g, (_, name: string | undefined) => {
    const named: Record<string, string> = { amp: "&", apos: "'", gt: ">", lt: "<", quot: '"' };
    if (name !== undefined && Object.hasOwn(named, name)) {
      return named[name];
    }
    if (name !== undefined && /^#(?:[0-9]+|x[0-9a-f]+)$/i.test(name)) {
      const cp =
        name[1].toLowerCase() === "x" ? Number.parseInt(name.slice(2), 16) : Number(name.slice(1));
      return xmlCharacters(String.fromCodePoint(scalar(cp)));
    }
    throw new RangeError("XML entity must be predefined or a character reference");
  });
}

function numberAttribute(
  attrs: Record<string, string>,
  key: string,
  min = SAFE_MIN,
  max = SAFE_MAX,
) {
  if (!Object.hasOwn(attrs, key) || !/^-?\d+$/.test(attrs[key])) {
    throw new RangeError(`${key} attribute must be an integer`);
  }
  return integer(`${key} attribute`, min, max, Number(attrs[key]));
}

const ELEMENT_PATHS = [
  "font",
  "font/info",
  "font/common",
  "font/pages",
  "font/pages/page",
  "font/chars",
  "font/chars/char",
  "font/kernings",
  "font/kernings/kerning",
];
const LEAVES = ["info", "common", "page", "char", "kerning"];

// The unquoted attributes of a start tag; a repeated attribute throws.
function attributesOf(tag: string): Record<string, string> {
  const attrs: Record<string, string> = Object.create(null);
  for (const [, key, , value] of tag.matchAll(/([A-Za-z][A-Za-z0-9]*)\s*=\s*(["'])(.*?)\2/gs)) {
    if (Object.hasOwn(attrs, key)) {
      throw new RangeError(`XML attribute ${key} must be unique`);
    }
    attrs[key] = unquote(value);
  }
  return attrs;
}

// The glyph of a char element on page 0 with all four channels.
function glyphOf(attrs: Record<string, string>): BitmapGlyph {
  numberAttribute(attrs, "page", 0, 0);
  numberAttribute(attrs, "chnl", 15, 15);
  return {
    height: numberAttribute(attrs, "height", 0),
    id: scalar(numberAttribute(attrs, "id")),
    width: numberAttribute(attrs, "width", 0),
    x: numberAttribute(attrs, "x", 0),
    xadvance: numberAttribute(attrs, "xadvance"),
    xoffset: numberAttribute(attrs, "xoffset"),
    y: numberAttribute(attrs, "y", 0),
    yoffset: numberAttribute(attrs, "yoffset"),
  };
}

/**
 * Read glyphAtlas's padded/packed atlas XML and the same single-page Chibi dialect. Supports
 * quoted attributes with XML's five named entities and numeric references. Containers are font,
 * pages, chars and optional kernings; info/common/page/char/kerning are self-closing leaves.
 * Rejects DTDs, external entities, namespaces, other elements, channel packing and multiple pages.
 */
export function readBitmapFont(xml: string): BitmapFont {
  if (typeof xml !== "string") {
    throw new RangeError("BMFont XML must be a string");
  }
  xmlCharacters(xml);
  // Only the bounded BMFont vocabulary below is admitted; no external XML resolution occurs.
  const tokens =
    // eslint-disable-next-line max-len
    /\s*(<!--[\s\S]*?-->|<\?xml\s[^?]*\?>|<\/?[A-Za-z][A-Za-z0-9]*(?:\s+[A-Za-z][A-Za-z0-9]*\s*=\s*(?:"[^"<]*"|'[^'<]*'))*\s*\/?>)/gy;
  const stack: string[] = [];
  const seen = new Set<string>();
  const glyphs = new Map<number, BitmapGlyph>();
  const kernings: GlyphKerning[] = [];
  const pairs = new Set<string>();
  let common: Record<string, string> | undefined;
  let page: string | undefined;
  let charCount: number | undefined;
  let kerningCount = 0;
  let offset = 0;
  let declaration = false;
  while (offset < xml.length) {
    tokens.lastIndex = offset;
    const match = tokens.exec(xml);
    if (!match) {
      if (/^\s*$/.test(xml.slice(offset))) {
        break;
      }
      throw new RangeError("BMFont XML must use supported markup");
    }
    offset = tokens.lastIndex;
    const tag = match[1];
    if (tag.startsWith("<!--")) {
      if (tag.slice(4, -3).includes("--")) {
        throw new RangeError("XML comment must not contain --");
      }
      continue;
    }
    if (tag.startsWith("<?")) {
      if (
        declaration ||
        seen.size ||
        !/^<\?xml\s+version=(?:"1\.0"|'1\.0')(?:\s+encoding=(?:"UTF-8"|'UTF-8'))?\s*\?>$/i.test(tag)
      ) {
        throw new RangeError(
          "XML declaration must come first with version 1.0 and optional UTF-8 encoding",
        );
      }
      declaration = true;
      continue;
    }
    const name = /^<\/?([A-Za-z0-9]+)/.exec(tag)![1];
    if (tag.startsWith("</")) {
      if (tag !== `</${name}>` || stack.pop() !== name) {
        throw new RangeError("BMFont end tag must match its start tag");
      }
      continue;
    }
    const attrs = attributesOf(tag);
    const path = [...stack, name].join("/");
    const leaf = LEAVES.includes(name);
    if (!ELEMENT_PATHS.includes(path) || (leaf && !tag.endsWith("/>"))) {
      throw new RangeError(`BMFont element ${path} must be supported`);
    }
    if (name !== "char" && name !== "kerning") {
      if (seen.has(path)) {
        throw new RangeError(`BMFont element ${name} must be unique`);
      }
      seen.add(path);
    }
    if (name === "common") {
      numberAttribute(attrs, "pages", 1, 1);
      numberAttribute(attrs, "packed", 0, 0);
      if (attrs.alphaChnl !== undefined) {
        numberAttribute(attrs, "alphaChnl", 0, 0);
      }
      common = attrs;
    } else if (name === "info" && attrs.unicode !== undefined) {
      numberAttribute(attrs, "unicode", 1, 1);
    } else if (name === "page") {
      numberAttribute(attrs, "id", 0, 0);
      if (!attrs.file) {
        throw new RangeError("Page file must not be empty");
      }
      page = attrs.file;
    } else if (name === "chars") {
      charCount = numberAttribute(attrs, "count", 0, 0x110000);
    } else if (name === "kernings") {
      kerningCount = numberAttribute(attrs, "count", 0);
    } else if (name === "char") {
      const g = glyphOf(attrs);
      if (glyphs.has(g.id)) {
        throw new RangeError(`Glyph code point ${g.id} must be unique`);
      }
      glyphs.set(g.id, g);
    } else if (name === "kerning") {
      const k = {
        amount: numberAttribute(attrs, "amount"),
        first: scalar(numberAttribute(attrs, "first")),
        second: scalar(numberAttribute(attrs, "second")),
      };
      const key = `${k.first},${k.second}`;
      if (pairs.has(key)) {
        throw new RangeError(`Kerning pair (${k.first}, ${k.second}) must be unique`);
      }
      pairs.add(key);
      kernings.push(k);
    }
    if (!leaf && !tag.endsWith("/>")) {
      stack.push(name);
    }
  }
  if (
    stack.length ||
    !common ||
    page === undefined ||
    charCount !== glyphs.size ||
    kerningCount !== kernings.length
  ) {
    throw new RangeError("BMFont XML must be complete with matching counts");
  }
  const font: BitmapFont = {
    base: numberAttribute(common, "base"),
    glyphs,
    height: numberAttribute(common, "scaleH", 1, 16384),
    kernings,
    lineHeight: numberAttribute(common, "lineHeight", 1, 16384),
    page,
    width: numberAttribute(common, "scaleW", 1, 16384),
  };
  for (const g of glyphs.values()) {
    glyphRect(font, g);
  }
  return font;
}
