/**
 * Policies: anything that can drive a tank for a whole match, rule bot or evolved network.
 *
 * @remarks
 * A {@link Policy} is a factory of {@link Controller}s: each match (and each tank) gets a fresh
 * controller with its own state (a bot's memory and RNG, a network's senses). The evaluation
 * harness, the training loop and the game treat both kinds the same way.
 *
 * A network controller reads the senses, runs the MLP and decodes its five outputs: movement X and
 * Y and turret rate are used as they are (already in [-1, 1]); the trigger and the mine are pulled
 * when their output is above zero.
 *
 * @packageDocumentation
 */

import type { Controller } from '../engine/match.ts';
import type { Action } from '../engine/types.ts';
import { createBot } from './bots.ts';
import type { BrainName } from './bots.ts';
import { OUTPUT_COUNT } from './genome.ts';
import type { Genome } from './genome.ts';
import { Mlp } from './mlp.ts';
import { SENSOR_COUNT, Senses } from './sensors.ts';
import type { SensorGroup } from './sensors.ts';

/** Something that drives tanks. */
export interface Policy {
  /** Name for logs and reports. */
  readonly name: string;
  /**
   * A fresh controller for one tank in one match.
   *
   * @param seed - Seed for any randomness of the controller.
   * @returns The controller.
   */
  create(seed: number): Controller;
}

/**
 * Turn network outputs into an action.
 *
 * @param out - Five outputs in [-1, 1]: move X, move Y, turret, fire, mine.
 * @returns The action.
 */
export function decodeAction(out: ArrayLike<number>): Action {
  return {
    moveX: out[0] as number,
    moveY: out[1] as number,
    turret: out[2] as number,
    fire: (out[3] as number) > 0,
    mine: (out[4] as number) > 0,
  };
}

/**
 * A controller driven by a network.
 *
 * @param genome - The network.
 * @param disabled - Sensor groups forced to zero (ablations).
 * @returns A controller with its own senses: one per tank and per match.
 * @throws RangeError if the network does not take {@link SENSOR_COUNT} inputs and give
 * {@link OUTPUT_COUNT} outputs, or its weights do not fit its shape.
 */
export function neuralController(
  genome: Genome,
  disabled: readonly SensorGroup[] = [],
): Controller {
  if (genome.shape.inputs !== SENSOR_COUNT || genome.shape.outputs !== OUTPUT_COUNT) {
    throw new RangeError(
      `network must map ${SENSOR_COUNT} inputs to ${OUTPUT_COUNT} outputs, got ${genome.shape.inputs} → ${genome.shape.outputs}`,
    );
  }
  const mlp = new Mlp(genome.shape, genome.weights);
  const senses = new Senses(disabled);
  const input = new Float64Array(SENSOR_COUNT);
  return (world, tank) => {
    senses.read(world, tank, input);
    return decodeAction(mlp.forward(input));
  };
}

/**
 * The policy of a rule bot or baseline.
 *
 * @param brain - Which bot.
 * @returns The policy.
 */
export function rulePolicy(brain: BrainName): Policy {
  return { name: brain, create: (seed) => createBot(brain, seed) };
}

/**
 * The policy of an evolved network.
 *
 * @param name - Name for reports.
 * @param genome - The network.
 * @param disabled - Sensor groups forced to zero.
 * @returns The policy (its controllers ignore the seed: a network is deterministic).
 */
export function neuralPolicy(
  name: string,
  genome: Genome,
  disabled: readonly SensorGroup[] = [],
): Policy {
  return { name, create: () => neuralController(genome, disabled) };
}
