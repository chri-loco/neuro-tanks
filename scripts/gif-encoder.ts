/**
 * A small animated-GIF encoder: shared palette, LZW, and only the changed part of each frame.
 *
 * @remarks
 * Written for `scripts/gif.ts`, so the README animation needs no image library.
 *
 * - **Palette** ({@link buildPalette}): every pixel of every frame is counted in a 15-bit bucket
 *   (5 bits per channel); the 256 most common buckets, averaged, become one global palette. The
 *   game draws flat procedural shapes, so a few hundred colours cover it.
 * - **Indexing** ({@link indexFrame}): each pixel takes the nearest palette colour, cached per
 *   bucket.
 * - **Frames**: after the first, a frame stores only the bounding box of the pixels that changed
 *   since the previous one, drawn over it (disposal "do not dispose"); a frame with no change
 *   only lengthens the previous frame's delay.
 * - **LZW** ({@link lzw}): GIF's variable-length codes, from 9 to 12 bits, with a clear code when
 *   the table is full.
 *
 * @packageDocumentation
 */

/** An RGBA frame, as `getImageData` gives it. */
export interface RgbaFrame {
  /** Width in pixels. */
  readonly width: number;
  /** Height in pixels. */
  readonly height: number;
  /** `width × height × 4` bytes, row by row. */
  readonly data: Uint8Array;
}

/** Bits per channel kept when counting colours. */
const BUCKET_BITS = 5;

/** Largest LZW code. */
const MAX_CODE = 4095;

/**
 * The 15-bit bucket of a colour.
 *
 * @param r - Red.
 * @param g - Green.
 * @param b - Blue.
 * @returns The bucket key.
 */
function bucket(r: number, g: number, b: number): number {
  const shift = 8 - BUCKET_BITS;
  return ((r >> shift) << (2 * BUCKET_BITS)) | ((g >> shift) << BUCKET_BITS) | (b >> shift);
}

/**
 * A palette of at most 256 colours for a set of frames.
 *
 * @param frames - The frames.
 * @returns `[r, g, b]` triplets, most common first (at least one colour).
 */
export function buildPalette(frames: readonly RgbaFrame[]): number[][] {
  const count = new Map<number, [number, number, number, number]>();
  for (const frame of frames) {
    const { data } = frame;
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i] as number;
      const g = data[i + 1] as number;
      const b = data[i + 2] as number;
      const key = bucket(r, g, b);
      const entry = count.get(key);
      if (entry === undefined) {
        count.set(key, [1, r, g, b]);
      } else {
        entry[0] += 1;
        entry[1] += r;
        entry[2] += g;
        entry[3] += b;
      }
    }
  }
  const palette = [...count.values()]
    .sort((a, b) => b[0] - a[0])
    .slice(0, 256)
    .map(([n, r, g, b]) => [Math.round(r / n), Math.round(g / n), Math.round(b / n)]);
  return palette.length > 0 ? palette : [[0, 0, 0]];
}

/**
 * Map a frame onto a palette, nearest colour per pixel.
 *
 * @param frame - The frame.
 * @param palette - The palette.
 * @param cache - Bucket → index cache shared between frames of the same palette.
 * @returns One palette index per pixel.
 */
export function indexFrame(
  frame: RgbaFrame,
  palette: readonly (readonly number[])[],
  cache = new Map<number, number>(),
): Uint8Array {
  const out = new Uint8Array(frame.width * frame.height);
  const { data } = frame;
  for (let p = 0; p < out.length; p++) {
    const r = data[p * 4] as number;
    const g = data[p * 4 + 1] as number;
    const b = data[p * 4 + 2] as number;
    const key = bucket(r, g, b);
    let index = cache.get(key);
    if (index === undefined) {
      let best = Infinity;
      index = 0;
      for (let c = 0; c < palette.length; c++) {
        const colour = palette[c] as readonly number[];
        const dr = (colour[0] as number) - r;
        const dg = (colour[1] as number) - g;
        const db = (colour[2] as number) - b;
        const distance = dr * dr + dg * dg + db * db;
        if (distance < best) {
          best = distance;
          index = c;
        }
      }
      cache.set(key, index);
    }
    out[p] = index;
  }
  return out;
}

/** Packs variable-length codes into bytes, least significant bit first. */
class BitWriter {
  /** Bytes written so far. */
  readonly bytes: number[] = [];
  /** Bits not yet flushed. */
  private buffer = 0;
  /** How many bits the buffer holds. */
  private bits = 0;

  /**
   * Append a code.
   *
   * @param code - The code.
   * @param size - Its width in bits.
   */
  write(code: number, size: number): void {
    this.buffer |= code << this.bits;
    this.bits += size;
    while (this.bits >= 8) {
      this.bytes.push(this.buffer & 0xff);
      this.buffer >>= 8;
      this.bits -= 8;
    }
  }

  /** Flush the last partial byte. */
  finish(): void {
    if (this.bits > 0) {
      this.bytes.push(this.buffer & 0xff);
      this.buffer = 0;
      this.bits = 0;
    }
  }
}

/**
 * LZW-compress palette indices as GIF does, with a minimum code size of 8 bits.
 *
 * @param indices - Palette indices (0–255).
 * @returns The compressed bytes, not yet split into sub-blocks.
 */
