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
 * | friendly kill | −0.75 each: almost as bad as losing                                     |
 * | self kill     | −0.5 each                                                               |
 *
 * Firing is not rewarded by itself. The approach term is a small nudge that gets a random first
 * generation looking for the opponent; it cannot outweigh a win. Fitness is the mean over matches.
 *
 * @packageDocumentation
 */

import type { MatchStats, Outcome } from './harness.ts';

/** Weights of the fitness terms. */
export const FITNESS_WEIGHTS = {
  win: 1,
  speed: 0.25,
  draw: 0.2,
  approach: 0.1,
  approachRange: 600,
  friendlyKill: -0.75,
  selfKill: -0.5,
} as const;

/**
 * Score of one match.
 *
 * @param stats - The match statistics.
 * @returns The score (higher is better).
 */
export function matchScore(stats: MatchStats): number {
  const w = FITNESS_WEIGHTS;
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
 * @returns The mean match score.
 */
export function fitness(matches: readonly MatchStats[]): number {
  return matches.reduce((sum, stats) => sum + matchScore(stats), 0) / matches.length;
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
