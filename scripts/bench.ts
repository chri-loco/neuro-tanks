/**
 * `pnpm bench`: simulation speed on this machine, written to `evals/results/throughput.json`.
 *
 * @remarks
 * Usage: `pnpm bench [-- --seconds 5] [--workers n]`. Three measurements on the test levels
 * against the Warden, each running whole matches until the time budget is spent:
 *
 * - **rule bots, one thread**: the Warden rule bot drives the enemy side;
 * - **network, one thread**: a seeded random 33→16→5 network drives it (the forward pass and the
 *   33 sensors every tick: what training pays for);
 * - **network, every core**: the same matches through the worker pool, to show how training
 *   scales with cores.
 *
 * A tick is one 1/60 s step of the whole world (every tank, bullet and mine). The file records the
 * provenance block (commit, CPU, cores, Node) next to the numbers.
 *
 * @packageDocumentation
 */

import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { DEFAULT_SHAPE, randomGenome } from '../src/ai/genome.ts';
import { rulePolicy } from '../src/ai/policy.ts';
import type { Level } from '../src/engine/level.ts';
import { Rng } from '../src/engine/rng.ts';
import { writeJson } from '../src/evolve/checkpoint.ts';
import { DEFAULT_TRAIN } from '../src/evolve/config.ts';
import { playNetwork, playPolicy, testSpecs } from '../src/evolve/evaluation.ts';
import type { MatchStats, ScenarioSpec } from '../src/evolve/harness.ts';
import { loadLevels } from '../src/evolve/levels.ts';
import { localEvaluator } from '../src/evolve/pool.ts';
import type { Evaluator } from '../src/evolve/pool.ts';
import { DEFAULT_DEPS as EVAL_DEPS } from './eval.ts';
import type { Provenance } from './eval.ts';

/** One measurement. */
export interface Throughput {
  /** Matches played. */
  readonly matches: number;
  /** Ticks simulated. */
  readonly ticks: number;
  /** Wall-clock seconds. */
  readonly seconds: number;
  /** ticks / seconds. */
  readonly ticksPerSecond: number;
}

/** What `main` needs from the outside world. */
export interface BenchDeps {
  /** Repository root. */
  readonly root: string;
  /**
   * Print a line.
   *
   * @param line - The line.
   */
  log(line: string): void;
  /**
   * Current time.
   *
   * @returns Milliseconds from any fixed origin.
   */
  now(): number;
  /**
   * Logical cores.
   *
   * @returns The count.
   */
  cpus(): number;
  /**
   * Build the multi-thread evaluator.
   *
   * @param levels - Levels the matches use.
   * @param threads - Worker threads.
   * @returns The evaluator.
   */
  evaluator(levels: readonly Level[], threads: number): Evaluator;
  /**
   * Describe the code and the machine.
   *
   * @param command - The command line.
   * @returns The provenance block.
   */
  provenance(command: string): Provenance;
}

/** Real dependencies. */
export const DEFAULT_DEPS: BenchDeps = {
  root: EVAL_DEPS.root,
  log: (line) => {
    EVAL_DEPS.log(line);
  },
  now: () => performance.now(),
  cpus: () => EVAL_DEPS.cpus(),
  evaluator: (levels, threads) => EVAL_DEPS.evaluator(levels, threads),
  provenance: (command) => EVAL_DEPS.provenance(command),
};

/**
 * Play batches of matches until a time budget is spent.
 *
 * @param play - Plays one batch and returns its statistics.
 * @param budget - Seconds to spend (at least one batch is played).
 * @param now - Clock in milliseconds.
 * @returns The measurement.
 */
export async function measure(
  play: () => Promise<MatchStats[]> | MatchStats[],
  budget: number,
  now: () => number,
): Promise<Throughput> {
  const start = now();
  let matches = 0;
  let ticks = 0;
  do {
    const batch = await play();
    matches += batch.length;
    ticks += batch.reduce((sum, m) => sum + m.ticks, 0);
  } while ((now() - start) / 1000 < budget);
  const seconds = (now() - start) / 1000;
  return { matches, ticks, seconds, ticksPerSecond: ticks / seconds };
}

/**
 * Run the command.
 *
 * @param argv - Arguments after the script name.
 * @param deps - Outside world (tests pass fakes).
 * @returns The exit code.
 */
export async function main(
  argv: readonly string[],
  deps: BenchDeps = DEFAULT_DEPS,
): Promise<number> {
  let seconds: number;
  let workers: number;
  try {
    const { values } = parseArgs({
      args: argv[0] === '--' ? argv.slice(1) : [...argv],
      options: { seconds: { type: 'string' }, workers: { type: 'string' } },
      strict: true,
      allowPositionals: false,
    });
    seconds = Number(values.seconds ?? 5);
    workers = values.workers === undefined ? deps.cpus() : Number(values.workers);
    if (!(seconds > 0) || !Number.isInteger(workers) || workers < 1) {
      throw new Error('--seconds must be > 0 and --workers a positive integer');
    }
  } catch (error) {
    deps.log(
      `error: ${(error as Error).message}\nUsage: pnpm bench -- [--seconds s] [--workers n]`,
    );
    return 2;
  }
  const levels = loadLevels(deps.root, 'test');
  const specs: ScenarioSpec[] = testSpecs(levels, ['warden'], 4, DEFAULT_TRAIN.maxTicks);
  const genome = randomGenome(DEFAULT_SHAPE, new Rng(1));
  /**
   * Print a progress line.
   *
   * @param line - The line.
   */
  const log = (line: string): void => {
    deps.log(line);
  };

  const rules = await measure(
    () => playPolicy(rulePolicy('warden'), specs, levels),
    seconds,
    () => deps.now(),
  );
  log(`rule bots, 1 thread: ${Math.round(rules.ticksPerSecond)} ticks/s`);
  const local = localEvaluator(levels);
  const network = await measure(
    () => playNetwork(local, genome, [], specs),
    seconds,
    () => deps.now(),
  );
  log(`network, 1 thread: ${Math.round(network.ticksPerSecond)} ticks/s`);
  const pool = deps.evaluator(levels, workers);
  let parallel: Throughput;
  try {
    const wide = testSpecs(levels, ['warden'], 4 * workers, DEFAULT_TRAIN.maxTicks);
    parallel = await measure(
      () => playNetwork(pool, genome, [], wide),
      seconds,
      () => deps.now(),
    );
  } finally {
    await pool.close();
  }
  log(
    `network, ${workers} threads: ${Math.round(parallel.ticksPerSecond)} ticks/s ` +
      `(${Math.round(parallel.ticksPerSecond / workers)} per thread)`,
  );
  const command = ['pnpm bench', ...(argv[0] === '--' ? argv.slice(1) : argv)].join(' ');
  writeJson(join(deps.root, 'evals', 'results', 'throughput.json'), {
    provenance: deps.provenance(command),
    secondsPerMeasurement: seconds,
    rulesOneThread: rules,
    networkOneThread: network,
    networkAllThreads: {
      threads: workers,
      ...parallel,
      perThread: parallel.ticksPerSecond / workers,
    },
    speedup: parallel.ticksPerSecond / network.ticksPerSecond,
  });
  log('wrote evals/results/throughput.json');
  return 0;
}

/* v8 ignore next */
if (import.meta.main) process.exitCode = await main(process.argv.slice(2));
