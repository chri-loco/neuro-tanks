/**
 * Seeded pseudo-random number generator for the deterministic engine.
 *
 * @remarks
 * sfc32 (Small Fast Counter, 128-bit state) seeded through splitmix32. It uses only 32-bit integer
 * operations (`Math.imul`, shifts, `>>> 0`), so the sequence is bit-identical in every JavaScript
 * engine: Node in training, any browser in the game. The state is four unsigned 32-bit words and
 * can be saved and restored, which is what makes a match replayable from its seed.
 *
 * @packageDocumentation
 */

/** Serializable generator state: four unsigned 32-bit words. */
export type RngState = readonly [number, number, number, number];

/** 2^32 as a float, to map a uint32 into [0, 1). */
const UINT32_RANGE = 4294967296;

/** Outputs discarded after seeding so that close seeds diverge immediately. */
const WARMUP_ROUNDS = 12;

/**
 * One splitmix32 step, used only to spread a 32-bit seed over the 128-bit sfc32 state.
 *
 * @param x - Current splitmix32 counter.
 * @returns The next counter and its mixed output, both unsigned 32-bit.
 */
function splitmix32(x: number): { next: number; out: number } {
  const next = (x + 0x9e3779b9) >>> 0;
  let z = next;
  z = Math.imul(z ^ (z >>> 16), 0x85ebca6b) >>> 0;
  z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35) >>> 0;
  return { next, out: (z ^ (z >>> 16)) >>> 0 };
}

/** Seeded sfc32 generator; every method advances the state deterministically. */
export class Rng {
  /** First state word. */
  private a: number;
  /** Second state word. */
  private b: number;
  /** Third state word. */
  private c: number;
  /** Counter word, incremented on every draw. */
  private d: number;

  /**
   * Seed a new generator.
   *
   * @param seed - Any number; only its low 32 bits are used.
   */
  constructor(seed: number) {
    let step = splitmix32(seed >>> 0);
    this.a = step.out;
    step = splitmix32(step.next);
    this.b = step.out;
    step = splitmix32(step.next);
    this.c = step.out;
    step = splitmix32(step.next);
    this.d = step.out;
    for (let i = 0; i < WARMUP_ROUNDS; i++) {
      this.nextUint32();
    }
  }

  /**
   * Rebuild a generator from a saved state.
   *
   * @param state - Four unsigned 32-bit words from {@link Rng.state}.
   * @returns A generator that continues exactly where the saved one stopped.
   */
  static fromState(state: RngState): Rng {
    const rng = new Rng(0);
    [rng.a, rng.b, rng.c, rng.d] = state.map((word) => word >>> 0) as unknown as RngState;
    return rng;
  }

  /**
   * Snapshot the internal state.
   *
   * @returns The four state words; feeding them to {@link Rng.fromState} resumes the sequence.
   */
  state(): RngState {
    return [this.a, this.b, this.c, this.d];
  }

  /**
   * Draw an unsigned 32-bit integer.
   *
   * @returns An integer in [0, 2^32).
   */
  nextUint32(): number {
    const t = (((this.a + this.b) >>> 0) + this.d) >>> 0;
    this.d = (this.d + 1) >>> 0;
    this.a = (this.b ^ (this.b >>> 9)) >>> 0;
    this.b = (this.c + (this.c << 3)) >>> 0;
    this.c = ((this.c << 21) | (this.c >>> 11)) >>> 0;
    this.c = (this.c + t) >>> 0;
    return t;
  }

  /**
   * Draw a float with 32 random bits.
   *
   * @returns A number in [0, 1).
   */
  nextFloat(): number {
    return this.nextUint32() / UINT32_RANGE;
  }

  /**
   * Draw a float in a half-open interval.
   *
   * @param min - Inclusive lower bound.
   * @param max - Exclusive upper bound.
   * @returns A number in [min, max).
   */
  nextRange(min: number, max: number): number {
    return min + (max - min) * this.nextFloat();
  }

  /**
   * Draw an integer index.
   *
   * @param n - Number of possible values; a positive integer.
   * @returns An integer in [0, n).
   * @throws RangeError if `n` is not a positive integer.
   */
  nextInt(n: number): number {
    if (!Number.isInteger(n) || n <= 0) {
      throw new RangeError(`nextInt needs a positive integer, got ${n}`);
    }
    return Math.floor(this.nextFloat() * n);
  }
}
