// Argument checks shared across the package; each throws RangeError naming the argument.
import type { BlitExtrudedOptions, RgbaImage } from "./rgbaImage.js";
import type { Plane, Point, Rect } from "./types.js";

function checkInteger(value: number, name: string): void {
  if (!Number.isSafeInteger(value)) {
    throw new RangeError(`${name} must be a safe integer`);
  }
}

export function checkSize(value: number, name: string): void {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError(`${name} must be a nonnegative safe integer`);
  }
}

export function checkPositive(value: number, name: string): void {
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new RangeError(`${name} must be a positive safe integer`);
  }
}

export function checkPoint({ x, y }: Point): void {
  checkInteger(x, "x");
  checkInteger(y, "y");
}

export function checkRect(rect: Rect): void {
  checkPoint(rect);
  checkSize(rect.width, "Width");
  checkSize(rect.height, "Height");
}

export function checkImage(image: RgbaImage): void {
  checkSize(image.width, "Image width");
  checkSize(image.height, "Image height");
  if (image.data.length !== image.width * image.height * 4) {
    throw new RangeError("Image data must hold width * height * 4 bytes");
  }
}

export function checkPlane(plane: Plane): void {
  checkSize(plane.width, "Plane width");
  checkSize(plane.height, "Plane height");
  if (plane.data.length !== plane.width * plane.height) {
    throw new RangeError("Plane data must hold width * height bytes");
  }
}

/** A rect that lies inside image. */
export function checkInside(rect: Rect, image: RgbaImage): void {
  if (!inside(rect, image)) {
    throw new RangeError("Rect must lie inside the image");
  }
}

function inside(rect: Rect, image: RgbaImage): boolean {
  return (
    rect.x >= 0 &&
    rect.y >= 0 &&
    rect.x + rect.width <= image.width &&
    rect.y + rect.height <= image.height
  );
}

// An extruded blit that reads only inside source and writes only inside target, so no pixel wraps
// into another row. subject leads each message and targetName names target.
export function checkBlit(
  subject: string,
  targetName: string,
  { from, extrude, at, bounds = from }: BlitExtrudedOptions,
  source: RgbaImage,
  target: RgbaImage,
): void {
  checkImage(source);
  checkImage(target);
  checkRect(from);
  checkRect(bounds);
  checkPoint(at);
  checkSize(extrude, "Extrude");
  const written = {
    height: from.height + 2 * extrude,
    width: from.width + 2 * extrude,
    x: at.x - extrude,
    y: at.y - extrude,
  };
  if (!inside(written, target)) {
    throw new RangeError(`${subject} must be inside the ${targetName} with its extrude border`);
  }
  if (!inside(from, source)) {
    throw new RangeError(`${subject} from must be inside the source image`);
  }
  const draws = written.width > 0 && written.height > 0;
  if (!inside(bounds, source) || (draws && (bounds.width <= 0 || bounds.height <= 0))) {
    throw new RangeError(`${subject} bounds must be a nonempty rect inside the source image`);
  }
}

// A colour of length channels, each a byte.
export function checkColour(length: number, value: readonly number[]): void {
  if (value.length !== length) {
    throw new RangeError(`Colour must have ${length} channels`);
  }
  for (const channel of value) {
    if (!Number.isInteger(channel) || channel < 0 || channel > 255) {
      throw new RangeError("Colour channel must be an integer in 0..255");
    }
  }
}

// The constraint an integer check names: a safe integer when unbounded, else its inclusive range.
export function integerRange(min: number, max: number): string {
  return min === Number.MIN_SAFE_INTEGER && max === Number.MAX_SAFE_INTEGER
    ? "a safe integer"
    : `an integer in ${min}..${max}`;
}
