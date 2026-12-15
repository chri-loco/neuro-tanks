/** A fake study on disk for the script tests (not a test file: no mirror, no TSDoc rule). */
import { copyFileSync, mkdirSync, mkdtempSync } from 'node:fs';
import { join } from 'node:path';

import { DEFAULT_SHAPE, genomeToJSON, randomGenome } from '../../src/ai/genome.ts';
import { Rng } from '../../src/engine/rng.ts';
import {
  appendHistory,
  championPath,
  RUN_FORMAT,
  runPaths,
  saveCheckpoint,
  writeJson,
} from '../../src/evolve/checkpoint.ts';
import { DEFAULT_TRAIN } from '../../src/evolve/config.ts';
import { experiments } from '../../src/evolve/experiments.ts';
import type { Experiment } from '../../src/evolve/experiments.ts';

/** Level files copied into every fake root. */
const LEVEL_FILES: readonly (readonly [string, string])[] = [
  ['train', 'train-duel-01.json'],
  ['validation', 'validation-duel-01.json'],
  ['validation', 'validation-team-01.json'],
  ['test', 'test-duel-01.json'],
  ['test', 'test-team-01.json'],
];

/**
 * A fresh root under `.cache/tests` holding a few real levels.
 *
 * @param prefix - Folder name prefix.
 * @returns The root.
 */
export function makeRoot(prefix: string): string {
  const scratch = join('.cache', 'tests');
  mkdirSync(scratch, { recursive: true });
  const root = mkdtempSync(join(scratch, prefix));
  for (const [split, file] of LEVEL_FILES) {
    mkdirSync(join(root, 'levels', split), { recursive: true });
    copyFileSync(join('levels', split, file), join(root, 'levels', split, file));
  }
  return root;
}

/**
 * Write a finished fake run: checkpoint, history, two champion snapshots and a best network.
 *
 * @param root - The root.
 * @param experiment - The run to fake.
 * @param generations - Generations to claim (default: all of them).
 */
export function fakeRun(
  root: string,
  experiment: Experiment,
  generations = experiment.generations,
): void {
  const paths = runPaths(join(root, 'data', 'runs', experiment.name));
  const rng = new Rng(experiment.name.length * 7 + experiment.seed);
  const config = { ...DEFAULT_TRAIN, seed: experiment.seed, generations: experiment.generations };
  saveCheckpoint(paths, {
    format: RUN_FORMAT,
    config,
    generation: generations,
    stage: 0,
    rng: rng.state(),
    population: [],
    best: null,
    seconds: 1,
  });
  for (let g = 1; g <= 10; g++) {
    appendHistory(paths, {
      generation: g,
      stage: 'idle',
      bestFitness: g / 10,
      meanFitness: g / 20,
      eliteWinRate: 0.5,
      winRate: 0.25,
      friendlyKillsPerMatch: 0,
      selfKillsPerMatch: 0,
      ticks: 100,
      seconds: 0.1,
      validation: null,
      validationWinRate: null,
      newBest: false,
    });
  }
  for (const generation of [10, 20]) {
    writeJson(
      championPath(paths, generation),
      genomeToJSON(randomGenome(DEFAULT_SHAPE, rng), { generation }),
    );
  }
  writeJson(
    paths.best,
    genomeToJSON(randomGenome(DEFAULT_SHAPE, rng), {
      generation: 20,
      validation: 0.1,
      validationWinRate: 0.25,
    }),
  );
}

/**
 * Fake every run of the study.
 *
 * @param root - The root.
 */
export function fakeStudy(root: string): void {
  for (const experiment of experiments()) {
    fakeRun(root, experiment);
  }
}
