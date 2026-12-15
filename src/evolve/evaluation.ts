/**
 * The evaluation protocol: fixed scenarios on the test levels, and the summaries reports are built from.
 *
 * @remarks
 * A policy is measured on **every test level × every rule-bot tier × `seeds` seeds**
 * ({@link testSpecs}). The test levels are never used in training or for picking a champion, and
 * the seeds start at {@link TEST_SEED}, far from the seeds training and validation use. Every
 * policy (each champion, each baseline) plays exactly the same scenarios.
 *
 * {@link summarize} turns a list of matches into counts and rates with Wilson intervals;
 * {@link report} splits them by opponent and by duel/team level; {@link acrossSeeds} combines the
 * champions of several training seeds: the win rate of each seed, their mean and standard
 * deviation (how much the result depends on the training seed) and the pooled rate over all
 * matches with its interval (how precisely each policy was measured).
 *
 * @packageDocumentation
 */

import type { BrainName, RuleBrain } from '../ai/bots.ts';
import type { Genome } from '../ai/genome.ts';
import type { Policy } from '../ai/policy.ts';
import type { SensorGroup } from '../ai/sensors.ts';
import type { Level } from '../engine/level.ts';
import type { GenerationRecord } from './checkpoint.ts';
import { RULE_TIERS } from './curriculum.ts';
import { indexLevels, playScenario, resolveScenario } from './harness.ts';
import type { MatchStats, ScenarioSpec } from './harness.ts';
import type { Evaluator } from './pool.ts';
import { isTeamLevel } from './levels.ts';
import { mean, standardDeviation, wilson } from './stats.ts';
import type { Proportion } from './stats.ts';

/** The stand-ins a policy is measured against, weakest first. */
export const TEST_OPPONENTS: readonly RuleBrain[] = RULE_TIERS;

/** First seed of the test matches. */
export const TEST_SEED = 500_001;

/**
 * The test scenarios: every level × opponent × seed.
 *
 * @param levels - Test levels.
 * @param opponents - Stand-in brains.
 * @param seeds - Seeds per level and opponent.
 * @param maxTicks - Tick limit.
 * @returns The scenarios, level by level, then opponent, then seed.
 */
export function testSpecs(
  levels: readonly Level[],
  opponents: readonly BrainName[],
  seeds: number,
  maxTicks: number,
): ScenarioSpec[] {
  return levels.flatMap((level) =>
    opponents.flatMap((opponent) =>
      Array.from({ length: seeds }, (_, i) => ({
        levelId: level.id,
        opponent,
        seed: TEST_SEED + i,
        maxTicks,
      })),
    ),
  );
}

/** Counts and rates of a set of matches. */
export interface OutcomeSummary {
  /** Matches. */
  readonly matches: number;
  /** Wins of the policy, with the interval. */
  readonly wins: Proportion;
  /** Draws (tick limit reached). */
  readonly draws: number;
  /** Losses. */
  readonly losses: number;
  /** Allies destroyed by the policy's tanks, per match. */
  readonly friendlyKillsPerMatch: number;
  /** Self-destructions, per match. */
  readonly selfKillsPerMatch: number;
}

/**
 * Summarise matches.
 *
 * @param matches - The matches.
 * @returns Counts, win rate with its Wilson interval, friendly fire per match (0 with no match).
 */
export function summarize(matches: readonly MatchStats[]): OutcomeSummary {
  const count = matches.length;
  const wins = matches.filter((m) => m.outcome === 'win').length;
  /**
   * A total divided by the match count.
   *
   * @param total - The total.
   * @returns It per match, 0 with no match.
   */
  const perMatch = (total: number): number => (count === 0 ? 0 : total / count);
  return {
    matches: count,
    wins: wilson(wins, count),
    draws: matches.filter((m) => m.outcome === 'draw').length,
    losses: matches.filter((m) => m.outcome === 'loss').length,
    friendlyKillsPerMatch: perMatch(matches.reduce((sum, m) => sum + m.friendlyKills, 0)),
    selfKillsPerMatch: perMatch(matches.reduce((sum, m) => sum + m.selfKills, 0)),
  };
}

/** A policy's results on the test scenarios. */
export interface PolicyReport {
  /** Every match. */
  readonly overall: OutcomeSummary;
  /** By stand-in brain. */
  readonly byOpponent: Readonly<Record<string, OutcomeSummary>>;
  /** Duel levels only. */
  readonly duels: OutcomeSummary;
  /** Team levels only (where friendly fire can happen). */
  readonly teams: OutcomeSummary;
}

/**
 * Split a policy's matches into a report.
 *
 * @param specs - The scenarios, in the order played.
 * @param matches - The statistics, one per scenario.
 * @param levels - The levels the specs refer to (to tell team levels).
 * @returns The report.
 * @throws RangeError if the two lists differ in length.
 */
