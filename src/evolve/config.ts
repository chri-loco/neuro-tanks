/**
 * The configuration of a training run, with the defaults of `scripts/train.ts`.
 *
 * @remarks
 * Everything that changes what a run computes is here, so a checkpoint can refuse to resume under
 * a different configuration ({@link sameConfig}) and every result can say how it was produced.
 * The ablations of M4 are flags of this object: `curriculum`, `rehearsal`, `teams`, `disabled`, the GA's
 * `crossoverRate`, `population` and `sigma`.
 *
 * @packageDocumentation
 */

import { OUTPUT_COUNT } from '../ai/genome.ts';
import type { MlpShape } from '../ai/mlp.ts';
import { SENSOR_COUNT } from '../ai/sensors.ts';
import type { SensorGroup } from '../ai/sensors.ts';
import { ADVANCE_AT } from './curriculum.ts';
import { FITNESS_WEIGHTS } from './fitness.ts';
import type { FitnessWeights } from './fitness.ts';
import { DEFAULT_GA } from './ga.ts';
import type { GaConfig } from './ga.ts';

/** What a training run computes. */
export interface TrainConfig {
  /** Seed of the run's generator (population, scenarios, GA). */
  readonly seed: number;
  /** Generations to run. */
  readonly generations: number;
  /** Genetic algorithm parameters. */
  readonly ga: GaConfig;
  /** Hidden layer sizes of the networks. */
  readonly hidden: readonly number[];
  /** Matches per individual per generation. */
  readonly matches: number;
  /** Tick limit of a match (60 ticks = 1 s). */
  readonly maxTicks: number;
  /** Validate the generation's best every this many generations (and at the end). */
  readonly validateEvery: number;
  /** Seeds per validation level and rule-bot tier. */
  readonly validationSeeds: number;
  /** Save the generation's best as a champion snapshot every this many generations. */
  readonly championEvery: number;
  /** Walk the curriculum (`false`: start at the last stage). */
  readonly curriculum: boolean;
  /** Mix the bots of earlier stages into later ones. */
  readonly rehearsal: boolean;
  /** Use team levels. */
  readonly teams: boolean;
  /** Sensor groups forced to zero. */
  readonly disabled: readonly SensorGroup[];
  /** Mean elite win rate that advances the curriculum. */
  readonly advanceAt: number;
  /** Weights of the fitness terms. */
  readonly fitness: FitnessWeights;
}

/** Defaults of `scripts/train.ts`. */
export const DEFAULT_TRAIN: TrainConfig = {
  seed: 1,
  generations: 200,
  ga: DEFAULT_GA,
  hidden: [16],
  matches: 8,
  maxTicks: 1800,
  validateEvery: 5,
  validationSeeds: 8,
  championEvery: 10,
  curriculum: true,
  rehearsal: true,
  teams: true,
  disabled: [],
  advanceAt: ADVANCE_AT,
  fitness: FITNESS_WEIGHTS,
};

/**
 * The network shape of a run.
 *
 * @param config - The run configuration.
 * @returns Sensor inputs, the configured hidden layers, five outputs.
 */
export function networkShape(config: TrainConfig): MlpShape {
  return { inputs: SENSOR_COUNT, hidden: [...config.hidden], outputs: OUTPUT_COUNT };
}

/**
 * Whether two configurations compute the same run.
 *
 * @param a - One configuration.
 * @param b - The other.
 * @returns `true` when every field is equal, except `generations` (a run may be extended).
 */
export function sameConfig(a: TrainConfig, b: TrainConfig): boolean {
  return JSON.stringify({ ...a, generations: 0 }) === JSON.stringify({ ...b, generations: 0 });
}
