import { describe, expect, it } from 'vitest';

import { buildPalette, changedBox, encodeGif, indexFrame, lzw } from '../../scripts/gif-encoder.ts';
import type { RgbaFrame } from '../../scripts/gif-encoder.ts';

/**
 * Decode GIF LZW data with a minimum code size of 8 bits (the reference for the encoder).
 *
 * @param bytes - Compressed bytes.
 * @returns The palette indices.
 */
function unlzw(bytes: readonly number[]): number[] {
  const clear = 256;
  const end = 257;
  let size = 9;
  let dict: number[][] = [];
  /** Reset the table to the single-byte codes. */
  const reset = (): void => {
    dict = Array.from({ length: 258 }, (_, i) => [i]);
    size = 9;
  };
  reset();
  const out: number[] = [];
  let bitPos = 0;
  let previous: number[] | null = null;
  for (;;) {
    let code = 0;
    for (let b = 0; b < size; b++) {
      const byte = bytes[(bitPos + b) >> 3] ?? 0;
      code |= ((byte >> ((bitPos + b) & 7)) & 1) << b;
    }
    bitPos += size;
    if (code === clear) {
      reset();
      previous = null;
      continue;
    }
    if (code === end) {
      return out;
    }
    let entry = dict[code];
    if (entry === undefined) {
      if (previous === null) {
        throw new Error(`bad code ${String(code)}`);
      }
      entry = [...previous, previous[0] as number];
    }
    out.push(...entry);
    if (previous !== null && dict.length < 4096) {
      dict.push([...previous, entry[0] as number]);
    }
    if (dict.length === 1 << size && size < 12) {
      size += 1;
    }
    previous = entry;
  }
}

/** One decoded image of a GIF. */
interface DecodedImage {
  /** Delay in hundredths of a second. */
  delay: number;
  /** Position and size. */
  box: { left: number; top: number; width: number; height: number };
  /** Palette indices of the box. */
  indices: number[];
}

/**
 * Decode the parts of a GIF the encoder writes.
 *
 * @param gif - The file.
 * @returns Size, palette, loop flag and images.
 */
function decodeGif(gif: Uint8Array): {
  width: number;
  height: number;
  palette: number[][];
  loops: boolean;
  images: DecodedImage[];
} {
  const at = (i: number): number => gif[i] as number;
  const word = (i: number): number => at(i) | (at(i + 1) << 8);
  expect(new TextDecoder().decode(gif.subarray(0, 6))).toBe('GIF89a');
  const width = word(6);
  const height = word(8);
  expect(at(10)).toBe(0xf7);
  const palette = Array.from({ length: 256 }, (_, c) => [
    at(13 + c * 3),
    at(14 + c * 3),
    at(15 + c * 3),
  ]);
  let i = 13 + 768;
  let loops = false;
  let delay = 0;
  const images: DecodedImage[] = [];
  for (;;) {
    const kind = at(i);
    if (kind === 0x3b) {
      return { width, height, palette, loops, images };
    }
    if (kind === 0x21 && at(i + 1) === 0xff) {
      loops = new TextDecoder().decode(gif.subarray(i + 3, i + 14)) === 'NETSCAPE2.0';
      i += 3 + 11 + 5;
    } else if (kind === 0x21 && at(i + 1) === 0xf9) {
      expect(at(i + 3)).toBe(0x04);
      delay = word(i + 4);
      i += 8;
    } else {
      expect(kind).toBe(0x2c);
      const box = { left: word(i + 1), top: word(i + 3), width: word(i + 5), height: word(i + 7) };
      expect(at(i + 10)).toBe(8);
      i += 11;
      const data: number[] = [];
      while (at(i) !== 0) {
        data.push(...gif.subarray(i + 1, i + 1 + at(i)));
        i += 1 + at(i);
      }
      i += 1;
      images.push({ delay, box, indices: unlzw(data) });
    }
  }
}

/**
 * A frame filled with one colour, with optional coloured pixels.
 *
 * @param width - Width.
 * @param height - Height.
 * @param fill - Background RGB.
 * @param dots - `[x, y, [r, g, b]]` pixels.
 * @returns The frame.
 */
