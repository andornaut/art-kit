import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { inflateSync } from "node:zlib";

import { encodeGif } from "@andornaut/art-kit/build/gif";
import { encodeIco } from "@andornaut/art-kit/build/ico";
import { decodePng } from "@andornaut/art-kit/build/png";

const fixtures = process.env.ART_KIT_TEST_FIXTURES;
assert.ok(fixtures, "Required ART_KIT_TEST_FIXTURES fixture directory");
// Frozen inputs and Pillow 13.0.0 decodes; see fixtures/README.md.
const reference = JSON.parse(readFileSync(`${fixtures}/gif-ico/pillow.json`, "utf8"));
const image = ({ height, rgba, width }) => ({
  width,
  height,
  data: new Uint8Array(inflateSync(Buffer.from(rgba, "base64"))),
});

function lzwDecode(minCodeSize, data) {
  const clear = 1 << minCodeSize;
  const out = [];
  let table, codeSize, previous;
  const reset = () => {
    table = Array.from({ length: clear + 2 }, (_, i) => [i]);
    codeSize = minCodeSize + 1;
    previous = undefined;
  };
  reset();
  let bit = 0;
  while (bit + codeSize <= data.length * 8) {
    let code = 0;
    for (let i = 0; i < codeSize; i++, bit++) {
      code |= ((data[bit >> 3] >> (bit & 7)) & 1) << i;
    }
    if (code === clear) {
      reset();
      continue;
    }
    if (code === clear + 1) {
      return out;
    }
    const entry = table[code] ?? [...table[previous], table[previous][0]];
    out.push(...entry);
    if (previous !== undefined && table.length < 4096) {
      table.push([...table[previous], entry[0]]);
    }
    if (table.length === 1 << codeSize && codeSize < 12) {
      codeSize++;
    }
    previous = code;
  }
  throw new Error("LZW data has no end code");
}

// Each frame's own pixels as RGBA (transparent index alpha 0), without compositing.
function parseGif(bytes) {
  let at = 0;
  const u8 = () => bytes[at++];
  const u16 = () => bytes[at++] | (bytes[at++] << 8);
  const table = (flags) => {
    const colours = [];
    for (let i = 0; i < 2 << (flags & 7); i++) {
      colours.push([u8(), u8(), u8()]);
    }
    return colours;
  };
  const blocks = () => {
    const parts = [];
    for (let size = u8(); size; size = u8()) {
      parts.push(...bytes.subarray(at, (at += size)));
    }
    return Uint8Array.from(parts);
  };
  assert.equal(new TextDecoder().decode(bytes.subarray(0, 6)), "GIF89a");
  at = 6;
  const gif = { width: u16(), height: u16(), loop: undefined, frames: [] };
  const flags = u8();
  at += 2;
  const global = flags & 0x80 ? table(flags) : undefined;
  let control;
  for (;;) {
    const kind = u8();
    if (kind === 0x3b) {
      return { ...gif, trailing: bytes.length - at };
    }
    if (kind === 0x21) {
      const label = u8();
      const data = blocks();
      if (label === 0xf9) {
        control = {
          disposal: (data[0] >> 2) & 7,
          duration: (data[1] | (data[2] << 8)) * 10,
          transparency: data[0] & 1 ? data[3] : undefined,
        };
      } else if (label === 0xff) {
        assert.equal(new TextDecoder().decode(data.subarray(0, 11)), "NETSCAPE2.0");
        gif.loop = data[12] | (data[13] << 8);
      }
      continue;
    }
    assert.equal(kind, 0x2c);
    const [x, y, width, height] = [u16(), u16(), u16(), u16()];
    assert.deepEqual([x, y, width, height], [0, 0, gif.width, gif.height]);
    const local = u8();
    const colours = local & 0x80 ? table(local) : global;
    const indices = lzwDecode(u8(), blocks());
    assert.equal(indices.length, width * height);
    const data = new Uint8Array(width * height * 4);
    indices.forEach((index, i) =>
      data.set([...colours[index], index === control?.transparency ? 0 : 255], i * 4),
    );
    gif.frames.push({ control, local: Boolean(local & 0x80), image: { width, height, data } });
    control = undefined;
  }
}

function merged(durations, frames) {
  const kept = [];
  frames.forEach((frame, i) => {
    const last = kept.at(-1);
    if (last && Buffer.from(last.image.data).equals(Buffer.from(frame.data))) {
      last.duration += durations[i];
    } else {
      kept.push({ image: frame, duration: durations[i] });
    }
  });
  return kept;
}

