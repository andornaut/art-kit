import { checkSize } from "./checks.js";

export type Colour = string | null;
export type Frame = Colour[][];
/** The outline colour for a clear pixel beside colour, or null to leave it clear. */
export type Edge = (colour: string) => Colour;
type Point = readonly [number, number];
export interface OutlineOptions {
  close?: boolean;
}

// frame with each clear pixel beside a coloured one in its edge colour.
function outline(
  edge: Edge | null,
  { close = false }: OutlineOptions,
  frame: readonly (readonly Colour[])[],
): Frame {
  const out = frame.map((row) => [...row]);
  if (!edge) {
    throw new RangeError("Outline colour rule must be set");
  }
  const height = frame.length,
    width = frame[0].length;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (frame[y][x]) {
        continue;
      }
      for (const [dx, dy] of [
        [0, -1],
        [0, 1],
        [-1, 0],
        [1, 0],
      ]) {
        const xx = x + dx,
          yy = y + dy;
        if (xx >= 0 && xx < width && yy >= 0 && yy < height && frame[yy][xx]) {
          out[y][x] = edge(frame[yy][xx]!);
          break;
        }
      }
    }
  }
  if (close) {
    for (let x = 0; x < width; x++) {
      if (frame[height - 1][x]) {
        out[height - 1][x] = edge(frame[height - 1][x]!);
      }
    }
  }
  return out;
}

/** The first and last rows holding any colour across frames, or null when every frame is clear. */
export function opaqueRows(frames: readonly Frame[]): [number, number] | null {
  let min = Infinity;
  let max = -1;
  for (const frame of frames) {
    for (let y = 0; y < frame.length; y++) {
      if (frame[y].some(Boolean)) {
        min = Math.min(min, y);
        max = Math.max(max, y);
      }
    }
  }
  return max < 0 ? null : [min, max];
}

/** The first and last columns holding any colour across frames, or null when every frame is clear. */
export function opaqueCols(frames: readonly Frame[]): [number, number] | null {
  let min = Infinity;
  let max = -1;
  for (const frame of frames) {
    for (const row of frame) {
      for (let x = 0; x < row.length; x++) {
        if (row[x]) {
          min = Math.min(min, x);
          max = Math.max(max, x);
        }
      }
    }
  }
  return max < 0 ? null : [min, max];
}

/** The frame mirrored left to right. */
export function flipped(frame: Frame): Frame {
  return frame.map((row) => [...row].reverse());
}

// The colour at diagonal position d of a shaded shape: shade towards the bottom-right, light
// towards the top-left, else the base colour.
function shaded(d: number, c: Colour, sh: Colour, li: Colour): Colour {
  return sh && d > 0.5 ? sh : li && d < -0.72 ? li : c;
}

export class Grid {
  palette: Readonly<Record<string, string>>;
  w: number;
  h: number;
  px: Frame;
  close = false;
  edge: Edge | null;
  constructor(
    palette: Readonly<Record<string, string>>,
    w = 32,
    h = 32,
    { edge = null }: { edge?: Edge | null } = {},
  ) {
    checkSize(w, "Grid width");
    checkSize(h, "Grid height");
    this.palette = palette;
    this.w = w;
    this.h = h;
    this.edge = edge;
    this.px = Array.from({ length: h }, () => Array<Colour>(w).fill(null));
  }
  p(px: number, py: number, c: Colour): void {
    const x = Math.trunc(px);
    const y = Math.trunc(py);
    if (x >= 0 && x < this.w && y >= 0 && y < this.h) {
      this.px[y][x] = c ? (Object.hasOwn(this.palette, c) ? this.palette[c] : c) : null;
    }
  }
  rect(x: number, y: number, w: number, h: number, c: Colour): void {
    for (let j = 0; j < h; j++) {
      for (let i = 0; i < w; i++) {
        this.p(x + i, y + j, c);
      }
    }
  }
  line(fromX: number, fromY: number, x1: number, y1: number, c: Colour): void {
    if (![fromX, fromY, x1, y1].every(Number.isInteger)) {
      throw new RangeError("Line coordinates must be integers");
    }
    let x0 = fromX,
      y0 = fromY;
    const dx = Math.abs(x1 - x0),
      dy = -Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1,
      sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    while (true) {
      this.p(x0, y0, c);
      if (x0 === x1 && y0 === y1) {
        break;
      }
      const e2 = 2 * err;
      if (e2 >= dy) {
        err += dy;
        x0 += sx;
      }
      if (e2 <= dx) {
        err += dx;
        y0 += sy;
      }
    }
  }
  ell(
    cx: number,
    cy: number,
    rx: number,
    ry: number,
    c: Colour,
    sh: Colour = null,
    li: Colour = null,
  ): void {
    for (let y = 0; y < this.h; y++) {
      for (let x = 0; x < this.w; x++) {
        const dx = (x + 0.5 - cx) / rx,
          dy = (y + 0.5 - cy) / ry;
        if (dx * dx + dy * dy <= 1) {
          this.p(x, y, shaded(0.7 * (dx + dy), c, sh, li));
        }
      }
    }
  }
  blob(
    cx: number,
    cy: number,
    rx: number,
    ry: number,
    c: Colour,
    sh: Colour = null,
    li: Colour = null,
    power = 2.6,
  ): void {
    for (let y = 0; y < this.h; y++) {
      for (let x = 0; x < this.w; x++) {
        const dx = Math.abs(x + 0.5 - cx) / rx,
          dy = Math.abs(y + 0.5 - cy) / ry;
        if (dx ** power + dy ** power <= 1) {
          this.p(x, y, shaded(0.7 * ((x + 0.5 - cx) / rx + (y + 0.5 - cy) / ry), c, sh, li));
        }
      }
    }
  }
  cel(
    cx: number,
    cy: number,
    rx: number,
    ry: number,
    c: Colour,
    sh: Colour = null,
    li: Colour = null,
    power = 2,
  ): void {
    const inside = (x: number, y: number, offset = 0): boolean =>
      (Math.abs(x + 0.5 - cx - offset) / rx) ** power +
        (Math.abs(y + 0.5 - cy - offset) / ry) ** power <=
      1;
    const shadeW = Math.max(1, 0.13 * (rx + ry)),
      lightW = Math.max(1, 0.06 * (rx + ry));
    for (let y = 0; y < this.h; y++) {
      for (let x = 0; x < this.w; x++) {
        if (!inside(x, y)) {
          continue;
        }
        const lit = (x + 0.5 - cx) / rx + (y + 0.5 - cy) / ry < -0.7;
        this.p(
          x,
          y,
          sh && !inside(x, y, -shadeW) ? sh : li && lit && !inside(x, y, lightW) ? li : c,
        );
      }
    }
  }
  tri(a: Point, b: Point, c: Point, col: Colour): void {
    const side = (px: number, py: number, u: Point, v: Point): number =>
      (px - v[0]) * (u[1] - v[1]) - (u[0] - v[0]) * (py - v[1]);
    for (let y = 0; y < this.h; y++) {
      for (let x = 0; x < this.w; x++) {
        const ds = [
          side(x + 0.5, y + 0.5, a, b),
          side(x + 0.5, y + 0.5, b, c),
          side(x + 0.5, y + 0.5, c, a),
        ];
        if (!(ds.some((d) => d < 0) && ds.some((d) => d > 0))) {
          this.p(x, y, col);
        }
      }
    }
  }
  outlined({ close = this.close, edge }: OutlineOptions & { edge?: Edge | null } = {}): Frame {
    return outline(edge ?? this.edge, { close }, this.px);
  }
}