function frame(
  width: number,
  height: number,
  fill: readonly number[],
  dots: readonly (readonly [number, number, readonly number[]])[] = [],
): RgbaFrame {
  const data = new Uint8Array(width * height * 4);
  for (let p = 0; p < width * height; p++) {
    data.set([...fill, 255], p * 4);
  }
  for (const [x, y, rgb] of dots) {
    data.set([...rgb, 255], (y * width + x) * 4);
  }
  return { width, height, data };
}

describe('buildPalette', () => {
  it('averages buckets and puts the most common first', () => {
    const palette = buildPalette([
      frame(4, 1, [10, 20, 30], [[3, 0, [200, 0, 0]]]),
      frame(2, 1, [14, 22, 30]),
    ]);
    expect(palette).toEqual([
      [12, 21, 30],
      [200, 0, 0],
    ]);
  });

  it('keeps at most 256 colours, and one when there is no pixel', () => {
    const many = frame(32, 32, [0, 0, 0]);
    for (let p = 0; p < 1024; p++) {
      many.data.set([(p % 32) * 8, Math.floor(p / 32) * 8, 0, 255], p * 4);
    }
    expect(buildPalette([many])).toHaveLength(256);
    expect(buildPalette([{ width: 0, height: 0, data: new Uint8Array(0) }])).toEqual([[0, 0, 0]]);
  });
});

describe('indexFrame', () => {
  it('maps each pixel to the nearest colour, caching per bucket', () => {
    const cache = new Map<number, number>();
    const palette = [
      [0, 0, 0],
      [250, 250, 250],
    ];
    const indices = indexFrame(
      frame(3, 1, [10, 10, 10], [[1, 0, [240, 230, 255]]]),
      palette,
      cache,
    );
    expect([...indices]).toEqual([0, 1, 0]);
    expect(cache.size).toBe(2);
    expect([...indexFrame(frame(1, 1, [9, 9, 9]), palette)]).toEqual([0]);
  });
});

describe('lzw', () => {
  it('round-trips short, repetitive and table-filling inputs', () => {
    let state = 7;
    const noisy = Uint8Array.from({ length: 30_000 }, () => {
      state = (state * 1103515245 + 12345) >>> 0;
      return state >>> 24;
    });
    const inputs = [
      new Uint8Array(0),
      Uint8Array.of(5),
      // 8 codes of 9 bits: the data ends on a byte boundary.
      Uint8Array.of(0, 1, 2, 3, 4, 5),
      Uint8Array.from({ length: 5000 }, (_, i) => (i % 7 === 0 ? 3 : 1)),
      noisy,
    ];
    for (const input of inputs) {
      expect(unlzw(lzw(input))).toEqual([...input]);
    }
  });
});

describe('changedBox', () => {
  it('bounds the changed pixels, or says nothing changed', () => {
    const a = Uint8Array.of(0, 0, 0, 0, 0, 0, 0, 0, 0);
    expect(changedBox(a, a, 3)).toBeNull();
    const b = Uint8Array.of(0, 0, 0, 0, 0, 1, 0, 1, 0);
    expect(changedBox(a, b, 3)).toEqual({ left: 1, top: 1, width: 2, height: 2 });
  });
});

describe('encodeGif', () => {
  it('writes a looping GIF that decodes to the same frames, changed boxes only', () => {
    const red = [220, 30, 30];
    const one = frame(6, 4, [10, 20, 40]);
    const two = frame(6, 4, [10, 20, 40], [[4, 2, red]]);
    const gif = encodeGif([one, one, two, two], 5);
    const decoded = decodeGif(gif);
    expect([decoded.width, decoded.height, decoded.loops]).toEqual([6, 4, true]);
    expect(decoded.images.map((image) => [image.delay, image.box])).toEqual([
      [10, { left: 0, top: 0, width: 6, height: 4 }],
      [10, { left: 4, top: 2, width: 1, height: 1 }],
    ]);
    const [first, second] = decoded.images;
    expect(decoded.palette[first?.indices[0] ?? -1]).toEqual([10, 20, 40]);
    expect(first?.indices).toHaveLength(24);
    expect(decoded.palette[second?.indices[0] ?? -1]).toEqual(red);
    expect(gif.at(-1)).toBe(0x3b);
  });

  it('refuses no frames and frames of different sizes', () => {
    expect(() => encodeGif([], 5)).toThrow(RangeError);
    expect(() => encodeGif([frame(2, 2, [0, 0, 0]), frame(3, 2, [0, 0, 0])], 5)).toThrow(
      'same size',
    );
  });
});
