/**
 * The training loop: evaluate, log, validate, checkpoint, breed, for every generation.
 *
 * @remarks
 * One generation:
 *
 * 1. draw the stage's scenarios; every individual plays the same ones;
 * 2. evaluate the whole population (on every core through the {@link Evaluator});
 * 3. compute fitness, rank, and the elites' win rate;
 * 4. every `validateEvery` generations (and at the last one) play the generation's best on the
 *    **validation** levels against the Warden; the best validation score so far becomes
 *    `best.json`. Training fitness never picks the champion: it is measured on matches the
 *    population was selected on, so it is optimistic;
 * 5. every `championEvery` generations save the generation's best as a champion snapshot;
 * 6. advance the curriculum if the elites win enough, breed the next generation;
 * 7. append the history record and the progress line, save the checkpoint.
 *
 * Resuming: if the run folder holds a checkpoint with the same configuration (generations may
 * differ, to extend a run) the loop continues from it bit for bit; a different configuration is
 * refused rather than silently mixed.
 *
 * @packageDocumentation
 */

import { genomeToJSON, randomGenome } from '../ai/genome.ts';
import type { Level } from '../engine/level.ts';
import { Rng } from '../engine/rng.ts';
import {
  appendHistory,
  appendProgress,
  championPath,
  loadCheckpoint,
  RUN_FORMAT,
  saveCheckpoint,
  trimHistory,
  writeJson,
} from './checkpoint.ts';
import type { BestRecord, GenerationRecord, RunPaths } from './checkpoint.ts';
import { networkShape, sameConfig } from './config.ts';
import type { TrainConfig } from './config.ts';
import { drawScenarios, readyToAdvance, RULE_TIERS, stagesFor } from './curriculum.ts';
import type { Stage } from './curriculum.ts';
import { fitness, tally } from './fitness.ts';
import { nextGeneration, rank } from './ga.ts';
import type { ScenarioSpec } from './harness.ts';
import type { Evaluator } from './pool.ts';

/** Seed of the first validation match; validation seeds never change between generations. */
export const VALIDATION_SEED = 900_001;

/** What the trainer needs from the outside world. */
export interface TrainDeps {
  /** Plays the matches. */
  readonly evaluator: Evaluator;
  /** Training levels. */
  readonly train: readonly Level[];
  /** Validation levels. */
  readonly validation: readonly Level[];
  /** Where the run's files go. */
  readonly paths: RunPaths;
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
}

/** How a call to {@link train} ended. */
export interface TrainSummary {
  /** Generations completed in total. */
  readonly generations: number;
  /** Whether the run resumed from a checkpoint. */
  readonly resumed: boolean;
  /** Best network on validation. */
  readonly best: BestRecord | null;
  /** Records of the generations run by this call. */
  readonly records: readonly GenerationRecord[];
}

/**
 * The fixed validation scenarios: every validation level against every rule-bot tier
 * ({@link RULE_TIERS}, the same mix as the test levels), `seeds` seeds each. Against the Warden
 * alone, validation picked champions that had forgotten how to beat the weaker bots.
 *
 * @param levels - Validation levels.
 * @param seeds - Seeds per level.
 * @param maxTicks - Tick limit.
 * @returns The scenarios.
 */
export function validationSpecs(
  levels: readonly Level[],
  seeds: number,
  maxTicks: number,
): ScenarioSpec[] {
  return levels.flatMap((level) =>
    RULE_TIERS.flatMap((opponent) =>
      Array.from({ length: seeds }, (_, i) => ({
        levelId: level.id,
        opponent,
        seed: VALIDATION_SEED + i,
        maxTicks,
      })),
    ),
  );
}

/**
 * Format a duration for progress lines.
 *
 * @param seconds - Seconds.
 * @returns E.g. `45s`, `7m 05s`, `2h 03m`.
 */
export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  if (s < 60) {
    return `${s}s`;
  }
  /**
   * Two digits.
   *
   * @param n - A number below 100.
   * @returns It, zero-padded.
   */
  const pad = (n: number): string => String(n).padStart(2, '0');
  if (s < 3600) {
    return `${Math.floor(s / 60)}m ${pad(s % 60)}s`;
  }
  return `${Math.floor(s / 3600)}h ${pad(Math.floor((s % 3600) / 60))}m`;
}

/**
 * A percentage with no decimals.
 *
 * @param rate - A rate in [0, 1].
 * @returns E.g. `42%`.
 */
function percent(rate: number): string {
  return `${Math.round(rate * 100)}%`;
}

/**
 * The progress line of a generation.
 *
 * @param record - The generation.
 * @param total - Generations of the run.
 * @param stages - Stages of the run, for the `k/n` counter.
 * @param secondsPerGeneration - Average so far.
 * @returns E.g. `gen 12/200 | rover 3/6 | fit best 1.12 mean 0.43 | win elite 88% all 41% | …`.
 */
export function formatProgress(
  record: GenerationRecord,
  total: number,
  stages: readonly Stage[],
  secondsPerGeneration: number,
): string {
  const stageIndex = stages.findIndex((stage) => stage.name === record.stage) + 1;
  const validation =
    record.validation === null
      ? ''
      : ` | val ${record.validation.toFixed(2)} win ${percent(record.validationWinRate as number)}${record.newBest ? ' *best*' : ''}`;
  const eta = secondsPerGeneration * (total - record.generation);
  return (
    `gen ${record.generation}/${total} | ${record.stage} ${stageIndex}/${stages.length}` +
    ` | fit best ${record.bestFitness.toFixed(2)} mean ${record.meanFitness.toFixed(2)}` +
    ` | win elite ${percent(record.eliteWinRate)} all ${percent(record.winRate)}` +
    ` | ff ${record.friendlyKillsPerMatch.toFixed(2)}/match${validation}` +
    ` | ${secondsPerGeneration.toFixed(1)} s/gen | ETA ${formatDuration(eta)}`
  );
}

