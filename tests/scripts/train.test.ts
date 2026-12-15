import { copyFileSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { join, relative } from 'node:path';
import { afterAll, describe, expect, it, vi } from 'vitest';

import { DEFAULT_TRAIN } from '../../src/evolve/config.ts';
import { localEvaluator } from '../../src/evolve/pool.ts';
import type { Evaluator } from '../../src/evolve/pool.ts';
import {
  DEFAULT_DEPS,
  main,
  numberOption,
  parseTrainArgs,
  USAGE,
  UsageError,
} from '../../scripts/train.ts';
import type { TrainCliDeps } from '../../scripts/train.ts';

const SCRATCH = join('.cache', 'tests');
mkdirSync(SCRATCH, { recursive: true });
const root = mkdtempSync(join(SCRATCH, 'train-cli-'));
for (const [split, file] of [
  ['train', 'train-duel-01.json'],
  ['train', 'train-team-01.json'],
  ['validation', 'validation-duel-01.json'],
]) {
  mkdirSync(join(root, 'levels', split as string), { recursive: true });
  copyFileSync(
    join('levels', split as string, file as string),
    join(root, 'levels', split as string, file as string),
  );
}

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

/** A short run on the copied levels. */
const SHORT = [
  '--generations',
  '2',
  '--population',
  '4',
  '--elites',
  '1',
  '--matches',
  '1',
  '--max-ticks',
  '60',
  '--validation-seeds',
  '1',
  '--hidden',
  '4',
];

/**
 * Fake dependencies on the scratch root.
 *
 * @param lines - Collects the logged lines.
 * @param threads - Collects the thread counts asked for.
 * @param closed - Counts evaluator closings.
 * @returns The dependencies.
 */
function fakeDeps(lines: string[], threads: number[] = [], closed = { count: 0 }): TrainCliDeps {
  return {
    root,
    log: (line) => lines.push(line),
    now: () => 0,
    cpus: () => 3,
    evaluator: (levels, count): Evaluator => {
      threads.push(count);
      const local = localEvaluator(levels);
      return {
        ...local,
        close: () => {
          closed.count++;
          return local.close();
        },
      };
    },
  };
}

describe('numberOption', () => {
  it('parses positive integers and non-negative numbers, or falls back', () => {
    expect(numberOption('x', undefined, 7, true)).toBe(7);
    expect(numberOption('x', '12', 7, true)).toBe(12);
    expect(numberOption('x', '0.05', 1, false)).toBe(0.05);
    expect(numberOption('x', '0', 1, false)).toBe(0);
    for (const bad of ['0', '-1', '1.5', 'abc', '']) {
      expect(() => numberOption('x', bad, 1, true)).toThrow(UsageError);
    }
    expect(() => numberOption('sigma', '-0.1', 1, false)).toThrow(/--sigma must be a number ≥ 0/);
    expect(() => numberOption('x', 'Infinity', 1, false)).toThrow(UsageError);
  });
});

describe('parseTrainArgs', () => {
  it('defaults to the documented run on every core', () => {
    const args = parseTrainArgs([]);
    expect(args).toEqual({ run: 'main', workers: null, config: DEFAULT_TRAIN, help: false });
  });

  it('ignores the separator that pnpm passes through', () => {
    expect(parseTrainArgs(['--', '--run', 'x', '--seed', '4'])).toMatchObject({
      run: 'x',
      config: { seed: 4 },
    });
    expect(() => parseTrainArgs(['--run', 'x', '--', '--seed', '4'])).toThrow(UsageError);
  });

  it('reads every option', () => {
    const args = parseTrainArgs([
      '--run=abl.sigma-02',
      '--seed=3',
      '--generations=50',
      '--population=32',
      '--elites=2',
      '--sigma=0.2',
      '--mutation-rate=0.05',
      '--crossover-rate=0.3',
      '--hidden=24,8',
      '--matches=4',
      '--max-ticks=900',
      '--validate-every=10',
      '--validation-seeds=4',
      '--champion-every=25',
      '--no-curriculum',
      '--no-rehearsal',
      '--no-teams',
      '--disable=rays,ally',
      '--workers=2',
      '--help',
    ]);
    expect(args.run).toBe('abl.sigma-02');
    expect(args.workers).toBe(2);
    expect(args.help).toBe(true);
    expect(args.config).toEqual({
      ...DEFAULT_TRAIN,
      seed: 3,
      generations: 50,
      ga: {
        ...DEFAULT_TRAIN.ga,
        population: 32,
        elites: 2,
        sigma: 0.2,
        mutationRate: 0.05,
        crossoverRate: 0.3,
      },
      hidden: [24, 8],
      matches: 4,
      maxTicks: 900,
      validateEvery: 10,
      validationSeeds: 4,
      championEvery: 25,
      curriculum: false,
      rehearsal: false,
      teams: false,
      disabled: ['rays', 'ally'],
    });
    expect(parseTrainArgs(['--no-crossover', '--crossover-rate=0.9']).config.ga.crossoverRate).toBe(
      0,
    );
  });

  it.each([
    [['--bogus'], /bogus/],
    [['extra'], /extra/],
    [['--run=../up'], /--run must be/],
    [['--disable=rays,eyes'], /unknown sensor group "eyes"/],
    [['--population=4', '--elites=5'], /cannot exceed/],
    [['--hidden=16,0'], /--hidden/],
    [['--workers=0'], /--workers/],
  ])('rejects %j', (argv, message) => {
    expect(() => parseTrainArgs(argv)).toThrow(message);
  });
});

describe('main', () => {
  it('trains, prints progress and the best network, then releases the evaluator', async () => {
    const lines: string[] = [];
    const threads: number[] = [];
    const closed = { count: 0 };
    const code = await main(['--run', 'cli', ...SHORT], fakeDeps(lines, threads, closed));
    expect(code).toBe(0);
    expect(threads).toEqual([3]);
    expect(closed.count).toBe(1);
    expect(lines[0]).toContain('new run');
    expect(lines.filter((line) => line.startsWith('gen '))).toHaveLength(2);
    expect(lines.at(-1)).toMatch(
      /^done: 2 generations; best on validation from generation 2: score -?\d+\.\d\d, win \d+% against every tier$/,
    );
  });

  it('honours --workers', async () => {
    const threads: number[] = [];
    expect(await main(['--run', 'cli-w', '--workers', '2', ...SHORT], fakeDeps([], threads))).toBe(
      0,
    );
    expect(threads).toEqual([2]);
  });

  it('prints the usage for --help and for bad arguments', async () => {
    const lines: string[] = [];
    expect(await main(['--help'], fakeDeps(lines))).toBe(0);
    expect(lines).toEqual([USAGE]);
    const errors: string[] = [];
    expect(await main(['--seed=-4'], fakeDeps(errors))).toBe(2);
    expect(errors[0]).toMatch(/^error: --seed must be a positive integer/);
    expect(errors[0]).toContain(USAGE);
  });

  it('reports a failed run with exit code 1 and still releases the evaluator', async () => {
    const closed = { count: 0 };
    expect(await main(['--run', 'clash', ...SHORT], fakeDeps([], [], closed))).toBe(0);
    const lines: string[] = [];
    expect(
      await main(['--run', 'clash', '--seed', '2', ...SHORT], fakeDeps(lines, [], closed)),
    ).toBe(1);
    expect(lines.at(-1)).toMatch(/^error: .*different configuration/);
    expect(closed.count).toBe(2);
  });

  it('reports missing levels before starting any thread', async () => {
    const lines: string[] = [];
    const threads: number[] = [];
    const deps = { ...fakeDeps(lines, threads), root: join(root, 'nowhere') };
    expect(await main(SHORT, deps)).toBe(1);
    expect(threads).toEqual([]);
    expect(lines[0]).toMatch(/^error: /);
  });
});

describe('DEFAULT_DEPS', () => {
  it('use the repository, the console, the clock, the cores and worker threads', async () => {
    // `relative` ignores the drive letter's case on Windows.
    expect(relative(process.cwd(), DEFAULT_DEPS.root)).toBe('');
    const spy = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    DEFAULT_DEPS.log('hello');
    expect(spy).toHaveBeenCalledWith('hello');
    spy.mockRestore();
    expect(DEFAULT_DEPS.now()).toBeGreaterThan(0);
    expect(DEFAULT_DEPS.cpus()).toBeGreaterThanOrEqual(1);
    const evaluator = DEFAULT_DEPS.evaluator([], 1);
    expect(evaluator.threads).toBe(1);
    await evaluator.close();
  });
});
