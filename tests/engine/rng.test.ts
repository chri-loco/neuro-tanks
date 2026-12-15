import { describe, expect, it } from 'vitest';

import { Rng } from '../../src/engine/rng.ts';

/**
 * Draw `n` uint32 values.
 *
 * @param rng - Generator to advance.
 * @param n - Number of draws.
 * @returns The drawn values in order.
 */
function draws(rng: Rng, n: number): number[] {
  return Array.from({ length: n }, () => rng.nextUint32());
}

describe('Rng', () => {
  it('is deterministic for a seed', () => {
    expect(draws(new Rng(42), 8)).toEqual(draws(new Rng(42), 8));
  });

  it('pins the sequence so every platform and engine must agree', () => {
    // Golden values: if this fails, the generator changed and every saved replay is invalid.
    expect(draws(new Rng(1), 4)).toMatchInlineSnapshot(`
      [
        1828152527,
        3394835397,
        2967886022,
        2251045104,
      ]
    `);
  });

  it('separates close seeds immediately', () => {
    expect(new Rng(1).nextUint32()).not.toBe(new Rng(2).nextUint32());
  });

  it('uses only the low 32 bits of the seed', () => {
    expect(draws(new Rng(2 ** 32 + 7), 4)).toEqual(draws(new Rng(7), 4));
  });

  it('resumes exactly from a saved state', () => {
    const rng = new Rng(9);
    draws(rng, 5);
    const resumed = Rng.fromState(rng.state());
    expect(draws(resumed, 6)).toEqual(draws(rng, 6));
  });

  it('returns uint32 values', () => {
    for (const value of draws(new Rng(3), 1000)) {
      expect(Number.isInteger(value)).toBe(true);
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(2 ** 32);
    }
  });

  it('draws floats in [0, 1) with a mean near 0.5', () => {
    const rng = new Rng(5);
    let sum = 0;
    for (let i = 0; i < 10000; i++) {
      const x = rng.nextFloat();
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(1);
      sum += x;
    }
    expect(sum / 10000).toBeCloseTo(0.5, 1);
  });

  it('draws ranges within bounds', () => {
    const rng = new Rng(6);
    for (let i = 0; i < 1000; i++) {
      const x = rng.nextRange(-3, 2);
      expect(x).toBeGreaterThanOrEqual(-3);
      expect(x).toBeLessThan(2);
    }
  });

  it('draws every integer index in [0, n)', () => {
    const rng = new Rng(8);
    const seen = new Set<number>();
    for (let i = 0; i < 1000; i++) {
      seen.add(rng.nextInt(6));
    }
    expect([...seen].sort()).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it.each([0, -1, 2.5, Number.NaN])('rejects nextInt(%s)', (n) => {
    expect(() => new Rng(1).nextInt(n)).toThrow(RangeError);
  });
});
