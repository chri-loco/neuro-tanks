import { readFileSync, rmSync } from 'node:fs';
import { join, relative } from 'node:path';
import { afterAll, describe, expect, it, vi } from 'vitest';

import { DEFAULT_DEPS, main, measure } from '../../scripts/bench.ts';
import type { BenchDeps } from '../../scripts/bench.ts';
import type { MatchStats } from '../../src/evolve/harness.ts';
import { localEvaluator } from '../../src/evolve/pool.ts';
import { makeRoot } from './study-fixture.ts';

const roots: string[] = [];
afterAll(() => {
  for (const root of roots) {
    rmSync(root, { recursive: true, force: true });
  }
});

/**
 * A finished match of some length.
 *
 * @param ticks - Its length.
 * @returns The statistics.
 */
function played(ticks: number): MatchStats {
  return {
    outcome: 'draw',
    ticks,
    maxTicks: ticks,
    team: 1,
    survivors: 1,
    friendlyKills: 0,
    selfKills: 0,
    shots: 0,
    closest: 0,
  };
}

describe('measure', () => {
  it('plays batches until the budget is spent, at least one', async () => {
    let clock = 0;
    const tick = (): number => (clock += 400);
    const result = await measure(() => [played(100), played(300)], 1, tick);
    // Calls: start 400, after batch 1 → 800 (0.4 s), batch 2 → 1200 (0.8 s), batch 3 → 1600 (1.2 s), end 2000.
    expect(result.matches).toBe(6);
    expect(result.ticks).toBe(1200);
    expect(result.seconds).toBeCloseTo(1.6, 9);
    expect(result.ticksPerSecond).toBeCloseTo(750, 9);
    const once = await measure(
      () => Promise.resolve([played(10)]),
      0,
      () => (clock += 1000),
    );
    expect(once.matches).toBe(1);
  });
});

describe('main', () => {
  it('measures rule bots, a network on one thread and on every thread, and writes the results', async () => {
    const root = makeRoot('bench-');
    roots.push(root);
    const lines: string[] = [];
    const threads: number[] = [];
    let clock = 0;
    const deps: BenchDeps = {
      root,
      log: (line) => lines.push(line),
      now: () => (clock += 250),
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
    };
    expect(await main(['--', '--seconds', '0.1'], deps)).toBe(0);
    expect(threads).toEqual([2]);
    const out = JSON.parse(
      readFileSync(join(root, 'evals', 'results', 'throughput.json'), 'utf8'),
    ) as Record<string, { ticksPerSecond: number; threads?: number; perThread?: number }> & {
      provenance: { command: string };
      speedup: number;
    };
    expect(out.provenance.command).toBe('pnpm bench --seconds 0.1');
    expect(out['rulesOneThread']?.ticksPerSecond).toBeGreaterThan(0);
    expect(out['networkOneThread']?.ticksPerSecond).toBeGreaterThan(0);
    expect(out['networkAllThreads']?.threads).toBe(2);
    expect(out.speedup).toBeGreaterThan(0);
    expect(lines.at(-1)).toBe('wrote evals/results/throughput.json');
    expect(lines[2]).toMatch(/^network, 2 threads: \d+ ticks\/s \(\d+ per thread\)$/);
    expect(await main(['--workers', '1', '--seconds', '0.1'], deps)).toBe(0);
    expect(threads).toEqual([2, 1]);
  }, 120_000);

  it.each([[['--seconds', '0']], [['--seconds', 'x']], [['--workers', '1.5']], [['--bogus']]])(
    'refuses %j',
    async (argv) => {
      const lines: string[] = [];
      expect(await main(argv, { ...DEFAULT_DEPS, log: (l) => lines.push(l) })).toBe(2);
      expect(lines[0]).toContain('Usage: pnpm bench');
    },
  );
});

describe('DEFAULT_DEPS', () => {
  it('wire the clock, the console, the cores, the worker pool and the provenance', async () => {
    expect(relative(process.cwd(), DEFAULT_DEPS.root)).toBe('');
    const spy = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    DEFAULT_DEPS.log('hi');
    expect(spy).toHaveBeenCalledWith('hi');
    spy.mockRestore();
    expect(DEFAULT_DEPS.now()).toBeGreaterThan(0);
    expect(DEFAULT_DEPS.cpus()).toBeGreaterThan(0);
    expect(DEFAULT_DEPS.provenance('y').command).toBe('y');
    const evaluator = DEFAULT_DEPS.evaluator([], 1);
    await evaluator.close();
  });
});
