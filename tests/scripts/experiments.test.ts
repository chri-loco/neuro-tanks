import { readFileSync, rmSync } from 'node:fs';
import { join, relative } from 'node:path';
import { afterAll, describe, expect, it, vi } from 'vitest';

import { DEFAULT_DEPS, isDone, main } from '../../scripts/experiments.ts';
import type { ExperimentsDeps } from '../../scripts/experiments.ts';
import { experiments } from '../../src/evolve/experiments.ts';
import { fakeRun, makeRoot } from './study-fixture.ts';

const roots: string[] = [];
afterAll(() => {
  for (const root of roots) {
    rmSync(root, { recursive: true, force: true });
  }
});

/**
 * Fake dependencies whose "training" writes a finished fake run.
 *
 * @param lines - Collects the logged lines.
 * @param trained - Collects the trained run names.
 * @param failOn - A run name whose training fails.
 * @returns The root and the dependencies.
 */
function setup(
  lines: string[],
  trained: string[],
  failOn = '',
): { root: string; deps: ExperimentsDeps } {
  const root = makeRoot('experiments-');
  roots.push(root);
  let clock = 0;
  return {
    root,
    deps: {
      root,
      log: (line) => lines.push(line),
      now: () => (clock += 1000),
      train: (argv) => {
        const name = argv[1] as string;
        trained.push(name);
        if (name === failOn) {
          return Promise.resolve(1);
        }
        const experiment = experiments().find((e) => e.name === name);
        if (experiment !== undefined) {
          fakeRun(root, experiment);
        }
        return Promise.resolve(0);
      },
    },
  };
}

describe('isDone', () => {
  it('needs a checkpoint with every generation', () => {
    const root = makeRoot('done-');
    roots.push(root);
    const [first] = experiments();
    if (first === undefined) {
      throw new Error('no experiments');
    }
    expect(isDone(root, first)).toBe(false);
    fakeRun(root, first, first.generations - 1);
    expect(isDone(root, first)).toBe(false);
    fakeRun(root, first);
    expect(isDone(root, first)).toBe(true);
  });
});

describe('main', () => {
  it('trains the selected runs in order, skipping finished ones, and logs the study', async () => {
    const lines: string[] = [];
    const trained: string[] = [];
    const { root, deps } = setup(lines, trained);
    const first = experiments().find((e) => e.name === 'abl-control-s1');
    if (first === undefined) {
      throw new Error('no control run');
    }
    fakeRun(root, first);
    expect(await main(['--', '--only', 'abl-control'], deps)).toBe(0);
    expect(trained).toEqual(['abl-control-s2', 'abl-control-s3']);
    expect(lines[0]).toBe('study: 3 runs selected, 1 already done, 2 to train');
    expect(lines[1]).toMatch(/^\[1\/2\] abl-control-s2: start \(--run abl-control-s2 --seed 2/);
    expect(lines[2]).toMatch(/^\[1\/2\] abl-control-s2: done in \d+s \| study ETA \d+s$/);
    expect(lines.at(-1)).toBe('study: done');
    const log = readFileSync(join(root, 'data', 'runs', 'experiments.log'), 'utf8');
    expect(log.trim().split('\n')).toEqual(lines);
    // Everything is done now: nothing to train.
    trained.length = 0;
    expect(await main(['--only', 'abl-control'], deps)).toBe(0);
    expect(trained).toEqual([]);
  });

  it('stops at the first failed run', async () => {
    const lines: string[] = [];
    const trained: string[] = [];
    const { deps } = setup(lines, trained, 'main-s2');
    expect(await main(['--only', 'main'], deps)).toBe(1);
    expect(trained).toEqual(['main-s1', 'main-s2']);
    expect(lines.at(-1)).toBe('[2/3] main-s2: failed with exit code 1');
  });

  it('lists the runs, and refuses bad arguments', async () => {
    const lines: string[] = [];
    const { deps } = setup(lines, []);
    expect(await main(['--list', '--only', 'main-s1'], deps)).toBe(0);
    expect(lines).toEqual(['main-s1  --run main-s1 --seed 1 --generations 500 --matches 16']);
    lines.length = 0;
    expect(await main(['--list'], deps)).toBe(0);
    expect(lines).toHaveLength(experiments().length);
    const errors: string[] = [];
    expect(await main(['--bogus'], { ...deps, log: (l) => errors.push(l) })).toBe(2);
    expect(errors[0]).toMatch(/^error: .*\nUsage: pnpm experiments/);
  });
});

describe('DEFAULT_DEPS', () => {
  it('use the repository, the console, the clock and pnpm train', async () => {
    expect(relative(process.cwd(), DEFAULT_DEPS.root)).toBe('');
    const spy = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    DEFAULT_DEPS.log('hello');
    expect(spy).toHaveBeenCalledWith('hello');
    expect(await DEFAULT_DEPS.train(['--help'])).toBe(0);
    spy.mockRestore();
    expect(DEFAULT_DEPS.now()).toBeGreaterThan(0);
  });
});
