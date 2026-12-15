import { describe, expect, it } from 'vitest';

import { activate, layerSizes, Mlp, neuronSpans, parameterCount } from '../../src/ai/mlp.ts';
import type { MlpShape } from '../../src/ai/mlp.ts';

/** 2 inputs → 2 hidden → 1 output. */
const SMALL: MlpShape = { inputs: 2, hidden: [2], outputs: 1 };

describe('activate', () => {
  it('is odd, saturates at ±1 beyond ±3 and stays close to tanh in between', () => {
    expect(activate(0)).toBe(0);
    expect(activate(3)).toBe(1);
    expect(activate(10)).toBe(1);
    expect(activate(-3)).toBe(-1);
    expect(activate(-10)).toBe(-1);
    for (const x of [-2.5, -1, -0.3, 0.3, 1, 2.5]) {
      expect(activate(-x)).toBeCloseTo(-activate(x), 12);
      expect(Math.abs(activate(x) - Math.tanh(x))).toBeLessThan(0.03);
    }
    expect(activate(2.999)).toBeCloseTo(1, 2);
  });
});

describe('shape helpers', () => {
  it('lists layer sizes and counts biases and weights', () => {
    expect(layerSizes({ inputs: 32, hidden: [16, 8], outputs: 5 })).toEqual([32, 16, 8, 5]);
    expect(parameterCount(SMALL)).toBe(2 * 3 + 1 * 3);
    expect(parameterCount({ inputs: 32, hidden: [16], outputs: 5 })).toBe(16 * 33 + 5 * 17);
  });

  it('gives one contiguous span per neuron covering every parameter', () => {
    const spans = neuronSpans(SMALL);
    expect(spans).toEqual([
      [0, 3],
      [3, 3],
      [6, 3],
    ]);
    const shape = { inputs: 5, hidden: [4, 3], outputs: 2 };
    const all = neuronSpans(shape);
    expect(all).toHaveLength(4 + 3 + 2);
    expect(all.reduce((sum, [, width]) => sum + width, 0)).toBe(parameterCount(shape));
  });
});

describe('Mlp', () => {
  it('computes bias + weighted sum per neuron, layer by layer', () => {
    // Hidden: h0 = act(0.5 + 1·x0 + 0·x1), h1 = act(0 + 0·x0 − 1·x1); out = act(0 + 1·h0 + 1·h1).
    const weights = Float64Array.from([0.5, 1, 0, 0, 0, -1, 0, 1, 1]);
    const mlp = new Mlp(SMALL, weights);
    const out = mlp.forward([0.2, 0.4]);
    const h0 = activate(0.7);
    const h1 = activate(-0.4);
    expect(out).toHaveLength(1);
    expect(out[0]).toBeCloseTo(activate(h0 + h1), 12);
  });

  it('reuses its buffers and is deterministic', () => {
    const mlp = new Mlp(SMALL, Float64Array.from([1, 1, 1, 1, 1, 1, 1, 1, 1]));
    const first = mlp.forward([0.1, 0.2]);
    const value = first[0];
    const second = mlp.forward([0.1, 0.2]);
    expect(second).toBe(first);
    expect(second[0]).toBe(value);
  });

  it('refuses weights that do not fit the shape', () => {
    expect(() => new Mlp(SMALL, new Float64Array(8))).toThrow(RangeError);
  });
});