export function lzw(indices: Uint8Array): number[] {
  const clear = 256;
  const end = 257;
  const writer = new BitWriter();
  let table = new Map<number, number>();
  let next = end + 1;
  let size = 9;
  writer.write(clear, size);
  let prefix = indices.length > 0 ? (indices[0] as number) : -1;
  for (let i = 1; i < indices.length; i++) {
    const k = indices[i] as number;
    const key = prefix * 256 + k;
    const found = table.get(key);
    if (found !== undefined) {
      prefix = found;
      continue;
    }
    writer.write(prefix, size);
    if (next <= MAX_CODE) {
      table.set(key, next);
      if (next === 1 << size && size < 12) {
        size += 1;
      }
      next += 1;
    } else {
      writer.write(clear, size);
      table = new Map();
      next = end + 1;
      size = 9;
    }
    prefix = k;
  }
  if (prefix >= 0) {
    writer.write(prefix, size);
  }
  writer.write(end, size);
  writer.finish();
  return writer.bytes;
}

/**
 * The bounding box of the pixels that differ between two indexed frames.
 *
 * @param previous - Indices of the previous frame.
 * @param current - Indices of this frame.
 * @param width - Frame width.
 * @returns The box, or `null` when nothing changed.
 */
export function changedBox(
  previous: Uint8Array,
  current: Uint8Array,
  width: number,
): { left: number; top: number; width: number; height: number } | null {
  let left = width;
  let right = -1;
  let top = -1;
  let bottom = -1;
  for (let p = 0; p < current.length; p++) {
    if (previous[p] !== current[p]) {
      const x = p % width;
      const y = Math.floor(p / width);
      left = Math.min(left, x);
      right = Math.max(right, x);
      if (top < 0) {
        top = y;
      }
      bottom = y;
    }
  }
  return right < 0 ? null : { left, top, width: right - left + 1, height: bottom - top + 1 };
}

/**
 * The bytes of an ASCII text.
 *
 * @param text - ASCII text.
 * @returns Its bytes.
 */
function ascii(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

/**
 * Write a 16-bit little-endian value.
 *
 * @param out - Byte list.
 * @param value - The value.
 */
function word(out: number[], value: number): void {
  out.push(value & 0xff, (value >> 8) & 0xff);
}

/**
 * Encode frames as a looping animated GIF.
 *
 * @param frames - Frames of the same size (at least one).
 * @param delay - Delay of each frame in hundredths of a second.
 * @returns The GIF file.
 * @throws RangeError if there is no frame or the frames differ in size.
 */
export function encodeGif(frames: readonly RgbaFrame[], delay: number): Uint8Array {
  const first = frames[0];
  if (first === undefined) {
    throw new RangeError('a GIF needs at least one frame');
  }
  const { width, height } = first;
  if (frames.some((frame) => frame.width !== width || frame.height !== height)) {
    throw new RangeError('every frame must have the same size');
  }
  const palette = buildPalette(frames);
  const cache = new Map<number, number>();
  const out: number[] = [...ascii('GIF89a')];
  word(out, width);
  word(out, height);
  out.push(0xf7, 0, 0); // global table of 256 colours, 8 bits per channel
  for (let c = 0; c < 256; c++) {
    const colour = palette[c] ?? [0, 0, 0];
    out.push(colour[0] as number, colour[1] as number, colour[2] as number);
  }
  // Loop forever (application extension NETSCAPE2.0).
  out.push(0x21, 0xff, 0x0b, ...ascii('NETSCAPE2.0'), 3, 1, 0, 0, 0);

  const images: {
    indices: Uint8Array;
    box: { left: number; top: number; width: number; height: number };
    delay: number;
  }[] = [];
  let previous: Uint8Array | null = null;
  for (const frame of frames) {
    const indices = indexFrame(frame, palette, cache);
    const box =
      previous === null ? { left: 0, top: 0, width, height } : changedBox(previous, indices, width);
    if (box === null) {
      // Only a later frame can be unchanged, so an image is already there.
      (images.at(-1) as { delay: number }).delay += delay;
    } else {
      images.push({ indices, box, delay });
    }
    previous = indices;
  }

  for (const image of images) {
    const { box } = image;
    // Graphic control extension: disposal 1 (keep), the delay, no transparency.
    out.push(0x21, 0xf9, 4, 0x04);
    word(out, image.delay);
    out.push(0, 0);
    // Image descriptor, no local table.
    out.push(0x2c);
    word(out, box.left);
    word(out, box.top);
    word(out, box.width);
    word(out, box.height);
    out.push(0);
    const sub = new Uint8Array(box.width * box.height);
    for (let y = 0; y < box.height; y++) {
      const from = (box.top + y) * width + box.left;
      sub.set(image.indices.subarray(from, from + box.width), y * box.width);
    }
    const data = lzw(sub);
    out.push(8);
    for (let i = 0; i < data.length; i += 255) {
      const block = data.slice(i, i + 255);
      out.push(block.length, ...block);
    }
    out.push(0);
  }
  out.push(0x3b);
  return Uint8Array.from(out);
}
