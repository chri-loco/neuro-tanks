import { describe, expect, it } from 'vitest';

import {
  DEFAULT_SHAPE,
  GENOME_FORMAT,
  GenomeError,
  genomeToJSON,
  OUTPUT_COUNT,
  parseGenome,
  randomGenome,
} from '../../src/ai/genome.ts';
import { parameterCount } from '../../src/ai/mlp.ts';
import { SENSOR_COUNT } from '../../src/ai/sensors.ts';
import { Rng } from '../../src/engine/rng.ts';

describe('randomGenome', () => {
  it('fills every weight within the Xavier bound of its layer, reproducibly', () => {
    const genome = randomGenome(DEFAULT_SHAPE, new Rng(5));
    expect(DEFAULT_SHAPE).toEqual({ inputs: SENSOR_COUNT, hidden: [16], outputs: OUTPUT_COUNT });
    expect(genome.weights).toHaveLength(parameterCount(DEFAULT_SHAPE));
    const firstLayer = 16 * (SENSOR_COUNT + 1);
    const bound1 = Math.sqrt(6 / (SENSOR_COUNT + 16));
    const bound2 = Math.sqrt(6 / (16 + OUTPUT_COUNT));
    genome.weights.forEach((w, i) => {
      expect(Math.abs(w)).toBeLessThanOrEqual(i < firstLayer ? bound1 : bound2);
    });
    expect(randomGenome(DEFAULT_SHAPE, new Rng(5)).weights).toEqual(genome.weights);
    expect(randomGenome(DEFAULT_SHAPE, new Rng(6)).weights).not.toEqual(genome.weights);
  });
});

describe('genome JSON', () => {
  it('round-trips through JSON with its metadata', () => {
    const genome = randomGenome({ inputs: 3, hidden: [2], outputs: 1 }, new Rng(1));
    const file = genomeToJSON(genome, { generation: 7 });
    expect(file.format).toBe(GENOME_FORMAT);
    expect(file.meta).toEqual({ generation: 7 });
    expect(genomeToJSON(genome).meta).toEqual({});
    const back = parseGenome(JSON.parse(JSON.stringify(file)));
    expect(back.shape).toEqual(genome.shape);
    expect(back.weights).toEqual(genome.weights);
  });

  it.each([
    ['not an object', null],
    [
      'a wrong format',
      { format: 'other', shape: { inputs: 1, hidden: [], outputs: 1 }, weights: [0, 0] },
    ],
    ['no shape', { format: GENOME_FORMAT, weights: [] }],
    [
      'a zero input count',
      { format: GENOME_FORMAT, shape: { inputs: 0, hidden: [], outputs: 1 }, weights: [0] },
    ],
    [
      'a fractional output count',
      { format: GENOME_FORMAT, shape: { inputs: 1, hidden: [], outputs: 1.5 }, weights: [] },
    ],
    [
      'hidden not a list',
      { format: GENOME_FORMAT, shape: { inputs: 1, hidden: 3, outputs: 1 }, weights: [] },
    ],
    [
      'a bad hidden size',
      { format: GENOME_FORMAT, shape: { inputs: 1, hidden: [-2], outputs: 1 }, weights: [] },
    ],
    [
      'weights not a list',
      { format: GENOME_FORMAT, shape: { inputs: 1, hidden: [], outputs: 1 }, weights: 'x' },
    ],
    [
      'a non-finite weight',
      { format: GENOME_FORMAT, shape: { inputs: 1, hidden: [], outputs: 1 }, weights: [0, null] },
    ],
    [
      'the wrong weight count',
      { format: GENOME_FORMAT, shape: { inputs: 1, hidden: [], outputs: 1 }, weights: [0] },
    ],
  ])('rejects %s', (_, data) => {
    expect(() => parseGenome(data)).toThrow(GenomeError);
  });
});
