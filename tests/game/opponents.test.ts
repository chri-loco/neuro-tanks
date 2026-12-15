import { describe, expect, it } from 'vitest';

import { SENSOR_COUNT } from '../../src/ai/sensors.ts';
import {
  enemyController,
  isNeural,
  NETWORKS,
  OPPONENT_LABELS,
  OPPONENT_MODES,
} from '../../src/game/opponents.ts';
import { makeWorld, tank } from '../engine/fixtures.ts';

describe('opponents', () => {
  it('offers rule bots and three bundled networks that fit the sensors', () => {
    expect(OPPONENT_MODES).toEqual(['rules', 'easy', 'medium', 'hard']);
    expect(Object.keys(OPPONENT_LABELS)).toEqual([...OPPONENT_MODES]);
    for (const genome of Object.values(NETWORKS)) {
      expect(genome.shape.inputs).toBe(SENSOR_COUNT);
      expect(genome.shape.outputs).toBe(5);
    }
    expect(NETWORKS.easy.weights).not.toEqual(NETWORKS.hard.weights);
    expect(OPPONENT_MODES.filter(isNeural)).toEqual(['easy', 'medium', 'hard']);
  });

  it('gives each enemy a rule bot or its own copy of the network', () => {
    const world = makeWorld(undefined, { seed: 1, enemyKind: 'neuro' });
    const enemy = tank(world, 1);
    const a = enemyController('hard', enemy, 1);
    const b = enemyController('hard', enemy, 2);
    expect(a).not.toBe(b);
    expect(a(world, enemy)).toEqual(b(world, enemy));
    const bot = enemyController('rules', tank(makeWorld(), 1), 3);
    const rulesWorld = makeWorld();
    expect(typeof bot(rulesWorld, tank(rulesWorld, 1)).fire).toBe('boolean');
  });
});
