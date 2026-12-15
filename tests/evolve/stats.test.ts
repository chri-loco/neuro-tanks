import { describe, expect, it } from 'vitest';

import { mean, standardDeviation, wilson, Z95 } from '../../src/evolve/stats.ts';

describe('wilson', () => {
  it('matches reference values', () => {
    // 8/10 → [0.4902, 0.9433]; 0/20 → [0, 0.1611]; 50/100 → [0.4038, 0.5962].
    const a = wilson(8, 10);
    expect(a.rate).toBe(0.8);
    expect(a.low).toBeCloseTo(0.4902, 4);
    expect(a.high).toBeCloseTo(0.9433, 4);
    const b = wilson(0, 20);
    expect(b.low).toBe(0);
    expect(b.high).toBeCloseTo(0.1611, 4);
    const c = wilson(50, 100);
    expect(c.low).toBeCloseTo(0.4038, 4);
    expect(c.high).toBeCloseTo(0.5962, 4);
    expect(wilson(20, 20).high).toBe(1);
    expect(Z95).toBeCloseTo(1.96, 2);
  });

  it('narrows with more trials and widens with a larger z', () => {
    const few = wilson(5, 10);
    const many = wilson(500, 1000);
    expect(many.high - many.low).toBeLessThan(few.high - few.low);
    expect(wilson(5, 10, 3).high - wilson(5, 10, 3).low).toBeGreaterThan(few.high - few.low);
  });

  it('gives [0, 1] with no trials and refuses inconsistent counts', () => {
    expect(wilson(0, 0)).toEqual({ successes: 0, trials: 0, rate: 0, low: 0, high: 1 });
    expect(() => wilson(3, 2)).toThrow(RangeError);
    expect(() => wilson(-1, 2)).toThrow(RangeError);
    expect(() => wilson(1.5, 2)).toThrow(RangeError);
    expect(() => wilson(1, 2.5)).toThrow(RangeError);
  });
});

describe('mean and standard deviation', () => {
  it('compute the sample statistics', () => {
    expect(mean([1, 2, 3, 6])).toBe(3);
    expect(standardDeviation([2, 4, 4, 4, 5, 5, 7, 9])).toBeCloseTo(2.138, 3);
    expect(standardDeviation([5])).toBe(0);
    expect(standardDeviation([])).toBe(0);
  });
});
