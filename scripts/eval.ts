/**
 * `pnpm eval`: measure the trained champions on the test levels and write `evals/results/*.json`.
 *
 * @remarks
 * Usage: `pnpm eval [-- --seeds 50] [--only main|ablations] [--workers n]`. It needs the runs of
 * `pnpm experiments` in `data/runs/`.
 *
 * - `evals/results/main.json`: the champion (`best.json`, picked on validation) of each main run
 *   measured on every test level × tier × seed; per-seed win rates, their mean and spread, the
 *   pooled rate with its Wilson interval, by opponent and by duel/team level; friendly kills per
 *   match; the same scenarios played by three baselines in the networks' place (idle, random, and
 *   the Warden rule bot); the training curves.
 * - `evals/results/ablations.json`: the champion of every ablation run on the same scenarios,
 *   grouped by configuration.
 *
 * Every file records the command, the commit, the date and the hardware. Exit codes: 0 written,
 * 1 a run is missing or the evaluation failed, 2 bad arguments.
 *
 * @packageDocumentation
 */

import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { availableParallelism, cpus, platform, release } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { rulePolicy } from '../src/ai/policy.ts';
import { parseGenome } from '../src/ai/genome.ts';
import type { Genome } from '../src/ai/genome.ts';
import type { Level } from '../src/engine/level.ts';
import { loadCheckpoint, readHistory, runPaths, writeJson } from '../src/evolve/checkpoint.ts';
import type { TrainConfig } from '../src/evolve/config.ts';
import {
  acrossSeeds,
  curve,
  playNetwork,
  playPolicy,
  report,
  TEST_OPPONENTS,
  testSpecs,
} from '../src/evolve/evaluation.ts';
import type { PolicyReport } from '../src/evolve/evaluation.ts';
import { ABLATIONS, experiments } from '../src/evolve/experiments.ts';
import type { Experiment } from '../src/evolve/experiments.ts';
import { DEFAULT_TRAIN } from '../src/evolve/config.ts';
import type { ScenarioSpec } from '../src/evolve/harness.ts';
import { loadLevels } from '../src/evolve/levels.ts';
import { workerEvaluator } from '../src/evolve/pool.ts';
import type { Evaluator } from '../src/evolve/pool.ts';
import { mean } from '../src/evolve/stats.ts';

/** Test seeds per level and opponent by default. */
export const DEFAULT_SEEDS = 50;

/** Baselines played in the networks' place. */
export const BASELINES = ['idle', 'random', 'warden'] as const;

/** Where and on what a result was produced. */
export interface Provenance {
  /** The command that wrote the file. */
  readonly command: string;
  /** Git commit of the code. */
  readonly commit: string;
  /** ISO date. */
  readonly date: string;
  /** Node version. */
  readonly node: string;
  /** CPU model. */
  readonly cpu: string;
  /** Logical cores. */
  readonly cores: number;
  /** Operating system. */
  readonly os: string;
}

/** What `main` needs from the outside world. */
export interface EvalDeps {
  /** Repository root. */
  readonly root: string;
  /**
   * Print a line.
   *
   * @param line - The line.
   */
  log(line: string): void;
  /**
   * Logical cores.
   *
   * @returns The count.
   */
  cpus(): number;
  /**
   * Build the evaluator.
   *
   * @param levels - Levels the matches use.
   * @param threads - Worker threads.
   * @returns The evaluator.
   */
  evaluator(levels: readonly Level[], threads: number): Evaluator;
  /**
   * Describe the code and the machine.
   *
   * @param command - The command line being run.
   * @returns The provenance block of the results.
   */
  provenance(command: string): Provenance;
}

/**
 * The short hash of the checked-out commit.
 *
 * @param cwd - Folder to ask git in.
 * @returns The hash, or `unknown` outside a git checkout or without git.
 */
