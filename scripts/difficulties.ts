/**
 * `pnpm difficulties`: pick the Easy, Medium and Hard networks of the game and measure them.
 *
 * @remarks
 * Usage: `pnpm difficulties [-- --seeds 10] [--test-seeds 50] [--workers n]`. Needs the main runs
 * of `pnpm experiments`.
 *
 * 1. Every champion snapshot of the main runs (`champions/gen-XXXX.json`) and each run's
 *    `best.json` is scored on the validation levels against every tier (`--seeds` per level and
 *    tier).
 * 2. `pickDifficulties` chooses Hard (best) and the snapshots closest to 40% and 70% of its score.
 * 3. The three are written to `genomes/{easy,medium,hard}.json`, which the game bundles.
 * 4. On the test levels: each one against every tier (`--test-seeds`), and a round robin between
 *    them on the duel test levels with sides swapped.
 *
 * Results go to `evals/results/difficulties.json` with the provenance block. Exit codes: 0 written,
 * 1 a run is missing or something failed, 2 bad arguments.
 *
 * @packageDocumentation
 */

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { genomeToJSON, parseGenome } from '../src/ai/genome.ts';
import type { Genome } from '../src/ai/genome.ts';
import { neuralPolicy } from '../src/ai/policy.ts';
import { runPaths, writeJson } from '../src/evolve/checkpoint.ts';
import { DEFAULT_TRAIN } from '../src/evolve/config.ts';
import {
  crossPlay,
  DIFFICULTIES,
  DIFFICULTY_TARGETS,
  pickDifficulties,
} from '../src/evolve/difficulty.ts';
import type { Candidate } from '../src/evolve/difficulty.ts';
import {
  playNetwork,
  report,
  TEST_OPPONENTS,
  TEST_SEED,
  testSpecs,
} from '../src/evolve/evaluation.ts';
import { experiments } from '../src/evolve/experiments.ts';
import { isTeamLevel, loadLevels } from '../src/evolve/levels.ts';
import type { Evaluator } from '../src/evolve/pool.ts';
import { DEFAULT_DEPS as EVAL_DEPS, loadChampion } from './eval.ts';
import type { EvalDeps } from './eval.ts';

/** A scored snapshot with its network. */
interface Snapshot extends Candidate {
  /** The network. */
  readonly genome: Genome;
}

/**
 * Every champion snapshot of a run, plus its best network.
 *
 * @param runDir - The run folder.
 * @param run - Run name.
 * @returns Snapshots with a score of 0 (scored later).
 */
export function snapshotsOf(runDir: string, run: string): Snapshot[] {
  const paths = runPaths(runDir);
  const files = existsSync(paths.champions)
    ? readdirSync(paths.champions)
        .filter((name) => name.endsWith('.json'))
        .sort()
        .map((name) => join(paths.champions, name))
    : [];
  return [...files, paths.best].map((file) => {
    const data = JSON.parse(readFileSync(file, 'utf8')) as { meta: { generation: number } };
    return { run, generation: data.meta.generation, score: 0, genome: parseGenome(data) };
  });
}

/**
 * Run the command.
 *
 * @param argv - Arguments after the script name.
 * @param deps - Outside world (tests pass fakes).
 * @returns The exit code.
 */
export async function main(argv: readonly string[], deps: EvalDeps = EVAL_DEPS): Promise<number> {
  let seeds: number;
  let testSeeds: number;
  let workers: number;
  try {
    const { values } = parseArgs({
      args: argv[0] === '--' ? argv.slice(1) : [...argv],
      options: {
        seeds: { type: 'string' },
        'test-seeds': { type: 'string' },
        workers: { type: 'string' },
      },
      strict: true,
      allowPositionals: false,
    });
    seeds = Number(values.seeds ?? 10);
    testSeeds = Number(values['test-seeds'] ?? 50);
    workers = values.workers === undefined ? deps.cpus() : Number(values.workers);
    if (![seeds, testSeeds, workers].every((n) => Number.isInteger(n) && n > 0)) {
      throw new Error('--seeds, --test-seeds and --workers must be positive integers');
    }
  } catch (error) {
    deps.log(
      `error: ${(error as Error).message}\nUsage: pnpm difficulties -- [--seeds n] [--test-seeds n] [--workers n]`,
    );
    return 2;
  }

  let evaluator: Evaluator | null = null;
  try {
    const mains = experiments().filter((e) => e.group === 'main');
    // Fails early, with a clear message, if a main run is missing or unfinished.
    for (const experiment of mains) {
      loadChampion(deps.root, experiment);
    }
    const validation = loadLevels(deps.root, 'validation');
    const test = loadLevels(deps.root, 'test');
    evaluator = deps.evaluator([...validation, ...test], workers);
    const maxTicks = DEFAULT_TRAIN.maxTicks;

    const valSpecs = testSpecs(validation, TEST_OPPONENTS, seeds, maxTicks);
    const candidates: Snapshot[] = [];
    for (const experiment of mains) {
      for (const snapshot of snapshotsOf(
        join(deps.root, 'data', 'runs', experiment.name),
        experiment.name,
      )) {
        const matches = await playNetwork(evaluator, snapshot.genome, [], valSpecs);
        const score = report(valSpecs, matches, validation).overall.wins.rate;
        candidates.push({ ...snapshot, score });
      }
      deps.log(`scored ${experiment.name}: ${candidates.length} candidates so far`);
    }
    const picked = pickDifficulties(candidates);
    for (const difficulty of DIFFICULTIES) {
      const c = picked[difficulty];
      deps.log(
        `${difficulty}: ${c.run} gen ${c.generation}, validation win ${Math.round(c.score * 100)}%`,
      );
      writeJson(
        join(deps.root, 'genomes', `${difficulty}.json`),
        genomeToJSON(c.genome, {
          difficulty,
          run: c.run,
          generation: c.generation,
          validationWinRate: c.score,
        }),
      );
    }

    const specs = testSpecs(test, TEST_OPPONENTS, testSeeds, maxTicks);
    const testReports = Object.fromEntries(
      await Promise.all(
        DIFFICULTIES.map(async (difficulty) => {
          const matches = await playNetwork(
            evaluator as Evaluator,
            picked[difficulty].genome,
            [],
            specs,
          );
          return [difficulty, report(specs, matches, test)] as const;
        }),
      ),
    );
    const duels = test.filter((level) => !isTeamLevel(level));
    const matrix = crossPlay(
      DIFFICULTIES.map((difficulty) => neuralPolicy(difficulty, picked[difficulty].genome)),
      duels,
      testSeeds,
      TEST_SEED,
      maxTicks,
    );
    const command = ['pnpm difficulties', ...(argv[0] === '--' ? argv.slice(1) : argv)].join(' ');
    writeJson(join(deps.root, 'evals', 'results', 'difficulties.json'), {
      provenance: deps.provenance(command),
      protocol: {
        validationSeedsPerLevelAndOpponent: seeds,
        testSeedsPerLevelAndOpponent: testSeeds,
        targets: DIFFICULTY_TARGETS,
        crossPlayLevels: duels.map((level) => level.id),
        maxTicks,
      },
      candidates: candidates.map(({ run, generation, score }) => ({ run, generation, score })),
      picked: Object.fromEntries(
        DIFFICULTIES.map((d) => [
          d,
          {
            run: picked[d].run,
            generation: picked[d].generation,
            validationWinRate: picked[d].score,
          },
        ]),
      ),
      test: testReports,
      crossPlay: { order: DIFFICULTIES, ...matrix },
    });
    deps.log('wrote genomes/{easy,medium,hard}.json and evals/results/difficulties.json');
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
