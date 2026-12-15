/**
 * Small statistics for reports: Wilson score intervals, mean and standard deviation.
 *
 * @remarks
 * A win rate measured on n matches is a binomial proportion. The Wilson score interval stays
 * inside [0, 1] and behaves well near 0 and 1 and for small n, where the textbook "p ± 1.96·√(p(1−p)/n)"
 * collapses to a zero-width interval (0 wins out of 20 would read as "exactly 0%"). Every win rate
 * in `evals/results` carries its interval and the number of matches behind it.
 *
 * @packageDocumentation
 */

/** z for a two-sided 95% interval. */
export const Z95 = 1.959963984540054;

/** A proportion with its confidence interval. */
export interface Proportion {
  /** Successes. */
  readonly successes: number;
  /** Trials. */
  readonly trials: number;
  /** successes / trials (0 when there are no trials). */
  readonly rate: number;
  /** Lower bound of the interval. */
  readonly low: number;
  /** Upper bound of the interval. */
  readonly high: number;
}

/**
 * Wilson score interval of a proportion.
 *
 * @param successes - Successes (0 ≤ successes ≤ trials).
 * @param trials - Trials.
 * @param z - Normal quantile (default 95%).
 * @returns The proportion and its interval; with no trials the interval is [0, 1].
 * @throws RangeError if the counts are not consistent non-negative integers.
 */
export function wilson(successes: number, trials: number, z = Z95): Proportion {
  if (
    !Number.isInteger(successes) ||
    !Number.isInteger(trials) ||
    successes < 0 ||
    successes > trials
  ) {
    throw new RangeError(`need 0 ≤ successes ≤ trials as integers, got ${successes}/${trials}`);
  }
  if (trials === 0) {
    return { successes, trials, rate: 0, low: 0, high: 1 };
  }
  const p = successes / trials;
  const z2 = z * z;
  const denominator = 1 + z2 / trials;
  const centre = (p + z2 / (2 * trials)) / denominator;
  const half = (z * Math.sqrt((p * (1 - p)) / trials + z2 / (4 * trials * trials))) / denominator;
  return {
    successes,
    trials,
    rate: p,
    low: Math.max(0, centre - half),
    high: Math.min(1, centre + half),
  };
}

/**
 * Arithmetic mean.
 *
 * @param values - At least one value.
 * @returns The mean.
 */
export function mean(values: readonly number[]): number {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

/**
 * Sample standard deviation (n − 1 in the denominator).
 *
 * @param values - The values.
 * @returns The standard deviation; 0 with fewer than two values.
 */
export function standardDeviation(values: readonly number[]): number {
  if (values.length < 2) {
    return 0;
  }
  const m = mean(values);
  return Math.sqrt(
    values.reduce((sum, value) => sum + (value - m) * (value - m), 0) / (values.length - 1),
  );
}