/**
 * Run (or resume) a training run until `config.generations` generations are done.
 *
 * @param config - The run configuration.
 * @param deps - Evaluator, levels, paths, logging and clock.
 * @returns What was done.
 * @throws Error if the run folder holds a checkpoint of a different configuration.
 */
export async function train(config: TrainConfig, deps: TrainDeps): Promise<TrainSummary> {
  const { evaluator, paths } = deps;
  const shape = networkShape(config);
  const stages = stagesFor(config);
  const lastStage = stages.length - 1;
  const saved = loadCheckpoint(paths);
  if (saved !== null && !sameConfig(saved.config, config)) {
    throw new Error(
      `${paths.dir} holds a run with a different configuration; pick another --run name`,
    );
  }

  let rng: Rng;
  let population: Float64Array[];
  let generation: number;
  let stage: number;
  let best: BestRecord | null;
  let seconds: number;
  if (saved === null) {
    rng = new Rng(config.seed);
    population = Array.from(
      { length: config.ga.population },
      () => randomGenome(shape, rng).weights,
    );
    generation = 0;
    stage = 0;
    best = null;
    seconds = 0;
  } else {
    rng = Rng.fromState(saved.rng);
    population = saved.population.map((weights) => Float64Array.from(weights));
    ({ generation, stage, best, seconds } = saved);
    trimHistory(paths, generation);
  }
  deps.log(
    `${saved === null ? 'new run' : `resuming at generation ${generation}`} in ${paths.dir}: ` +
      `${config.ga.population} networks × ${config.matches} matches, ${evaluator.threads} threads`,
  );

  const validation = validationSpecs(deps.validation, config.validationSeeds, config.maxTicks);
  const records: GenerationRecord[] = [];
  while (generation < config.generations) {
    const start = deps.now();
    const current = stages[stage] as Stage;
    const specs = drawScenarios(
      current,
      deps.train,
      config.matches,
      config.maxTicks,
      rng,
      config.rehearsal,
    );
    const stats = await evaluator.evaluate(
      shape,
      population.map((weights) => ({ weights, specs })),
      config.disabled,
    );
    const scores = stats.map((matches) => fitness(matches, config.fitness));
    const order = rank(scores);
    const winRates = stats.map((matches) => tally(matches).wins / matches.length);
    const elites = order.slice(0, Math.max(1, Math.min(config.ga.elites, order.length)));
    const eliteWinRates = elites.map((index) => winRates[index] as number);
    const champion = population[order[0] as number] as Float64Array;
    const all = tally(stats.flat());
    const matchCount = stats.length * specs.length;
    generation++;

    let validationScore: number | null = null;
    let validationWinRate: number | null = null;
    let validationTicks = 0;
    let newBest = false;
    if (generation % config.validateEvery === 0 || generation === config.generations) {
      const [played] = await evaluator.evaluate(
        shape,
        [{ weights: champion, specs: validation }],
        config.disabled,
      );
      const matches = played as NonNullable<typeof played>;
      const result = tally(matches);
      validationScore = fitness(matches, config.fitness);
      validationWinRate = result.wins / matches.length;
      validationTicks = result.ticks;
      if (best === null || validationScore > best.validation) {
        newBest = true;
        best = {
          generation,
          validation: validationScore,
          validationWinRate,
          weights: Array.from(champion),
        };
        writeJson(
          paths.best,
          genomeToJSON(
            { shape, weights: champion },
            { generation, validation: validationScore, validationWinRate, config },
          ),
        );
      }
    }
    if (generation % config.championEvery === 0) {
      writeJson(
        championPath(paths, generation),
        genomeToJSON(
          { shape, weights: champion },
          { generation, stage: current.name, fitness: scores[order[0] as number], config },
        ),
      );
    }

    if (stage < lastStage && readyToAdvance(eliteWinRates, config.advanceAt)) {
      stage++;
    }
    population = nextGeneration(population, scores, shape, config.ga, rng);
    const elapsed = (deps.now() - start) / 1000;
    seconds += elapsed;

    const record: GenerationRecord = {
      generation,
      stage: current.name,
      bestFitness: scores[order[0] as number] as number,
      meanFitness: scores.reduce((sum, score) => sum + score, 0) / scores.length,
      eliteWinRate: eliteWinRates.reduce((sum, rate) => sum + rate, 0) / eliteWinRates.length,
      winRate: all.wins / matchCount,
      friendlyKillsPerMatch: all.friendlyKills / matchCount,
      selfKillsPerMatch: all.selfKills / matchCount,
      ticks: all.ticks + validationTicks,
      seconds: elapsed,
      validation: validationScore,
      validationWinRate,
      newBest,
    };
    records.push(record);
    appendHistory(paths, record);
    const line = formatProgress(record, config.generations, stages, seconds / generation);
    deps.log(line);
    appendProgress(paths, line);
    saveCheckpoint(paths, {
      format: RUN_FORMAT,
      config,
      generation,
      stage,
      rng: rng.state(),
      population: population.map((weights) => Array.from(weights)),
      best,
      seconds,
    });
  }
  return { generations: generation, resumed: saved !== null, best, records };
}
