import { readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

import { main, snapshotsOf } from '../../scripts/difficulties.ts';
import type { EvalDeps } from '../../scripts/eval.ts';
import { parseGenome } from '../../src/ai/genome.ts';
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
 * Dependencies on a fake study.
 *
 * @param lines - Collects the logged lines.
 * @param threads - Collects the thread counts asked for.
 * @param study - Whether to fake the runs.
 * @returns The root and the dependencies.
 */
function setup(
  lines: string[],
  threads: number[] = [],
  study = true,
): { root: string; deps: EvalDeps } {
  const root = makeRoot('difficulties-');
  roots.push(root);
  if (study) {
    fakeStudy(root);
  }
  return {
    root,
    deps: {
      root,
      log: (line) => lines.push(line),
      cpus: () => 2,
      evaluator: (levels, count) => {
        threads.push(count);
        return localEvaluator(levels);
      },
      provenance: (command) => ({
        command,
        commit: 'abc',
        date: 'today',
        node: 'v26',
        cpu: 'cpu',
        cores: 2,
        os: 'os',
      }),
    },
  };
}

describe('snapshotsOf', () => {
  it('lists the champion snapshots in order, then the best network', () => {
    const { root } = setup([], [], false);
    const [first] = experiments();
    if (first === undefined) {
      throw new Error('no experiments');
    }
    fakeRun(root, first);
    const dir = join(root, 'data', 'runs', first.name);
    expect(snapshotsOf(dir, first.name).map((s) => s.generation)).toEqual([10, 20, 20]);
    rmSync(join(dir, 'champions'), { recursive: true });
    expect(snapshotsOf(dir, first.name)).toHaveLength(1);
  });
});

describe('main', () => {
  it('picks three networks on validation, writes them and measures them on test', async () => {
    const lines: string[] = [];
    const threads: number[] = [];
    const { root, deps } = setup(lines, threads);
    expect(await main(['--', '--seeds', '1', '--test-seeds', '1'], deps)).toBe(0);
    expect(threads).toEqual([2]);
    for (const difficulty of ['easy', 'medium', 'hard']) {
      const file = JSON.parse(
        readFileSync(join(root, 'genomes', `${difficulty}.json`), 'utf8'),
      ) as { meta: { difficulty: string; run: string } };
      expect(file.meta.difficulty).toBe(difficulty);
      expect(parseGenome(file).shape.inputs).toBe(33);
    }
    const out = JSON.parse(
      readFileSync(join(root, 'evals', 'results', 'difficulties.json'), 'utf8'),
    ) as {
      provenance: { command: string };
      candidates: unknown[];
      picked: Record<string, { run: string }>;
      test: Record<string, { overall: { matches: number } }>;
      crossPlay: { order: string[]; wins: number[][]; matchesPerPair: number };
    };
    expect(out.provenance.command).toBe('pnpm difficulties --seeds 1 --test-seeds 1');
    expect(out.candidates).toHaveLength(9);
    expect(Object.keys(out.picked)).toEqual(['easy', 'medium', 'hard']);
    expect(out.test['hard']?.overall.matches).toBe(2 * 4);
    expect(out.crossPlay.order).toEqual(['easy', 'medium', 'hard']);
    expect(out.crossPlay.wins).toHaveLength(3);
    expect(out.crossPlay.matchesPerPair).toBe(2);
    expect(lines.at(-1)).toBe(
      'wrote genomes/{easy,medium,hard}.json and evals/results/difficulties.json',
    );
    expect(await main(['--seeds', '1', '--test-seeds', '1', '--workers', '1'], deps)).toBe(0);
    expect(threads).toEqual([2, 1]);
  }, 120_000);

  it('fails clearly without the main runs', async () => {
    const lines: string[] = [];
    const { deps } = setup(lines, [], false);
    expect(await main(['--seeds', '1'], deps)).toBe(1);
    expect(lines.at(-1)).toMatch(/^error: run main-s1 is not finished/);
  });

  it.each([[['--seeds', '0']], [['--test-seeds', 'x']], [['--workers', '-1']], [['--bogus']]])(
    'refuses %j',
    async (argv) => {
      const lines: string[] = [];
      expect(await main(argv, setup(lines, [], false).deps)).toBe(2);
      expect(lines[0]).toContain('Usage: pnpm difficulties');
    },
  );
});
