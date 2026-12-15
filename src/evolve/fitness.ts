/**
 * Fitness: how good a network was over its matches of a generation.
 *
 * @remarks
 * Per match, for the networks' side:
 *
 * | Term          | Value                                                                   |
 * | ------------- | ----------------------------------------------------------------------- |
 * | win           | 1, plus up to 0.25 for winning early (`0.25 × (1 − ticks / maxTicks)`)  |
 * | draw          | 0.2: below any win, so hiding until the timeout never pays as winning   |
 * | loss          | 0 (losing both sides at once counts as a loss)                          |
 * | approach      | up to 0.1 for getting close to the stand-in (`1 − closest / 600`)        |
 * | friendly kill | −1.5 each: worse than a win is good, so trading an ally for a win never pays |
 * | self kill     | −0.5 each                                                               |
 *
 * Firing is not rewarded by itself. The approach term is a small nudge that gets a random first
 * generation looking for the opponent; it cannot outweigh a win. Fitness is the mean over matches.
 *
 * @packageDocumentation
 */

import type { MatchStats, Outcome } from './harness.ts';

/** Weights of the fitness terms; part of a run's configuration. */
export interface FitnessWeights {
  /** Score of a win. */
  readonly win: number;
  /** Extra score of an instant win, scaled down to 0 at the tick limit. */
  readonly speed: number;
  /** Score of a draw. */
  readonly draw: number;
  /** Extra score for touching the stand-in, scaled down to 0 at `approachRange`. */
  readonly approach: number;
  /** Distance at which the approach term reaches 0. */
  readonly approachRange: number;
  /** Score of each ally destroyed (negative). */
  readonly friendlyKill: number;
  /** Score of destroying oneself (negative). */
  readonly selfKill: number;
}

/** Default weights: a friendly kill costs more than a win gives. */
export const FITNESS_WEIGHTS: FitnessWeights = {
  win: 1,
  speed: 0.25,
  draw: 0.2,
  approach: 0.1,
  approachRange: 600,
  friendlyKill: -1.5,
  selfKill: -0.5,
};

/**
 * Score of one match.
 *
 * @param stats - The match statistics.
 * @param w - Weights of the terms.
 * @returns The score (higher is better).
 */
export function matchScore(stats: MatchStats, w: FitnessWeights = FITNESS_WEIGHTS): number {
  let score = 0;
  if (stats.outcome === 'win') {
    score += w.win + w.speed * (1 - stats.ticks / stats.maxTicks);
  } else if (stats.outcome === 'draw') {
    score += w.draw;
  }
  score += w.approach * Math.max(0, 1 - stats.closest / w.approachRange);
  score += w.friendlyKill * stats.friendlyKills + w.selfKill * stats.selfKills;
  return score;
}

/**
 * Fitness over several matches.
 *
 * @param matches - Statistics of each match (at least one).
 * @param weights - Weights of the terms.
 * @returns The mean match score.
 */
export function fitness(
  matches: readonly MatchStats[],
  weights: FitnessWeights = FITNESS_WEIGHTS,
): number {
  return matches.reduce((sum, stats) => sum + matchScore(stats, weights), 0) / matches.length;
}

/** Totals of a set of matches. */
export interface Tally {
  /** Matches won by the networks. */
  readonly wins: number;
  /** Matches drawn. */
  readonly draws: number;
  /** Matches lost. */
  readonly losses: number;
  /** Allies destroyed by the networks. */
  readonly friendlyKills: number;
  /** Networks that destroyed themselves. */
  readonly selfKills: number;
  /** Ticks simulated. */
  readonly ticks: number;
}

/**
 * Count outcomes and friendly fire over matches.
 *
 * @param matches - Statistics of each match.
 * @returns The totals.
 */
export function tally(matches: readonly MatchStats[]): Tally {
  /**
   * Matches with a given outcome.
   *
   * @param outcome - The outcome to count.
   * @returns How many matches ended that way.
   */
  const count = (outcome: Outcome): number => matches.filter((m) => m.outcome === outcome).length;
  return {
    wins: count('win'),
    draws: count('draw'),
    losses: count('loss'),
    friendlyKills: matches.reduce((sum, m) => sum + m.friendlyKills, 0),
    selfKills: matches.reduce((sum, m) => sum + m.selfKills, 0),
    ticks: matches.reduce((sum, m) => sum + m.ticks, 0),
  };
}
