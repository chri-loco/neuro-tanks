import { describe, expect, it } from 'vitest';

import { SENSOR_COUNT } from '../../src/ai/sensors.ts';
import { DEFAULT_TRAIN, networkShape, sameConfig } from '../../src/evolve/config.ts';
import { DEFAULT_GA } from '../../src/evolve/ga.ts';

describe('training configuration', () => {
  it('defaults to the documented run', () => {
    expect(DEFAULT_TRAIN).toMatchObject({
      generations: 200,
      matches: 8,
      maxTicks: 1800,
      hidden: [16],
      curriculum: true,
      teams: true,
      disabled: [],
    });
    expect(DEFAULT_TRAIN.ga).toEqual(DEFAULT_GA);
  });

  it('builds the network shape from the sensors and the hidden layers', () => {
    expect(networkShape({ ...DEFAULT_TRAIN, hidden: [24, 8] })).toEqual({
      inputs: SENSOR_COUNT,
      hidden: [24, 8],
      outputs: 5,
    });
  });

  it('treats runs as the same unless something but the length differs', () => {
    expect(sameConfig(DEFAULT_TRAIN, { ...DEFAULT_TRAIN, generations: 900 })).toBe(true);
    expect(sameConfig(DEFAULT_TRAIN, { ...DEFAULT_TRAIN, seed: 2 })).toBe(false);
    expect(sameConfig(DEFAULT_TRAIN, { ...DEFAULT_TRAIN, ga: { ...DEFAULT_GA, sigma: 0.2 } })).toBe(
      false,
    );
  });
});
