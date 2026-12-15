import { describe, expect, it } from 'vitest';

import { DEFAULT_SHAPE, randomGenome } from '../../src/ai/genome.ts';
import { parameterCount } from '../../src/ai/mlp.ts';
import { decodeAction, neuralController, neuralPolicy, rulePolicy } from '../../src/ai/policy.ts';
import { SENSOR_COUNT } from '../../src/ai/sensors.ts';
import { Rng } from '../../src/engine/rng.ts';
import { makeWorld, tank } from '../engine/fixtures.ts';

/**
 * A network whose only non-zero parameters are the output biases.
 *
 * @param biases - One bias per output.
 * @returns Its weights.
 */
function biasOnly(biases: number[]): Float64Array {
  const weights = new Float64Array(parameterCount(DEFAULT_SHAPE));
  const hidden = DEFAULT_SHAPE.hidden[0] as number;
  const outputStart = hidden * (SENSOR_COUNT + 1);
  biases.forEach((bias, k) => {
    weights[outputStart + k * (hidden + 1)] = bias;
  });
  return weights;
}

describe('decodeAction', () => {
  it('passes movement and turret through and thresholds the triggers at zero', () => {
    expect(decodeAction([0.5, -0.25, 1, 0.01, -0.01])).toEqual({
      moveX: 0.5,
      moveY: -0.25,
      turret: 1,
      fire: true,
      mine: false,
    });
    expect(decodeAction([0, 0, 0, 0, 0.3])).toMatchObject({ fire: false, mine: true });
  });
});

describe('neural policies', () => {
  it('drive a tank from the network outputs', () => {
    const world = makeWorld();
    const weights = biasOnly([2, -2, 0.5, 1, -1]);
    const controller = neuralController({ shape: DEFAULT_SHAPE, weights });
    const action = controller(world, tank(world, 1));
    expect(action.moveX).toBeGreaterThan(0.9);
    expect(action.moveY).toBeLessThan(-0.9);
    expect(action.turret).toBeGreaterThan(0);
    expect(action.fire).toBe(true);
    expect(action.mine).toBe(false);
  });

  it('give each tank its own controller and ignore the seed', () => {
    const genome = randomGenome(DEFAULT_SHAPE, new Rng(3));
    const policy = neuralPolicy('net', genome, ['rays']);
    expect(policy.name).toBe('net');
    const world = makeWorld();
    const a = policy.create(1);
    const b = policy.create(2);
    expect(a).not.toBe(b);
    expect(a(world, tank(world, 1))).toEqual(b(world, tank(world, 1)));
  });

  it('refuse a network that does not match the sensors', () => {
    const shape = { inputs: SENSOR_COUNT - 1, hidden: [4], outputs: 5 };
    const weights = new Float64Array(parameterCount(shape));
    expect(() => neuralController({ shape, weights })).toThrow(RangeError);
    const fewOutputs = { inputs: SENSOR_COUNT, hidden: [4], outputs: 4 };
    expect(() =>
      neuralController({
        shape: fewOutputs,
        weights: new Float64Array(parameterCount(fewOutputs)),
      }),
    ).toThrow(/32 inputs to 5 outputs/);
  });
});

describe('rulePolicy', () => {
  it('wraps a rule bot under its brain name', () => {
    const policy = rulePolicy('sentry');
    expect(policy.name).toBe('sentry');
    const world = makeWorld();
    const action = policy.create(1)(world, tank(world, 1));
    expect(typeof action.fire).toBe('boolean');
  });
});
