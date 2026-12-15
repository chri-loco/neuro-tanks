import { describe, expect, it } from 'vitest';

import { DEFAULT_SHAPE } from '../../src/ai/genome.ts';
import { parameterCount } from '../../src/ai/mlp.ts';
import { neuralPolicy, rulePolicy } from '../../src/ai/policy.ts';
import {
  evaluateWeights,
  indexLevels,
  playDuel,
  playScenario,
  resolveScenario,
} from '../../src/evolve/harness.ts';
import { makeLevel, OPEN } from '../engine/fixtures.ts';

/** A network that never moves nor fires. */
const STILL = neuralPolicy('still', {
  shape: DEFAULT_SHAPE,
  weights: new Float64Array(parameterCount(DEFAULT_SHAPE)),
});

/** Two enemies in the same open arena. */
const PAIR = [
  '############',
  '#..........#',
  '#.P......E.#',
  '#..........#',
  '#........E.#',
  '#..........#',
  '#..........#',
  '############',
];

describe('playScenario', () => {
  it('reports a win when the enemy side destroys the stand-in', () => {
    const level = makeLevel(OPEN, ['neuro']);
    const result = playScenario(rulePolicy('warden'), {
      level,
      opponent: 'idle',
      seed: 3,
      maxTicks: 3000,
    });
    expect(result.outcome).toBe('win');
    expect(result.ticks).toBeLessThan(3000);
    expect(result.team).toBe(1);
    expect(result.survivors).toBe(1);
    expect(result.shots).toBeGreaterThan(0);
    expect(result.closest).toBeLessThan(400);
  });

  it('reports a loss when the networks are destroyed', () => {
    const level = makeLevel(PAIR, ['neuro', 'neuro']);
    const result = playScenario(STILL, { level, opponent: 'warden', seed: 4, maxTicks: 5000 });
    expect(result.outcome).toBe('loss');
    expect(result.team).toBe(2);
    expect(result.survivors).toBe(0);
    expect(result.shots).toBe(0);
    expect(result.friendlyKills).toBe(0);
  });

  it('reports a draw at the tick limit', () => {
    const level = makeLevel(OPEN, ['neuro']);
    const result = playScenario(STILL, { level, opponent: 'idle', seed: 5, maxTicks: 40 });
    expect(result).toMatchObject({ outcome: 'draw', ticks: 40, maxTicks: 40, survivors: 1 });
  });

  it('counts friendly kills and self kills of the networks', () => {
    const level = makeLevel(PAIR, ['neuro', 'neuro']);
    // A network that always fires straight ahead: on PAIR the bullets bounce around the allies.
    const results = [1, 2, 3, 4, 5, 6, 7, 8].map((seed) =>
      playScenario(rulePolicy('random'), { level, opponent: 'idle', seed, maxTicks: 1200 }),
    );
    const friendly = results.reduce((sum, r) => sum + r.friendlyKills + r.selfKills, 0);
    expect(friendly).toBeGreaterThan(0);
  });
});

describe('scenario specs', () => {
  it('resolve against the levels a thread holds', () => {
    const level = makeLevel(OPEN, ['neuro'], 'arena');
    const index = indexLevels([level]);
    const spec = { levelId: 'arena', opponent: 'idle' as const, seed: 1, maxTicks: 30 };
    expect(resolveScenario(spec, index)).toEqual({
      level,
      opponent: 'idle',
      seed: 1,
      maxTicks: 30,
    });
    expect(() => resolveScenario({ ...spec, levelId: 'nope' }, index)).toThrow(/unknown level/);
  });

  it('play a network through every spec, deterministically', () => {
    const index = indexLevels([makeLevel(OPEN, ['neuro'], 'arena')]);
    const weights = new Float64Array(parameterCount(DEFAULT_SHAPE)).map((_, i) =>
      Math.sin(i * 1.7),
    );
    const specs = [1, 2, 3].map((seed) => ({
      levelId: 'arena',
      opponent: 'sentry' as const,
      seed,
      maxTicks: 300,
    }));
    const first = evaluateWeights(DEFAULT_SHAPE, weights, specs, index);
    expect(first).toHaveLength(3);
    expect(evaluateWeights(DEFAULT_SHAPE, weights, specs, index, [])).toEqual(first);
    const blind = evaluateWeights(DEFAULT_SHAPE, weights, specs, index, ['rays', 'opponent']);
    expect(blind).toHaveLength(3);
  });
});

describe('playDuel', () => {
  it('pits two policies on the neuro chassis and reports for the first one', () => {
    const level = makeLevel(OPEN, ['neuro']);
    expect(playDuel(rulePolicy('warden'), rulePolicy('idle'), level, 1, 3000)).toBe('win');
    expect(playDuel(rulePolicy('idle'), rulePolicy('warden'), level, 1, 3000)).toBe('loss');
    expect(playDuel(STILL, rulePolicy('idle'), level, 1, 30)).toBe('draw');
  });
});