export function report(
  specs: readonly ScenarioSpec[],
  matches: readonly MatchStats[],
  levels: readonly Level[],
): PolicyReport {
  if (specs.length !== matches.length) {
    throw new RangeError(`${specs.length} scenarios but ${matches.length} results`);
  }
  const teamIds = new Set(levels.filter(isTeamLevel).map((level) => level.id));
  /**
   * The matches whose scenario passes a test.
   *
   * @param keep - The test.
   * @returns Those matches.
   */
  const pick = (keep: (spec: ScenarioSpec) => boolean): MatchStats[] =>
    matches.filter((_, i) => keep(specs[i] as ScenarioSpec));
  const opponents = [...new Set(specs.map((spec) => spec.opponent))];
  return {
    overall: summarize(matches),
    byOpponent: Object.fromEntries(
      opponents.map((opponent) => [
        opponent,
        summarize(pick((spec) => spec.opponent === opponent)),
      ]),
    ),
    duels: summarize(pick((spec) => !teamIds.has(spec.levelId))),
    teams: summarize(pick((spec) => teamIds.has(spec.levelId))),
  };
}

/** One metric over the champions of several training seeds. */
export interface SeedSpread {
  /** Win rate of each seed's champion. */
  readonly perSeed: readonly number[];
  /** Their mean. */
  readonly mean: number;
  /** Their sample standard deviation. */
  readonly sd: number;
  /** All matches of all seeds pooled, with the Wilson interval. */
  readonly pooled: Proportion;
}

/**
 * Combine one summary across seeds.
 *
 * @param summaries - The same summary (e.g. "vs warden") of each seed's champion.
 * @returns Per-seed win rates, mean, standard deviation and the pooled rate.
 */
export function acrossSeeds(summaries: readonly OutcomeSummary[]): SeedSpread {
  const rates = summaries.map((summary) => summary.wins.rate);
  return {
    perSeed: rates,
    mean: mean(rates),
    sd: standardDeviation(rates),
    pooled: wilson(
      summaries.reduce((sum, summary) => sum + summary.wins.successes, 0),
      summaries.reduce((sum, summary) => sum + summary.matches, 0),
    ),
  };
}

/** One point of a training curve. */
export interface CurvePoint {
  /** Generation. */
  readonly generation: number;
  /** Curriculum stage. */
  readonly stage: string;
  /** Best fitness of the generation. */
  readonly best: number;
  /** Mean fitness. */
  readonly mean: number;
  /** Elite win rate in training. */
  readonly eliteWinRate: number;
}

/**
 * Thin a run's history to a curve.
 *
 * @param history - The run's records.
 * @param every - Keep one generation in this many (and always the last).
 * @returns The curve.
 */
export function curve(history: readonly GenerationRecord[], every: number): CurvePoint[] {
  return history
    .filter((record, i) => record.generation % every === 0 || i === history.length - 1)
    .map((record) => ({
      generation: record.generation,
      stage: record.stage,
      best: record.bestFitness,
      mean: record.meanFitness,
      eliteWinRate: record.eliteWinRate,
    }));
}

/**
 * Play a network through scenarios on every thread of an evaluator.
 *
 * @remarks
 * One network is one job, which a single worker would play alone; the scenarios are cut into
 * `chunks` jobs of the same network so every thread gets work, and the results are put back in
 * scenario order.
 *
 * @param evaluator - Plays the jobs.
 * @param genome - The network.
 * @param disabled - Sensor groups it was trained without.
 * @param specs - The scenarios.
 * @param chunks - Jobs to cut them into (default: 4 per thread).
 * @returns One {@link MatchStats} per scenario, in order.
 */
export async function playNetwork(
  evaluator: Evaluator,
  genome: Genome,
  disabled: readonly SensorGroup[],
  specs: readonly ScenarioSpec[],
  chunks = evaluator.threads * 4,
): Promise<MatchStats[]> {
  const size = Math.max(1, Math.ceil(specs.length / chunks));
  const jobs = [];
  for (let start = 0; start < specs.length; start += size) {
    jobs.push({ weights: genome.weights, specs: specs.slice(start, start + size) });
  }
  const results = await evaluator.evaluate(genome.shape, jobs, disabled);
  return results.flat();
}

/**
 * Play any policy (rule bots, baselines) through scenarios in this thread.
 *
 * @param policy - The policy driving the enemy side.
 * @param specs - The scenarios.
 * @param levels - The levels they refer to.
 * @returns One {@link MatchStats} per scenario, in order.
 */
export function playPolicy(
  policy: Policy,
  specs: readonly ScenarioSpec[],
  levels: readonly Level[],
): MatchStats[] {
  const index = indexLevels(levels);
  return specs.map((spec) => playScenario(policy, resolveScenario(spec, index)));
}
