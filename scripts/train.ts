/**
 * `pnpm train`: evolve enemy networks on every core, with a progress line per generation.
 *
 * @remarks
 * Usage: `pnpm train -- --run <name> [--seed 1] [--generations 200] [--population 64] …`
 * (`--help` lists every option). The run lives in `data/runs/<name>/`; launching the same command
 * again resumes it from its checkpoint, and a larger `--generations` extends it. Every progress
 * line is printed and appended to `data/runs/<name>/progress.log`, so a run in the background can
 * be followed by reading that file.
 *
 * Exit codes: 0 done, 1 the run failed (message printed), 2 bad arguments.
 *
 * @packageDocumentation
 */

import { availableParallelism } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { SENSOR_GROUPS } from '../src/ai/sensors.ts';
import type { SensorGroup } from '../src/ai/sensors.ts';
import type { Level } from '../src/engine/level.ts';
import { runPaths } from '../src/evolve/checkpoint.ts';
import type { BestRecord } from '../src/evolve/checkpoint.ts';
import { DEFAULT_TRAIN } from '../src/evolve/config.ts';
import type { TrainConfig } from '../src/evolve/config.ts';
import { loadLevels } from '../src/evolve/levels.ts';
import { workerEvaluator } from '../src/evolve/pool.ts';
import type { Evaluator } from '../src/evolve/pool.ts';
import { train } from '../src/evolve/trainer.ts';

/** What `main` needs from the outside world. */
export interface TrainCliDeps {
  /** Repository root (holds `levels/` and `data/`). */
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
   * Logical cores available.
   *
   * @returns The count.
   */
  cpus(): number;
  /**
   * Build the evaluator.
   *
   * @param levels - Every level the matches may use.
   * @param threads - Worker threads.
   * @returns The evaluator.
   */
  evaluator(levels: readonly Level[], threads: number): Evaluator;
}

/** The help text. */
export const USAGE = `Usage: pnpm train -- [options]

  --run <name>            run folder under data/runs (default: main)
  --seed <n>              run seed (default: ${DEFAULT_TRAIN.seed})
  --generations <n>       generations (default: ${DEFAULT_TRAIN.generations})
  --population <n>        networks per generation (default: ${DEFAULT_TRAIN.ga.population})
  --elites <n>            networks kept unchanged (default: ${DEFAULT_TRAIN.ga.elites})
  --sigma <x>             mutation standard deviation (default: ${DEFAULT_TRAIN.ga.sigma})
  --mutation-rate <x>     probability a weight mutates (default: ${DEFAULT_TRAIN.ga.mutationRate})
  --crossover-rate <x>    probability of two parents (default: ${DEFAULT_TRAIN.ga.crossoverRate})
  --no-crossover          same as --crossover-rate 0
  --hidden <n,n…>         hidden layer sizes (default: ${DEFAULT_TRAIN.hidden.join(',')})
  --matches <n>           matches per network per generation (default: ${DEFAULT_TRAIN.matches})
  --max-ticks <n>         tick limit of a match, 60 per second (default: ${DEFAULT_TRAIN.maxTicks})
  --validate-every <n>    generations between validations (default: ${DEFAULT_TRAIN.validateEvery})
  --validation-seeds <n>  seeds per validation level and bot (default: ${DEFAULT_TRAIN.validationSeeds})
  --champion-every <n>    generations between champion snapshots (default: ${DEFAULT_TRAIN.championEvery})
  --no-curriculum         start against the last stage
  --no-rehearsal          only the stage's own bot, no earlier ones
  --no-teams              never use team levels
  --disable <g,g…>        zero sensor groups: ${SENSOR_GROUPS.join(', ')}
  --workers <n>           worker threads (default: every core)
  --help                  this text`;

/** Raised for a bad command line; `main` prints it with the usage and exits with 2. */
export class UsageError extends Error {
  /**
   * Create the error.
   *
   * @param message - What is wrong.
   */
  constructor(message: string) {
    super(message);
    this.name = 'UsageError';
  }
}

/**
 * Parse a numeric option.
 *
 * @param name - Option name, for the message.
 * @param raw - Its text, or `undefined` if absent.
 * @param fallback - Value when absent.
 * @param integer - Whether it must be a positive integer (otherwise a number ≥ 0).
 * @returns The value.
 * @throws UsageError if the text is not such a number.
 */
export function numberOption(
  name: string,
  raw: string | undefined,
  fallback: number,
  integer: boolean,
): number {
  if (raw === undefined) {
    return fallback;
  }
  const value = Number(raw);
  const valid = integer
    ? Number.isInteger(value) && value > 0
    : Number.isFinite(value) && value >= 0;
  if (raw.trim() === '' || !valid) {
    throw new UsageError(
      `--${name} must be ${integer ? 'a positive integer' : 'a number ≥ 0'}, got "${raw}"`,
    );
  }
  return value;
}

/** Parsed command line. */
export interface TrainArgs {
  /** Run name. */
  readonly run: string;
  /** Worker threads, or `null` for every core. */
  readonly workers: number | null;
  /** The run configuration. */
  readonly config: TrainConfig;
  /** Whether `--help` was given. */
  readonly help: boolean;
}

/**
 * Parse the command line.
 *
 * @param argv - Arguments after the script name. A leading `--` is dropped: `pnpm train -- …`
 * passes it through.
 * @returns The parsed arguments.
 * @throws UsageError on an unknown option or a bad value.
 */
