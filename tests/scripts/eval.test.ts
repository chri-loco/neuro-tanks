import { existsSync, readFileSync, rmSync } from 'node:fs';
import { join, relative } from 'node:path';
import { afterAll, describe, expect, it, vi } from 'vitest';

import {
  BASELINES,
  DEFAULT_DEPS,
  DEFAULT_SEEDS,
  main,
  readCommit,
  systemProvenance,
} from '../../scripts/eval.ts';
import type { EvalDeps } from '../../scripts/eval.ts';
import { experiments } from '../../src/evolve/experiments.ts';
import { localEvaluator } from '../../src/evolve/pool.ts';
import { fakeRun, fakeStudy, makeRoot } from './study-fixture.ts';

const roots: string[] = [];
afterAll(() => {
  for (const root of roots) {
    rmSync(root, { recursive: true, force: true });
  }
});

/**
 * A fake study and dependencies around it.
 *
 * @param lines - Collects the logged lines.
 * @param threads - Collects the thread counts asked for.
 * @returns The root and the dependencies.
 */
function setup(lines: string[], threads: number[] = []): { root: string; deps: EvalDeps } {
  const root = makeRoot('eval-');
  roots.push(root);
  fakeStudy(root);
  return {
    root,
    deps: {
      root,
      log: (line) => lines.push(line),
      cpus: () => 3,
      evaluator: (levels, count) => {
        threads.push(count);
        return localEvaluator(levels);
      },
      provenance: (command) => ({
        command,
        commit: 'abc1234',
        date: '2026-12-15T00:00:00.000Z',
        node: 'v26',
        cpu: 'test cpu',
        cores: 3,
        os: 'test',
      }),
    },
  };
}

/**
 * Read a results file.
 *
 * @param root - The root.
 * @param name - File name without extension.
 * @returns The parsed JSON.
 */
function results(root: string, name: string): Record<string, unknown> {
  return JSON.parse(readFileSync(join(root, 'evals', 'results', `${name}.json`), 'utf8')) as Record<
    string,
    unknown
  >;
}

describe('main', () => {
  it('writes the main results and the ablations with their provenance', async () => {
    const lines: string[] = [];
    const threads: number[] = [];
    const { root, deps } = setup(lines, threads);
    expect(await main(['--', '--seeds', '1'], deps)).toBe(0);
    expect(threads).toEqual([3]);
    const mainResults = results(root, 'main') as {
      provenance: { command: string; commit: string };
      protocol: { matchesPerPolicy: number; testLevels: string[] };
      champions: { run: string; generation: number }[];
      summary: { byOpponent: { warden: { perSeed: number[]; pooled: { trials: number } } } };
      baselines: Record<string, unknown>;
      curves: Record<string, { generation: number }[]>;
    };
    expect(mainResults.provenance).toMatchObject({
      command: 'pnpm eval --seeds 1',
      commit: 'abc1234',
    });
    expect(mainResults.protocol.testLevels).toEqual(['test-duel-01', 'test-team-01']);
    expect(mainResults.protocol.matchesPerPolicy).toBe(2 * 4);
    expect(mainResults.champions.map((c) => c.run)).toEqual(['main-s1', 'main-s2', 'main-s3']);
    expect(mainResults.champions[0]?.generation).toBe(20);
    expect(mainResults.summary.byOpponent.warden.perSeed).toHaveLength(3);
    expect(mainResults.summary.byOpponent.warden.pooled.trials).toBe(3 * 2);
    expect(Object.keys(mainResults.baselines)).toEqual([...BASELINES]);
    expect(mainResults.curves['main-s1']?.map((p) => p.generation)).toEqual([5, 10]);

    const ablations = results(root, 'ablations') as {
      groups: {
        group: string;
        champions: unknown[];
        summary: { overall: { perSeed: number[] } };
      }[];
    };
    expect(ablations.groups.map((g) => g.group)[0]).toBe('control');
    expect(ablations.groups).toHaveLength(12);
    expect(ablations.groups.every((g) => g.champions.length === 3)).toBe(true);
    expect(lines).toContain('wrote evals/results/main.json');
    expect(lines).toContain('wrote evals/results/ablations.json');
    expect(lines.some((l) => l.startsWith('  baseline warden: win '))).toBe(true);
  }, 120_000);

  it('writes only the part asked for, on the threads asked for', async () => {
    const threads: number[] = [];
    const { root, deps } = setup([], threads);
    expect(await main(['--only', 'main', '--seeds', '1', '--workers', '2'], deps)).toBe(0);
    expect(threads).toEqual([2]);
    expect(existsSync(join(root, 'evals', 'results', 'main.json'))).toBe(true);
    expect(existsSync(join(root, 'evals', 'results', 'ablations.json'))).toBe(false);
    const other = setup([]);
    expect(await main(['--only', 'ablations', '--seeds', '1'], other.deps)).toBe(0);
    expect(existsSync(join(other.root, 'evals', 'results', 'main.json'))).toBe(false);
    expect(existsSync(join(other.root, 'evals', 'results', 'ablations.json'))).toBe(true);
  }, 120_000);

  it('fails clearly when a run is not finished', async () => {
    const lines: string[] = [];
    const { root, deps } = setup(lines);
    const second = experiments()[1];
    if (second === undefined) {
      throw new Error('no experiments');
    }
    fakeRun(root, second, 10);
    expect(await main(['--seeds', '1'], deps)).toBe(1);
    expect(lines.at(-1)).toBe(
      'error: run main-s2 is not finished (10/500 generations); run pnpm experiments',
    );
    rmSync(join(root, 'data', 'runs', 'main-s2', 'checkpoint.json'));
    expect(await main(['--seeds', '1'], deps)).toBe(1);
    expect(lines.at(-1)).toContain('(0/500 generations)');
  });

  it.each([
    [['--seeds', '0'], /--seeds must be a positive integer/],
    [['--seeds', 'x'], /--seeds must be a positive integer/],
    [['--workers', '0'], /--workers must be a positive integer/],
    [['--only', 'tests'], /--only must be "main" or "ablations"/],
    [['--bogus'], /bogus/],
  ])('refuses %j', async (argv, message) => {
    const lines: string[] = [];
    expect(await main(argv, setup(lines).deps)).toBe(2);
    expect(lines[0]).toMatch(message);
    expect(lines[0]).toContain('Usage: pnpm eval');
  });
});

describe('provenance', () => {
  it('reads the commit, the machine and the date', () => {
    expect(DEFAULT_SEEDS).toBe(50);
    expect(readCommit()).toMatch(/^[0-9a-f]{7,}$/);
    expect(readCommit(join('.cache', 'no-such-folder'))).toBe('unknown');
    const p = systemProvenance('pnpm eval');
    expect(p.command).toBe('pnpm eval');
    expect(p.cores).toBeGreaterThan(0);
    expect(p.node).toBe(process.version);
    expect(Number.isNaN(Date.parse(p.date))).toBe(false);
  });

  it('wires the real dependencies', async () => {
    expect(relative(process.cwd(), DEFAULT_DEPS.root)).toBe('');
    const spy = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    DEFAULT_DEPS.log('hi');
    expect(spy).toHaveBeenCalledWith('hi');
    spy.mockRestore();
    expect(DEFAULT_DEPS.cpus()).toBeGreaterThan(0);
    expect(DEFAULT_DEPS.provenance('x').command).toBe('x');
    const evaluator = DEFAULT_DEPS.evaluator([], 1);
    expect(evaluator.threads).toBe(1);
    await evaluator.close();
  });
});
