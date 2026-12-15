import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

import { Rng } from '../../src/engine/rng.ts';
import {
  appendHistory,
  appendProgress,
  championPath,
  loadCheckpoint,
  readHistory,
  RUN_FORMAT,
  runPaths,
  saveCheckpoint,
  trimHistory,
  writeJson,
} from '../../src/evolve/checkpoint.ts';
import type { Checkpoint, GenerationRecord } from '../../src/evolve/checkpoint.ts';
import { DEFAULT_TRAIN } from '../../src/evolve/config.ts';

const SCRATCH = join('.cache', 'tests');
mkdirSync(SCRATCH, { recursive: true });
const temp = mkdtempSync(join(SCRATCH, 'checkpoint-'));

afterAll(() => {
  rmSync(temp, { recursive: true, force: true });
});

/**
 * A history record.
 *
 * @param generation - Its generation.
 * @returns The record.
 */
function record(generation: number): GenerationRecord {
  return {
    generation,
    stage: 'idle',
    bestFitness: 1,
    meanFitness: 0.5,
    eliteWinRate: 1,
    winRate: 0.5,
    friendlyKillsPerMatch: 0,
    selfKillsPerMatch: 0,
    ticks: 100,
    seconds: 0.1,
    validation: null,
    validationWinRate: null,
    newBest: false,
  };
}

describe('run files', () => {
  it('lay out a run folder', () => {
    const paths = runPaths(join('data', 'runs', 'x'));
    expect(paths.checkpoint).toBe(join('data', 'runs', 'x', 'checkpoint.json'));
    expect(paths.history).toBe(join('data', 'runs', 'x', 'history.jsonl'));
    expect(paths.progress).toBe(join('data', 'runs', 'x', 'progress.log'));
    expect(paths.best).toBe(join('data', 'runs', 'x', 'best.json'));
    expect(championPath(paths, 7)).toBe(join('data', 'runs', 'x', 'champions', 'gen-0007.json'));
  });

  it('write JSON atomically, creating folders', () => {
    const path = join(temp, 'deep', 'er', 'file.json');
    writeJson(path, { a: 1 });
    expect(JSON.parse(readFileSync(path, 'utf8'))).toEqual({ a: 1 });
    expect(readdirSync(join(temp, 'deep', 'er'))).toEqual(['file.json']);
  });

  it('save and load a checkpoint, and know a new run', () => {
    const paths = runPaths(join(temp, 'run'));
    expect(loadCheckpoint(paths)).toBeNull();
    const checkpoint: Checkpoint = {
      format: RUN_FORMAT,
      config: DEFAULT_TRAIN,
      generation: 3,
      stage: 1,
      rng: new Rng(4).state(),
      population: [[0.5, -1]],
      best: null,
      seconds: 2,
    };
    saveCheckpoint(paths, checkpoint);
    expect(loadCheckpoint(paths)).toEqual(checkpoint);
  });

  it('refuse a file that is not a checkpoint', () => {
    const paths = runPaths(join(temp, 'bad'));
    mkdirSync(paths.dir, { recursive: true });
    writeFileSync(paths.checkpoint, '{"format": "other"}');
    expect(() => loadCheckpoint(paths)).toThrow(/not a "neuro-tanks-run\/1" checkpoint/);
    writeFileSync(paths.checkpoint, 'null');
    expect(() => loadCheckpoint(paths)).toThrow(/checkpoint/);
  });

  it('append, read and trim the history, and append progress lines', () => {
    const paths = runPaths(join(temp, 'history'));
    expect(readHistory(paths)).toEqual([]);
    [1, 2, 3].forEach((g) => {
      appendHistory(paths, record(g));
    });
    expect(readHistory(paths).map((r) => r.generation)).toEqual([1, 2, 3]);
    trimHistory(paths, 2);
    expect(readHistory(paths).map((r) => r.generation)).toEqual([1, 2]);
    appendProgress(paths, 'gen 1');
    appendProgress(paths, 'gen 2');
    expect(readFileSync(paths.progress, 'utf8')).toBe('gen 1\ngen 2\n');

    const fresh = runPaths(join(temp, 'fresh'));
    trimHistory(fresh, 5);
    expect(existsSync(fresh.history)).toBe(true);
    expect(readHistory(fresh)).toEqual([]);
  });
});