for (const [name, { frames, options, pillow }] of Object.entries(reference.gif)) {
  test(`GIF ${name} holds every distinct frame whole with Pillow's timing and loops indefinitely`, () => {
    const { duration } = options;
    const inputs = frames.map(image);
    const durations = typeof duration === "number" ? inputs.map(() => duration) : duration;
    const gif = parseGif(encodeGif({ durations, loop: 0 }, inputs));
    assert.equal(gif.trailing, 0);
    assert.deepEqual([gif.width, gif.height], pillow.size);
    assert.equal(gif.loop, 0);
    const kept = merged(durations, inputs);
    assert.equal(gif.frames.length, pillow.frames.length);
    gif.frames.forEach((frame, i) => {
      assert.deepEqual(frame.image, kept[i].image);
      assert.equal(frame.control?.duration ?? null, pillow.frames[i].duration);
      assert.equal(frame.control?.disposal ?? 0, 0);
    });
  });
}

test("GIF frames beyond 256 colours together use local colour tables", () => {
  const { frames, options } = reference.gif.noise;
  const gif = parseGif(encodeGif({ durations: options.duration, loop: 0 }, frames.map(image)));
  assert.deepEqual(
    gif.frames.map((frame) => frame.local),
    [true, true],
  );
  const small = parseGif(
    encodeGif(
      { durations: reference.gif.pigeon.frames.map(() => 10), loop: 0 },
      reference.gif.pigeon.frames.map(image),
    ),
  );
  assert.ok(small.frames.every((frame) => !frame.local));
});

test("GIF rejects input it cannot encode exactly", () => {
  const pixel = (...rgba) => ({ width: 1, height: 1, data: Uint8Array.from(rgba) });
  const two = (a, b) => ({ width: 2, height: 1, data: Uint8Array.from([...a, ...b]) });
  const noise = image(reference.gif.noise.frames[0]);
  const cases = [
    [{ durations: [10], loop: 0 }, [pixel(1, 2, 3, 128)], "Frame 0 pixel 0 alpha must be 0 or 255"],
    [
      { durations: [10], loop: 0 },
      [two([0, 0, 0, 0], [1, 1, 1, 0])],
      "Frame 0 must have at most one fully transparent RGBA value",
    ],
    [
      { durations: [10, 10], loop: 0 },
      [noise, pixel(1, 1, 1, 255)],
      `Frame 1 must be ${noise.width}x${noise.height}`,
    ],
    [
      { durations: [10], loop: 0 },
      [pixel(1, 1, 1, 255), pixel(2, 2, 2, 255)],
      "Durations must have 2 values, one per frame",
    ],
    [{ durations: [10], loop: 0 }, [], "Frames must not be empty"],
  ];
  for (const [options, frames, message] of cases) {
    assert.throws(() => encodeGif(options, frames), { name: "RangeError", message });
  }
  const many = { width: 257, height: 1, data: new Uint8Array(257 * 4) };
  for (let i = 0; i < 257; i++) {
    many.data.set([i & 0xff, i >> 8, 0, 255], i * 4);
  }
  assert.throws(() => encodeGif({ durations: [10], loop: 0 }, [many]), {
    name: "RangeError",
    message: "Frame 0 must have at most 256 colours",
  });
});

test("ICO favicon and large sets hold each supplied size as an exact PNG entry", () => {
  for (const [name, { images, pillow }] of Object.entries(reference.ico)) {
    const inputs = images.map(image);
    const bytes = encodeIco(inputs);
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    assert.deepEqual(
      [view.getUint16(0, true), view.getUint16(2, true), view.getUint16(4, true)],
      [0, 1, inputs.length],
      `${name} header`,
    );
    pillow.forEach((expected, i) => {
      const at = 6 + 16 * i;
      const size = view.getUint32(at + 8, true);
      const offset = view.getUint32(at + 12, true);
      const header = [
        bytes[at] || 256,
        bytes[at + 1] || 256,
        view.getUint16(at + 4, true),
        view.getUint16(at + 6, true),
      ];
      assert.deepEqual(header, [...expected.size, 1, 32], `${name} entry ${i} directory`);
      assert.deepEqual(
        decodePng(bytes.subarray(offset, offset + size)),
        image(expected.image),
        `${name} entry ${i} image`,
      );
    });
  }
  assert.deepEqual(Object.keys(reference.ico).sort(), ["favicon", "large"]);
});

test("ICO rejects duplicate and oversized entries", () => {
  const blank = (side) => ({ width: side, height: side, data: new Uint8Array(side * side * 4) });
  assert.throws(() => encodeIco([blank(16), blank(16)]), {
    name: "RangeError",
    message: "Image size 16x16 must be unique",
  });
  assert.throws(() => encodeIco([blank(257)]), {
    name: "RangeError",
    message: "Image dimensions must be integers in 1..256",
  });
  assert.throws(() => encodeIco([]), { name: "RangeError", message: "Images must not be empty" });
});