export function readCommit(cwd: string = process.cwd()): string {
  try {
    return execFileSync('git', ['rev-parse', '--short', 'HEAD'], {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return 'unknown';
  }
}

/**
 * The machine and the commit, read from the system.
 *
 * @param command - The command line being run.
 * @returns The provenance.
 */
export function systemProvenance(command: string): Provenance {
  return {
    command,
    commit: readCommit(),
    date: new Date().toISOString(),
    node: process.version,
    cpu: cpus()
      .map((cpu) => cpu.model.trim())
      .slice(0, 1)
      .join(''),
    cores: availableParallelism(),
    os: `${platform()} ${release()}`,
  };
}

/** Real dependencies. */
export const DEFAULT_DEPS: EvalDeps = {
  root: fileURLToPath(new URL('..', import.meta.url)),
  log: (line) => {
    console.log(line);
  },
  cpus: () => availableParallelism(),
  evaluator: (levels, threads) => workerEvaluator(levels, threads),
  provenance: systemProvenance,
};

/** A trained champion, ready to evaluate. */
export interface Champion {
  /** Run name. */
  readonly run: string;
  /** Run seed. */
  readonly seed: number;
  /** Generation it comes from. */
  readonly generation: number;
  /** Its validation win rate against the Warden. */
  readonly validationWinRate: number;
  /** The network. */
  readonly genome: Genome;
  /** The run configuration. */
  readonly config: TrainConfig;
}

/**
 * Load the champion of a finished run.
 *
 * @param root - Repository root.
 * @param experiment - The run.
 * @returns The champion.
 * @throws Error if the run is missing or has not reached its generation count.
 */
export function loadChampion(root: string, experiment: Experiment): Champion {
  const paths = runPaths(join(root, 'data', 'runs', experiment.name));
  const checkpoint = loadCheckpoint(paths);
  if (checkpoint === null || checkpoint.generation < experiment.generations) {
    throw new Error(
      `run ${experiment.name} is not finished (${checkpoint?.generation ?? 0}/${experiment.generations} generations); run pnpm experiments`,
    );
  }
  const data = JSON.parse(readFileSync(paths.best, 'utf8')) as {
    meta: { generation: number; validationWinRate: number };
  };
  return {
    run: experiment.name,
    seed: experiment.seed,
    generation: data.meta.generation,
    validationWinRate: data.meta.validationWinRate,
    genome: parseGenome(data),
    config: checkpoint.config,
  };
}

/** A champion's results. */
export interface ChampionResult {
  /** Run name. */
  readonly run: string;
  /** Run seed. */
  readonly seed: number;
  /** Generation of the champion. */
  readonly generation: number;
  /** Its validation win rate (what picked it). */
  readonly validationWinRate: number;
  /** Its test results. */
  readonly test: PolicyReport;
}

/**
 * Evaluate champions on the test scenarios.
 *
 * @param evaluator - Plays the matches.
 * @param champions - The champions.
 * @param specs - Test scenarios.
 * @param levels - Test levels.
 * @param log - Progress output.
 * @returns One result per champion.
 */
async function evaluateChampions(
  evaluator: Evaluator,
  champions: readonly Champion[],
  specs: readonly ScenarioSpec[],
  levels: readonly Level[],
  log: (line: string) => void,
): Promise<ChampionResult[]> {
  const results: ChampionResult[] = [];
  for (const champion of champions) {
    const matches = await playNetwork(evaluator, champion.genome, champion.config.disabled, specs);
    const test = report(specs, matches, levels);
    log(
      `  ${champion.run} (gen ${champion.generation}): win ${pct(test.overall.wins.rate)} overall, ` +
        `${pct((test.byOpponent['warden'] as PolicyReport['overall']).wins.rate)} vs warden`,
    );
    results.push({
      run: champion.run,
      seed: champion.seed,
      generation: champion.generation,
      validationWinRate: champion.validationWinRate,
      test,
    });
  }
  return results;
}

/**
 * Spread of a group of champions: overall, by opponent, duels, teams, friendly fire.
 *
 * @param results - The champions of one configuration.
 * @returns The across-seed summary.
 */
export function groupSummary(results: readonly ChampionResult[]): Record<string, unknown> {
  return {
    overall: acrossSeeds(results.map((r) => r.test.overall)),
    byOpponent: Object.fromEntries(
      TEST_OPPONENTS.map((opponent) => [
        opponent,
        acrossSeeds(results.map((r) => r.test.byOpponent[opponent] as PolicyReport['overall'])),
      ]),
    ),
    duels: acrossSeeds(results.map((r) => r.test.duels)),
    teams: acrossSeeds(results.map((r) => r.test.teams)),
    friendlyKillsPerTeamMatch: mean(results.map((r) => r.test.teams.friendlyKillsPerMatch)),
    selfKillsPerMatch: mean(results.map((r) => r.test.overall.selfKillsPerMatch)),
  };
}

/**
 * A rate as a whole percentage.
 *
 * @param rate - In [0, 1].
 * @returns E.g. `42%`.
 */
function pct(rate: number): string {
  return `${Math.round(rate * 100)}%`;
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
  deps: EvalDeps = DEFAULT_DEPS,
): Promise<number> {
  let seeds: number;
  let only: string | undefined;
  let workers: number | undefined;
  try {
    const { values } = parseArgs({
      args: argv[0] === '--' ? argv.slice(1) : [...argv],
      options: {
        seeds: { type: 'string' },
        only: { type: 'string' },
        workers: { type: 'string' },
      },
      strict: true,
      allowPositionals: false,
    });
    seeds = Number(values.seeds ?? DEFAULT_SEEDS);
    workers = values.workers === undefined ? undefined : Number(values.workers);
    only = values.only;
    if (!Number.isInteger(seeds) || seeds < 1) {
      throw new Error(`--seeds must be a positive integer, got "${String(values.seeds)}"`);
    }
    if (workers !== undefined && (!Number.isInteger(workers) || workers < 1)) {
      throw new Error(`--workers must be a positive integer, got "${String(values.workers)}"`);
    }
    if (only !== undefined && only !== 'main' && only !== 'ablations') {
      throw new Error(`--only must be "main" or "ablations", got "${only}"`);
    }
  } catch (error) {
    deps.log(
      `error: ${(error as Error).message}\nUsage: pnpm eval -- [--seeds n] [--only main|ablations] [--workers n]`,
    );
    return 2;
  }

  /**
   * Print a progress line.
   *
   * @param line - The line.
   */
  const log = (line: string): void => {
    deps.log(line);
  };
  let evaluator: Evaluator | null = null;
  try {
    const levels = loadLevels(deps.root, 'test');
    const all = experiments();
    const wanted = all.filter(
      (e) => only === undefined || (only === 'main') === (e.group === 'main'),
    );
    const champions = wanted.map((e) => loadChampion(deps.root, e));
    const maxTicks = DEFAULT_TRAIN.maxTicks;
    const specs = testSpecs(levels, TEST_OPPONENTS, seeds, maxTicks);
    const protocol = {
      testLevels: levels.map((level) => level.id),
      opponents: TEST_OPPONENTS,
      seedsPerLevelAndOpponent: seeds,
      matchesPerPolicy: specs.length,
      maxTicks,
    };
    const command = ['pnpm eval', ...(argv[0] === '--' ? argv.slice(1) : argv)].join(' ');
    evaluator = deps.evaluator(levels, workers ?? deps.cpus());

    if (only !== 'ablations') {
      deps.log(`main: ${specs.length} test matches per policy`);
      const mainChampions = champions.filter((c) => c.run.startsWith('main-'));
      const results = await evaluateChampions(evaluator, mainChampions, specs, levels, log);
      const baselines = Object.fromEntries(
        BASELINES.map((brain) => {
          const test = report(specs, playPolicy(rulePolicy(brain), specs, levels), levels);
          deps.log(`  baseline ${brain}: win ${pct(test.overall.wins.rate)} overall`);
          return [brain, test];
        }),
      );
      const curves = Object.fromEntries(
        mainChampions.map((c) => [
          c.run,
          curve(readHistory(runPaths(join(deps.root, 'data', 'runs', c.run))), 5),
        ]),
      );
      writeJson(join(deps.root, 'evals', 'results', 'main.json'), {
        provenance: deps.provenance(command),
        protocol,
        training: mainChampions[0]?.config,
        champions: results,
        summary: groupSummary(results),
        baselines,
        curves,
      });
      deps.log('wrote evals/results/main.json');
    }

    if (only !== 'main') {
      deps.log(`ablations: ${specs.length} test matches per champion`);
      const groups = [];
      for (const ablation of ABLATIONS) {
        const members = champions.filter((c) => c.run.startsWith(`abl-${ablation.group}-s`));
        const results = await evaluateChampions(evaluator, members, specs, levels, log);
        groups.push({
          group: ablation.group,
          label: ablation.label,
          args: ablation.args,
          champions: results.map(({ test, ...rest }) => ({
            ...rest,
            overall: test.overall,
            vsWarden: test.byOpponent['warden'],
            teams: test.teams,
          })),
          summary: groupSummary(results),
        });
      }
      writeJson(join(deps.root, 'evals', 'results', 'ablations.json'), {
        provenance: deps.provenance(command),
        protocol,
        groups,
      });
      deps.log('wrote evals/results/ablations.json');
    }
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
