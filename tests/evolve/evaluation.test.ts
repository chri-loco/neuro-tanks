import { describe, expect, it } from 'vitest';

import { DEFAULT_SHAPE, randomGenome } from '../../src/ai/genome.ts';
import { rulePolicy } from '../../src/ai/policy.ts';
import { Rng } from '../../src/engine/rng.ts';
import type { GenerationRecord } from '../../src/evolve/checkpoint.ts';
import {
  acrossSeeds,
  curve,
  playNetwork,
  playPolicy,
  report,
  summarize,
  TEST_OPPONENTS,
  TEST_SEED,
  testSpecs,
} from '../../src/evolve/evaluation.ts';
import { evaluateWeights, indexLevels } from '../../src/evolve/harness.ts';
import type { MatchStats, Outcome } from '../../src/evolve/harness.ts';
import { localEvaluator } from '../../src/evolve/pool.ts';
import { makeLevel, MIXED, OPEN } from '../engine/fixtures.ts';

const DUEL = makeLevel(OPEN, ['neuro'], 'duel');
const TEAM = makeLevel(MIXED, ['neuro', 'neuro'], 'team');

/**
 * Match statistics with an outcome and friendly fire.
 *
 * @param outcome - Result.
 * @param friendlyKills - Allies destroyed.
 * @param selfKills - Self-destructions.
 * @returns The statistics.
 */
function match(outcome: Outcome, friendlyKills = 0, selfKills = 0): MatchStats {
  return {
    outcome,
    ticks: 100,
    maxTicks: 1000,
    team: 1,
    survivors: 1,
    friendlyKills,
    selfKills,
    shots: 0,
    closest: 50,
  };
}

describe('testSpecs', () => {
  it('crosses every level, opponent and seed, with seeds far from training', () => {
    const specs = testSpecs([DUEL, TEAM], TEST_OPPONENTS, 3, 900);
    expect(specs).toHaveLength(2 * 4 * 3);
    expect(specs[0]).toEqual({
      levelId: 'duel',
      opponent: 'sentry',
      seed: TEST_SEED,
      maxTicks: 900,
    });
    expect(specs[3]).toMatchObject({ levelId: 'duel', opponent: 'rover', seed: TEST_SEED });
    expect(specs.at(-1)).toMatchObject({
      levelId: 'team',
      opponent: 'warden',
      seed: TEST_SEED + 2,
    });
    expect(TEST_OPPONENTS).toEqual(['sentry', 'rover', 'lancer', 'warden']);
  });
});

describe('summaries', () => {
  it('count outcomes, friendly fire per match and the win interval', () => {
    const summary = summarize([match('win', 1), match('loss', 0, 1), match('draw'), match('win')]);
    expect(summary).toMatchObject({ matches: 4, draws: 1, losses: 1 });
    expect(summary.wins.rate).toBe(0.5);
    expect(summary.friendlyKillsPerMatch).toBe(0.25);
    expect(summary.selfKillsPerMatch).toBe(0.25);
    const empty = summarize([]);
    expect(empty.friendlyKillsPerMatch).toBe(0);
    expect(empty.wins.high).toBe(1);
  });

  it('split a report by opponent and by duel or team level', () => {
    const specs = testSpecs([DUEL, TEAM], ['sentry', 'warden'], 1, 100);
    const matches = [match('win'), match('loss'), match('win', 1), match('win', 1)];
    const r = report(specs, matches, [DUEL, TEAM]);
    expect(r.overall.wins.rate).toBe(0.75);
    expect(r.byOpponent['sentry']?.wins.rate).toBe(1);
    expect(r.byOpponent['warden']?.wins.rate).toBe(0.5);
    expect(r.duels.matches).toBe(2);
    expect(r.teams.friendlyKillsPerMatch).toBe(1);
    expect(() => report(specs, matches.slice(1), [DUEL, TEAM])).toThrow(RangeError);
  });

  it('combine seeds: per-seed rates, mean, spread and the pooled interval', () => {
    const spread = acrossSeeds([
      summarize([match('win'), match('loss')]),
      summarize([match('win'), match('win')]),
    ]);
    expect(spread.perSeed).toEqual([0.5, 1]);
    expect(spread.mean).toBe(0.75);
    expect(spread.sd).toBeCloseTo(Math.sqrt(0.125), 9);
    expect(spread.pooled).toMatchObject({ successes: 3, trials: 4 });
  });
});

describe('curve', () => {
  it('keeps every n-th generation and the last one', () => {
    const history = Array.from({ length: 12 }, (_, i) => ({
      generation: i + 1,
      stage: 'idle',
      bestFitness: i,
      meanFitness: i / 2,
      eliteWinRate: 0.5,
    })) as unknown as GenerationRecord[];
    const points = curve(history, 5);
    expect(points.map((p) => p.generation)).toEqual([5, 10, 12]);
    expect(points[0]).toEqual({
      generation: 5,
      stage: 'idle',
      best: 4,
      mean: 2,
      eliteWinRate: 0.5,
    });
  });
});

describe('playing policies', () => {
  it('spreads a network over jobs and puts the results back in order', async () => {
    const genome = randomGenome(DEFAULT_SHAPE, new Rng(4));
    const specs = testSpecs([DUEL], ['sentry', 'rover'], 3, 120);
    const direct = evaluateWeights(genome.shape, genome.weights, specs, indexLevels([DUEL]));
    const evaluator = localEvaluator([DUEL]);
    expect(await playNetwork(evaluator, genome, [], specs)).toEqual(direct);
    expect(await playNetwork(evaluator, genome, [], specs, 100)).toEqual(direct);
    expect(await playNetwork(evaluator, genome, [], [])).toEqual([]);
  });

  it('plays rule policies in this thread', () => {
    const specs = testSpecs([DUEL], ['idle'], 2, 3000);
    const results = playPolicy(rulePolicy('warden'), specs, [DUEL]);
    expect(results.map((r) => r.outcome)).toEqual(['win', 'win']);
  });
});