export function parseTrainArgs(argv: readonly string[]): TrainArgs {
  let values;
  try {
    ({ values } = parseArgs({
      args: argv[0] === '--' ? argv.slice(1) : [...argv],
      options: {
        run: { type: 'string' },
        seed: { type: 'string' },
        generations: { type: 'string' },
        population: { type: 'string' },
        elites: { type: 'string' },
        sigma: { type: 'string' },
        'mutation-rate': { type: 'string' },
        'crossover-rate': { type: 'string' },
        'no-crossover': { type: 'boolean' },
        hidden: { type: 'string' },
        matches: { type: 'string' },
        'max-ticks': { type: 'string' },
        'validate-every': { type: 'string' },
        'validation-seeds': { type: 'string' },
        'champion-every': { type: 'string' },
        'no-curriculum': { type: 'boolean' },
        'no-rehearsal': { type: 'boolean' },
        'no-teams': { type: 'boolean' },
        disable: { type: 'string' },
        workers: { type: 'string' },
        help: { type: 'boolean' },
      },
      allowPositionals: false,
      strict: true,
    }));
  } catch (error) {
    throw new UsageError((error as Error).message);
  }
  const run = values.run ?? 'main';
  if (!/^[\w.-]+$/.test(run)) {
    throw new UsageError(`--run must be letters, digits, "-", "_" or ".", got "${run}"`);
  }
  const d = DEFAULT_TRAIN;
  const hidden = (values.hidden ?? d.hidden.join(','))
    .split(',')
    .map((size) => numberOption('hidden', size, 0, true));
  const disabled = (values.disable ?? '')
    .split(',')
    .filter((group) => group !== '')
    .map((group) => {
      if (!(SENSOR_GROUPS as readonly string[]).includes(group)) {
        throw new UsageError(`--disable: unknown sensor group "${group}"`);
      }
      return group as SensorGroup;
    });
  const population = numberOption('population', values.population, d.ga.population, true);
  const elites = numberOption('elites', values.elites, d.ga.elites, true);
  if (elites > population) {
    throw new UsageError(`--elites (${elites}) cannot exceed --population (${population})`);
  }
  const crossoverRate = values['no-crossover']
    ? 0
    : numberOption('crossover-rate', values['crossover-rate'], d.ga.crossoverRate, false);
  const config: TrainConfig = {
    seed: numberOption('seed', values.seed, d.seed, true),
    generations: numberOption('generations', values.generations, d.generations, true),
    ga: {
      population,
      elites,
      tournament: d.ga.tournament,
      crossoverRate,
      mutationRate: numberOption(
        'mutation-rate',
        values['mutation-rate'],
        d.ga.mutationRate,
        false,
      ),
      sigma: numberOption('sigma', values.sigma, d.ga.sigma, false),
    },
    hidden,
    matches: numberOption('matches', values.matches, d.matches, true),
    maxTicks: numberOption('max-ticks', values['max-ticks'], d.maxTicks, true),
    validateEvery: numberOption('validate-every', values['validate-every'], d.validateEvery, true),
    validationSeeds: numberOption(
      'validation-seeds',
      values['validation-seeds'],
      d.validationSeeds,
      true,
    ),
    championEvery: numberOption('champion-every', values['champion-every'], d.championEvery, true),
    curriculum: values['no-curriculum'] !== true,
    rehearsal: values['no-rehearsal'] !== true,
    teams: values['no-teams'] !== true,
    disabled,
    advanceAt: d.advanceAt,
    fitness: d.fitness,
  };
  const workers =
    values.workers === undefined ? null : numberOption('workers', values.workers, 0, true);
  return { run, workers, config, help: values.help === true };
}

/** Real dependencies. */
export const DEFAULT_DEPS: TrainCliDeps = {
  root: fileURLToPath(new URL('..', import.meta.url)),
  log: (line) => {
    console.log(line);
  },
  now: () => Date.now(),
  cpus: () => availableParallelism(),
  evaluator: (levels, threads) => workerEvaluator(levels, threads),
};

/**
 * Run the command.
 *
 * @param argv - Arguments after the script name.
 * @param deps - Outside world (tests pass fakes).
 * @returns The exit code.
 */
export async function main(
  argv: readonly string[],
  deps: TrainCliDeps = DEFAULT_DEPS,
): Promise<number> {
  let args: TrainArgs;
  try {
    args = parseTrainArgs(argv);
  } catch (error) {
    deps.log(`error: ${(error as Error).message}\n\n${USAGE}`);
    return 2;
  }
  if (args.help) {
    deps.log(USAGE);
    return 0;
  }
  let evaluator: Evaluator | null = null;
  try {
    const trainLevels = loadLevels(deps.root, 'train');
    const validation = loadLevels(deps.root, 'validation');
    evaluator = deps.evaluator([...trainLevels, ...validation], args.workers ?? deps.cpus());
    const summary = await train(args.config, {
      evaluator,
      train: trainLevels,
      validation,
      paths: runPaths(join(deps.root, 'data', 'runs', args.run)),
      log: (line) => {
        deps.log(line);
      },
      now: () => deps.now(),
    });
    // The last generation is always validated, so a finished run has a best network.
    const best = summary.best as BestRecord;
    deps.log(
      `done: ${summary.generations} generations; best on validation from generation ` +
        `${best.generation}: score ${best.validation.toFixed(2)}, ` +
        `win ${Math.round(best.validationWinRate * 100)}% against every tier`,
    );
    return 0;
  } catch (error) {
    deps.log(`error: ${(error as Error).message}`);
    return 1;
  } finally {
    await evaluator?.close();
  }
}

/* v8 ignore next */
if (import.meta.main) process.exitCode = await main(process.argv.slice(2));
