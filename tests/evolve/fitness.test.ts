import { describe, expect, it } from 'vitest';

import { fitness, FITNESS_WEIGHTS, matchScore, tally } from '../../src/evolve/fitness.ts';
import type { MatchStats } from '../../src/evolve/harness.ts';

/**
 * Match statistics with defaults: a draw that never got close.
 *
 * @param fields - Fields to override.
 * @returns The statistics.
 */
function stats(fields: Partial<MatchStats>): MatchStats {
  return {
    outcome: 'draw',
    ticks: 1000,
    maxTicks: 1000,
    team: 1,
    survivors: 1,
    friendlyKills: 0,
    selfKills: 0,
    shots: 0,
    closest: Infinity,
    ...fields,
  };
}

describe('matchScore', () => {
  it('ranks a fast win over a slow win over a draw over a loss', () => {
    const fast = matchScore(stats({ outcome: 'win', ticks: 100 }));
    const slow = matchScore(stats({ outcome: 'win', ticks: 1000 }));
    const draw = matchScore(stats({}));
    const loss = matchScore(stats({ outcome: 'loss', ticks: 50 }));
    expect(fast).toBeCloseTo(1 + 0.25 * 0.9, 12);
    expect(slow).toBe(1);
    expect(draw).toBe(FITNESS_WEIGHTS.draw);
    expect(loss).toBe(0);
  });

  it('adds a small approach bonus that cannot beat a win', () => {
    expect(matchScore(stats({ outcome: 'loss', closest: 0 }))).toBeCloseTo(0.1, 12);
    expect(matchScore(stats({ outcome: 'loss', closest: 300 }))).toBeCloseTo(0.05, 12);
    expect(matchScore(stats({ outcome: 'loss', closest: 900 }))).toBe(0);
    expect(matchScore(stats({ outcome: 'draw', closest: 0 }))).toBeLessThan(1);
  });

  it('punishes friendly fire and self-destruction, firing earns nothing', () => {
    const base = stats({ outcome: 'win' });
    // A friendly kill wipes out a win and more.
    expect(matchScore({ ...base, friendlyKills: 1 })).toBeCloseTo(-0.5, 12);
    expect(matchScore({ ...base, selfKills: 1 })).toBeCloseTo(0.5, 12);
    expect(matchScore({ ...base, shots: 40 })).toBe(matchScore(base));
  });
});

describe('fitness and tally', () => {
  it('averages match scores and counts outcomes', () => {
    const matches = [
      stats({ outcome: 'win', ticks: 1000 }),
      stats({ outcome: 'loss', ticks: 200, friendlyKills: 1, selfKills: 1 }),
      stats({}),
    ];
    expect(fitness(matches)).toBeCloseTo((1 - 2 + 0.2) / 3, 12);
    const lenient = { ...FITNESS_WEIGHTS, friendlyKill: 0, selfKill: 0 };
    expect(fitness(matches, lenient)).toBeCloseTo(1.2 / 3, 12);
    expect(matchScore(stats({ outcome: 'win' }), { ...lenient, win: 3 })).toBe(3);
    expect(tally(matches)).toEqual({
      wins: 1,
      draws: 1,
      losses: 1,
      friendlyKills: 1,
      selfKills: 1,
      ticks: 2200,
    });
  });
});
