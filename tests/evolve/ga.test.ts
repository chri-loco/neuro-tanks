import { describe, expect, it } from 'vitest';

import { neuronSpans } from '../../src/ai/mlp.ts';
import { Rng } from '../../src/engine/rng.ts';
import {
  crossover,
  DEFAULT_GA,
  gaussian,
  mutate,
  nextGeneration,
  rank,
  tournament,
} from '../../src/evolve/ga.ts';

/** 2 → 2 → 1: three neurons of three parameters. */
const SHAPE = { inputs: 2, hidden: [2], outputs: 1 };

describe('gaussian', () => {
  it('has mean ≈ 0 and standard deviation ≈ 1', () => {
    const rng = new Rng(1);
    const samples = Array.from({ length: 20000 }, () => gaussian(rng));
    const mean = samples.reduce((a, b) => a + b, 0) / samples.length;
    const variance = samples.reduce((a, b) => a + (b - mean) * (b - mean), 0) / samples.length;
    expect(Math.abs(mean)).toBeLessThan(0.03);
    expect(Math.abs(Math.sqrt(variance) - 1)).toBeLessThan(0.03);
    expect(samples.every(Number.isFinite)).toBe(true);
  });
});

describe('rank', () => {
  it('sorts best first and keeps index order on ties', () => {
    expect(rank([0.1, 0.5, 0.5, -1])).toEqual([1, 2, 0, 3]);
  });
});

describe('tournament', () => {
  it('returns the fittest of the drawn individuals', () => {
    const fitness = [0, 1, 2, 3, 4, 5, 6, 7];
    const all = new Rng(2);
    // With as many draws as there are individuals the winner is almost always near the top.
    const wins = Array.from({ length: 200 }, () => tournament(fitness, 8, all));
    expect(wins.filter((w) => w >= 5).length).toBeGreaterThan(180);
    // Size 1 is a uniform pick.
    const one = new Rng(3);
    const picks = new Set(Array.from({ length: 200 }, () => tournament(fitness, 1, one)));
    expect(picks.size).toBe(8);
  });

  it('prefers the lower index on equal fitness', () => {
    const rng = new Rng(4);
    const wins = Array.from({ length: 100 }, () => tournament([1, 1], 6, rng));
    expect(wins.filter((w) => w === 0).length).toBeGreaterThan(90);
  });
});

describe('crossover', () => {
  it('copies every neuron whole from one parent or the other', () => {
    const a = new Float64Array(9).fill(1);
    const b = new Float64Array(9).fill(2);
    const spans = neuronSpans(SHAPE);
    const rng = new Rng(5);
    const seen = new Set<string>();
    for (let k = 0; k < 40; k++) {
      const child = crossover(a, b, spans, rng);
      for (const [start, width] of spans) {
        const values = new Set(child.subarray(start, start + width));
        expect(values.size).toBe(1);
      }
      seen.add(Array.from(child).join());
    }
    expect(seen.size).toBeGreaterThan(4);
  });
});

describe('mutate', () => {
  it('changes about rate × length weights by small gaussian steps', () => {
    const weights = new Float64Array(10000);
    mutate(weights, 0.1, 0.1, new Rng(6));
    const changed = Array.from(weights).filter((w) => w !== 0);
    expect(changed.length).toBeGreaterThan(900);
    expect(changed.length).toBeLessThan(1100);
    expect(Math.max(...changed.map(Math.abs))).toBeLessThan(0.6);
  });

  it('changes nothing at rate 0', () => {
    const weights = Float64Array.from([1, 2, 3]);
    mutate(weights, 0, 1, new Rng(7));
    expect(Array.from(weights)).toEqual([1, 2, 3]);
  });
});

describe('nextGeneration', () => {
  it('keeps the elites unchanged, best first, and fills the population', () => {
    const population = [0, 1, 2, 3, 4, 5].map((v) => new Float64Array(9).fill(v));
    const fitness = [0, 1, 2, 3, 4, 5];
    const config = { ...DEFAULT_GA, population: 8, elites: 2 };
    const next = nextGeneration(population, fitness, SHAPE, config, new Rng(8));
    expect(next).toHaveLength(8);
    expect(Array.from(next[0] ?? [])).toEqual(new Array(9).fill(5));
    expect(Array.from(next[1] ?? [])).toEqual(new Array(9).fill(4));
    expect(next[0]).not.toBe(population[5]);
  });

  it('breeds clones plus mutation without crossover, reproducibly', () => {
    const population = [0, 1, 2, 3].map((v) => new Float64Array(9).fill(v));
    const config = { ...DEFAULT_GA, population: 4, elites: 0, crossoverRate: 0, mutationRate: 0 };
    const next = nextGeneration(population, [0, 1, 2, 3], SHAPE, config, new Rng(9));
    for (const child of next) {
      expect(new Set(child).size).toBe(1);
    }
    const again = nextGeneration(population, [0, 1, 2, 3], SHAPE, config, new Rng(9));
    expect(again).toEqual(next);
  });

  it('caps the elites at the population size', () => {
    const population = [1, 2].map((v) => new Float64Array(9).fill(v));
    const config = { ...DEFAULT_GA, population: 1, elites: 4 };
    expect(nextGeneration(population, [1, 2], SHAPE, config, new Rng(10))).toHaveLength(1);
  });

  it('mixes two parents when crossover is on', () => {
    const population = [1, 2].map((v) => new Float64Array(9).fill(v));
    const config = { ...DEFAULT_GA, population: 30, elites: 0, crossoverRate: 1, mutationRate: 0 };
    const next = nextGeneration(population, [1, 1], SHAPE, config, new Rng(11));
    expect(next.some((child) => new Set(child).size === 2)).toBe(true);
  });
});
