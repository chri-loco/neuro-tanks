import { describe, expect, it } from 'vitest';

import { parseTrainArgs } from '../../scripts/train.ts';
import { DEFAULT_TRAIN } from '../../src/evolve/config.ts';
import {
  ABLATION_GENERATIONS,
  ABLATIONS,
  experiments,
  MAIN_GENERATIONS,
  MAIN_MATCHES,
  SEEDS,
} from '../../src/evolve/experiments.ts';

describe('experiments', () => {
  const all = experiments();

  it('lists three main runs, then every ablation for every seed, with unique names', () => {
    expect(all).toHaveLength(SEEDS.length * (1 + ABLATIONS.length));
    expect(all.slice(0, 3).map((e) => e.name)).toEqual(['main-s1', 'main-s2', 'main-s3']);
    expect(new Set(all.map((e) => e.name)).size).toBe(all.length);
    expect(ABLATIONS[0]?.group).toBe('control');
  });

  it('builds arguments pnpm train accepts, with the run name, seed and length', () => {
    for (const experiment of all) {
      const args = parseTrainArgs(experiment.args);
      expect(args.run).toBe(experiment.name);
      expect(args.config.seed).toBe(experiment.seed);
      expect(args.config.generations).toBe(experiment.generations);
      const { population } = args.config.ga;
      expect(experiment.cost).toBe(experiment.generations * population * args.config.matches);
    }
  });

  it('runs the main configuration longer, and each ablation changes one thing', () => {
    const main = parseTrainArgs(all[0]?.args ?? []).config;
    expect(main).toEqual({
      ...DEFAULT_TRAIN,
      generations: MAIN_GENERATIONS,
      matches: MAIN_MATCHES,
    });
    const control = parseTrainArgs(all.find((e) => e.name === 'abl-control-s1')?.args ?? []).config;
    expect(control).toEqual({ ...DEFAULT_TRAIN, generations: ABLATION_GENERATIONS });
    const noAim = parseTrainArgs(all.find((e) => e.name === 'abl-no-aim-s2')?.args ?? []).config;
    expect(noAim).toEqual({
      ...DEFAULT_TRAIN,
      seed: 2,
      generations: ABLATION_GENERATIONS,
      disabled: ['aim'],
    });
  });

  it('keeps the compute of the population ablations equal to the control', () => {
    const cost = (group: string): number =>
      all.find((e) => e.name === `abl-${group}-s1`)?.cost ?? 0;
    expect(cost('population-32')).toBe(cost('control'));
    expect(cost('population-128')).toBe(cost('control'));
  });
});
