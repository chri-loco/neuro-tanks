/**
 * The three in-game difficulties: picking champions of different strength, and proving the order.
 *
 * @remarks
 * Candidates are the champion snapshots of the main runs (every 10 generations, plus each run's
 * best), each scored by its win rate on the **validation** levels against every tier. Hard is the
 * best candidate; Easy and Medium are the candidates closest to {@link DIFFICULTY_TARGETS} of
 * Hard's rate (40% and 70%). Picking on validation keeps the test levels clean for the report.
 *
 * {@link crossPlay} then pits the three against each other on the duel test levels, both on the
 * `neuro` chassis, every seed played twice with the sides swapped: Easy < Medium < Hard has to
 * show in the matrix, not be assumed.
 *
 * @packageDocumentation
 */

import type { Policy } from '../ai/policy.ts';
import type { Level } from '../engine/level.ts';
import { playDuel } from './harness.ts';

/** Difficulty names, easiest first. */
export const DIFFICULTIES = ['easy', 'medium', 'hard'] as const;

/** One of {@link DIFFICULTIES}. */
export type Difficulty = (typeof DIFFICULTIES)[number];

/** Validation win rate aimed at, as a share of Hard's. */
export const DIFFICULTY_TARGETS: Readonly<Record<Difficulty, number>> = {
  easy: 0.4,
  medium: 0.7,
  hard: 1,
};

/** A champion snapshot with its validation score. */
export interface Candidate {
  /** Run it comes from. */
  readonly run: string;
  /** Generation. */
  readonly generation: number;
  /** Win rate on the validation levels against every tier. */
  readonly score: number;
}

/**
 * Pick the three difficulties.
 *
 * @param candidates - Scored snapshots (at least three).
 * @returns Hard = best score; Easy and Medium = closest to their target, all three distinct; ties
 * go to the earlier generation, then to list order.
 * @throws RangeError with fewer than three candidates.
 */
export function pickDifficulties<T extends Candidate>(
  candidates: readonly T[],
): Record<Difficulty, T> {
  if (candidates.length < 3) {
    throw new RangeError(`need at least 3 candidates, got ${candidates.length}`);
  }
  /**
   * The candidate minimising a cost; ties by generation, then list order.
   *
   * @param pool - Candidates to choose from.
   * @param cost - Lower is better.
   * @returns The chosen one.
   */
  const best = (pool: readonly T[], cost: (c: T) => number): T =>
    pool.reduce((a, b) => {
      const d = cost(b) - cost(a);
      return d < 0 || (d === 0 && b.generation < a.generation) ? b : a;
    });
  const hard = best(candidates, (c) => -c.score);
  const rest = candidates.filter((c) => c !== hard);
  const medium = best(rest, (c) => Math.abs(c.score - DIFFICULTY_TARGETS.medium * hard.score));
  const easy = best(
    rest.filter((c) => c !== medium),
    (c) => Math.abs(c.score - DIFFICULTY_TARGETS.easy * hard.score),
  );
  return { easy, medium, hard };
}

/** Results of the round robin. */
export interface CrossPlay {
  /** `wins[i][j]`: share of the matches between i and j won by i (the diagonal stays 0). */
  readonly wins: number[][];
  /** `draws[i][j]`: share drawn. */
  readonly draws: number[][];
  /** Matches per pair. */
  readonly matchesPerPair: number;
}

/**
 * Round robin between policies on duel levels, each seed played from both sides.
 *
 * @param policies - The players.
 * @param levels - Duel levels (point-symmetric).
 * @param seeds - Seeds per level.
 * @param firstSeed - First seed.
 * @param maxTicks - Tick limit.
 * @returns Win and draw shares for every pair of different policies.
 */
export function crossPlay(
  policies: readonly Policy[],
  levels: readonly Level[],
  seeds: number,
  firstSeed: number,
  maxTicks: number,
): CrossPlay {
  const n = policies.length;
  const wins = Array.from({ length: n }, () => new Array<number>(n).fill(0));
  const draws = Array.from({ length: n }, () => new Array<number>(n).fill(0));
  const matchesPerPair = levels.length * seeds * 2;
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const a = policies[i] as Policy;
      const b = policies[j] as Policy;
      let winsA = 0;
      let winsB = 0;
      for (const level of levels) {
        for (let k = 0; k < seeds; k++) {
          const seed = firstSeed + k;
          const first = playDuel(a, b, level, seed, maxTicks);
          const second = playDuel(b, a, level, seed, maxTicks);
          winsA += Number(first === 'win') + Number(second === 'loss');
          winsB += Number(first === 'loss') + Number(second === 'win');
        }
      }
      const drawn = (matchesPerPair - winsA - winsB) / matchesPerPair;
      (wins[i] as number[])[j] = winsA / matchesPerPair;
      (wins[j] as number[])[i] = winsB / matchesPerPair;
      (draws[i] as number[])[j] = drawn;
      (draws[j] as number[])[i] = drawn;
    }
  }
  return { wins, draws, matchesPerPair };
}
