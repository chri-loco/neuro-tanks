import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

import { parseGenome } from '../../src/ai/genome.ts';
import { championPath, readHistory, runPaths } from '../../src/evolve/checkpoint.ts';
import type { GenerationRecord } from '../../src/evolve/checkpoint.ts';
import { DEFAULT_TRAIN } from '../../src/evolve/config.ts';
import type { TrainConfig } from '../../src/evolve/config.ts';
import { STAGES } from '../../src/evolve/curriculum.ts';
import { DEFAULT_GA } from '../../src/evolve/ga.ts';
import { localEvaluator } from '../../src/evolve/pool.ts';
import {
  formatDuration,
  formatProgress,
  train,
  VALIDATION_SEED,
  validationSpecs,
} from '../../src/evolve/trainer.ts';
import type { TrainDeps } from '../../src/evolve/trainer.ts';
import { makeLevel, MIXED, OPEN } from '../engine/fixtures.ts';

const SCRATCH = join('.cache', 'tests');
mkdirSync(SCRATCH, { recursive: true });
const temp = mkdtempSync(join(SCRATCH, 'trainer-'));

afterAll(() => {
  rmSync(temp, { recursive: true, force: true });
});

const DUEL = makeLevel(OPEN, ['neuro'], 'duel');
const TEAM = makeLevel(MIXED, ['neuro', 'neuro'], 'team');
const VALID = makeLevel(OPEN, ['neuro'], 'valid');

/** A run small enough for a unit test. */
const TINY: TrainConfig = {
  ...DEFAULT_TRAIN,
  generations: 3,
  ga: { ...DEFAULT_GA, population: 4, elites: 1 },
  hidden: [4],
  matches: 2,
  maxTicks: 90,
  validateEvery: 2,
  validationSeeds: 2,
  championEvery: 2,
};

/**
 * Dependencies on a fresh run folder.
 *
 * @param name - Run folder name.
 * @param lines - Collects the logged lines.
 * @returns The dependencies.
 */
function deps(name: string, lines: string[] = []): TrainDeps {
  let clock = 0;
  return {
    evaluator: localEvaluator([DUEL, TEAM, VALID]),
    train: [DUEL, TEAM],
    validation: [VALID],
    paths: runPaths(join(temp, name)),
    log: (line) => lines.push(line),
    now: () => (clock += 500),
  };
}

/**
 * A record without its wall-clock time.
 *
 * @param record - The record.
 * @returns It, with `seconds` set to 0.
 */
function timeless(record: GenerationRecord): GenerationRecord {
  return { ...record, seconds: 0 };
}

describe('validationSpecs', () => {
  it('plays every validation level against every rule-bot tier with fixed seeds', () => {
    const specs = validationSpecs([DUEL, VALID], 2, 600);
    expect(specs).toHaveLength(2 * 4 * 2);
    expect(specs.slice(0, 3)).toEqual([
      { levelId: 'duel', opponent: 'sentry', seed: VALIDATION_SEED, maxTicks: 600 },
      { levelId: 'duel', opponent: 'sentry', seed: VALIDATION_SEED + 1, maxTicks: 600 },
      { levelId: 'duel', opponent: 'rover', seed: VALIDATION_SEED, maxTicks: 600 },
    ]);
    expect(specs.at(-1)).toEqual({
      levelId: 'valid',
      opponent: 'warden',
      seed: VALIDATION_SEED + 1,
      maxTicks: 600,
    });
  });
});

describe('progress lines', () => {
  it('format durations', () => {
    expect(formatDuration(-3)).toBe('0s');
    expect(formatDuration(45.4)).toBe('45s');
    expect(formatDuration(425)).toBe('7m 05s');
    expect(formatDuration(7380)).toBe('2h 03m');
  });

  it('show generation, stage, fitness, wins, friendly fire, validation and ETA', () => {
    const record: GenerationRecord = {
      generation: 12,
      stage: 'rover',
      bestFitness: 1.123,
      meanFitness: 0.4,
      eliteWinRate: 0.875,
      winRate: 0.41,
      friendlyKillsPerMatch: 0.05,
      selfKillsPerMatch: 0,
      ticks: 1000,
      seconds: 2,
      validation: null,
      validationWinRate: null,
      newBest: false,
    };
    expect(formatProgress(record, 200, STAGES, 2.4)).toBe(
      'gen 12/200 | rover 3/6 | fit best 1.12 mean 0.40 | win elite 88% all 41% | ff 0.05/match | 2.4 s/gen | ETA 7m 31s',
    );
    const validated = { ...record, validation: 0.5, validationWinRate: 0.25, newBest: true };
    expect(formatProgress(validated, 200, STAGES, 2.4)).toContain('| val 0.50 win 25% *best* |');
    expect(formatProgress({ ...validated, newBest: false }, 200, STAGES, 2.4)).toContain(
      '| val 0.50 win 25% |',
    );
  });
});

