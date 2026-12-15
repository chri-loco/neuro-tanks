import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';

import { DEFAULT_SHAPE } from '../../src/ai/genome.ts';
import { parameterCount } from '../../src/ai/mlp.ts';
import { localEvaluator, WORKER_URL, workerEvaluator } from '../../src/evolve/pool.ts';
import type { EvalJob } from '../../src/evolve/pool.ts';
import { makeLevel, OPEN } from '../engine/fixtures.ts';

const LEVEL = makeLevel(OPEN, ['neuro'], 'arena');
const SCRATCH = join('.cache', 'tests');
mkdirSync(SCRATCH, { recursive: true });
const temp = mkdtempSync(join(SCRATCH, 'pool-'));

afterAll(() => {
  rmSync(temp, { recursive: true, force: true });
});

/**
 * Jobs with different networks on the test arena.
 *
 * @param count - How many.
 * @param levelId - Level of their scenarios.
 * @returns The jobs.
 */
function jobs(count: number, levelId = 'arena'): EvalJob[] {
  return Array.from({ length: count }, (_, k) => ({
    weights: new Float64Array(parameterCount(DEFAULT_SHAPE)).map((_, i) =>
      Math.sin((i + 1) * (k + 1) * 0.37),
    ),
    specs: [1, 2].map((seed) => ({ levelId, opponent: 'sentry' as const, seed, maxTicks: 200 })),
  }));
}

describe('localEvaluator', () => {
  it('plays every job in this thread', async () => {
    const evaluator = localEvaluator([LEVEL]);
    expect(evaluator.threads).toBe(1);
    const results = await evaluator.evaluate(DEFAULT_SHAPE, jobs(3), []);
    expect(results).toHaveLength(3);
    expect(results.every((stats) => stats.length === 2)).toBe(true);
    await evaluator.close();
  });
});

describe('workerEvaluator', () => {
  it('gives the same results as the local evaluator, in job order', async () => {
    const work = jobs(7);
    const local = await localEvaluator([LEVEL]).evaluate(DEFAULT_SHAPE, work, ['mine']);
    const pool = workerEvaluator([LEVEL], 3);
    try {
      expect(pool.threads).toBe(3);
      expect(await pool.evaluate(DEFAULT_SHAPE, work, ['mine'])).toEqual(local);
      // The workers are reused for the next batch.
      expect(await pool.evaluate(DEFAULT_SHAPE, work.slice(0, 2), ['mine'])).toEqual(
        local.slice(0, 2),
      );
      expect(await pool.evaluate(DEFAULT_SHAPE, [], [])).toEqual([]);
    } finally {
      await pool.close();
    }
  });

  it('rejects the batch when a job fails, and stays usable', async () => {
    const pool = workerEvaluator([LEVEL], 2);
    try {
      await expect(pool.evaluate(DEFAULT_SHAPE, jobs(4, 'missing'), [])).rejects.toThrow(
        /unknown level "missing"/,
      );
      expect(await pool.evaluate(DEFAULT_SHAPE, jobs(1), [])).toHaveLength(1);
    } finally {
      await pool.close();
    }
  });

  it('rejects the batch when a worker crashes', async () => {
    const crash = join(temp, 'crash.mjs');
    writeFileSync(
      crash,
      "import { parentPort } from 'node:worker_threads';\n" +
        "parentPort.on('message', () => { throw new Error('boom'); });\n",
    );
    const pool = workerEvaluator([LEVEL], 1, pathToFileURL(resolve(crash)));
    try {
      await expect(pool.evaluate(DEFAULT_SHAPE, jobs(2), [])).rejects.toThrow('boom');
    } finally {
      await pool.close();
    }
  });

  it('ignores replies that belong to another batch', async () => {
    const echo = join(temp, 'echo.mjs');
    writeFileSync(
      echo,
      "import { parentPort } from 'node:worker_threads';\n" +
        "parentPort.on('message', (req) => {\n" +
        '  parentPort.postMessage({ id: req.id - 1000, stats: [] });\n' +
        '  parentPort.postMessage({ id: req.id + 1000, stats: [] });\n' +
        '  parentPort.postMessage({ id: req.id, stats: [req.id] });\n' +
        '});\n',
    );
    const pool = workerEvaluator([LEVEL], 1, pathToFileURL(resolve(echo)));
    try {
      expect(await pool.evaluate(DEFAULT_SHAPE, jobs(2), [])).toEqual([[0], [1]]);
      expect(await pool.evaluate(DEFAULT_SHAPE, jobs(1), [])).toEqual([[2]]);
    } finally {
      await pool.close();
    }
  });

  it('needs a positive whole number of threads and points at the worker module', () => {
    expect(() => workerEvaluator([LEVEL], 0)).toThrow(RangeError);
    expect(() => workerEvaluator([LEVEL], 1.5)).toThrow(RangeError);
    expect(WORKER_URL.pathname.endsWith('/src/evolve/worker.ts')).toBe(true);
  });
});