describe('train', () => {
  it('runs generations, validates, snapshots champions and checkpoints', async () => {
    const lines: string[] = [];
    const d = deps('fresh', lines);
    const summary = await train(TINY, d);
    expect(summary.generations).toBe(3);
    expect(summary.resumed).toBe(false);
    expect(summary.records.map((r) => r.generation)).toEqual([1, 2, 3]);
    expect(summary.records.map((r) => r.validation !== null)).toEqual([false, true, true]);
    expect(summary.best).not.toBeNull();
    expect(lines[0]).toContain('new run');
    expect(lines[0]).toContain('4 networks × 2 matches, 1 threads');
    expect(lines.slice(1)).toHaveLength(3);
    expect(lines[1]).toMatch(/^gen 1\/3 \| idle 1\/6 \|/);

    const best = parseGenome(JSON.parse(readFileSync(d.paths.best, 'utf8')));
    expect(best.shape.hidden).toEqual([4]);
    expect(existsSync(championPath(d.paths, 2))).toBe(true);
    expect(existsSync(championPath(d.paths, 3))).toBe(false);
    expect(readHistory(d.paths)).toHaveLength(3);
    expect(readFileSync(d.paths.progress, 'utf8').trim().split('\n')).toEqual(lines.slice(1));
  });

  it('resumes bit for bit after a crash, dropping history the checkpoint never saw', async () => {
    const config = { ...TINY, generations: 5 };
    const straight = await train(config, deps('straight'));

    const d = deps('crashed');
    let calls = 0;
    const flaky = {
      ...d.evaluator,
      evaluate: (...args: Parameters<typeof d.evaluator.evaluate>) =>
        ++calls === 4 ? Promise.reject(new Error('power cut')) : d.evaluator.evaluate(...args),
    };
    // Calls: gen 1, gen 2 + validation, then gen 3 fails.
    await expect(train(config, { ...d, evaluator: flaky })).rejects.toThrow('power cut');
    appendFileSync(d.paths.history, `${JSON.stringify({ generation: 99 })}\n`);
    const lines: string[] = [];
    const resumed = await train(config, { ...d, log: (l) => lines.push(l) });
    expect(resumed.resumed).toBe(true);
    expect(lines[0]).toContain('resuming at generation 2');
    expect(resumed.records.map(timeless)).toEqual(straight.records.slice(2).map(timeless));
    expect(readHistory(d.paths).map((r) => r.generation)).toEqual([1, 2, 3, 4, 5]);
    expect(resumed.best).toEqual(straight.best);

    // Nothing left to do.
    const done = await train(config, d);
    expect(done.records).toEqual([]);
    expect(done.generations).toBe(5);
  });

  it('extends a finished run with more generations', async () => {
    const d = deps('extended');
    await train(TINY, d);
    const more = await train({ ...TINY, generations: 4 }, d);
    expect(more.resumed).toBe(true);
    expect(more.records.map((r) => r.generation)).toEqual([4]);
  });

  it('refuses to resume under a different configuration', async () => {
    const d = deps('mismatch');
    await train({ ...TINY, generations: 1 }, d);
    await expect(train({ ...TINY, seed: 9 }, d)).rejects.toThrow(/different configuration/);
  });

  it('walks the curriculum when the elites win, and stops at the last stage', async () => {
    const summary = await train(
      { ...TINY, generations: 8, advanceAt: 0, validateEvery: 4 },
      deps('climb'),
    );
    expect(summary.records.map((r) => r.stage)).toEqual([
      'idle',
      'sentry',
      'rover',
      'lancer',
      'warden',
      'warden-teams',
      'warden-teams',
      'warden-teams',
    ]);
    const validated = summary.records.filter((r) => r.validation !== null);
    expect(validated.map((r) => r.generation)).toEqual([4, 8]);
  });

  it('keeps the best network when a later validation is not better', async () => {
    const summary = await train(
      { ...TINY, generations: 6, validateEvery: 1, curriculum: false },
      deps('plateau'),
    );
    const flags = summary.records.map((r) => r.newBest);
    expect(flags[0]).toBe(true);
    expect(flags).toContain(false);
    const bestScore = Math.max(...summary.records.map((r) => r.validation ?? -Infinity));
    expect(summary.best?.validation).toBe(bestScore);
  });
});
