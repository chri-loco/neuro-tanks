/**
 * Genomes: the network shape plus its flat weights, their random start and their JSON form.
 *
 * @remarks
 * A genome is exactly what the genetic algorithm evolves and what the game loads. On disk it is a
 * small JSON document with a format tag, the shape, the weights as plain numbers (JSON keeps every
 * double exactly) and free-form metadata (run, generation, fitness). {@link parseGenome} validates
 * all of it, so a damaged file is an error with a message, never a broken enemy.
 *
 * @packageDocumentation
 */

import type { Rng } from '../engine/rng.ts';
import { layerSizes, parameterCount } from './mlp.ts';
import type { MlpShape } from './mlp.ts';
import { SENSOR_COUNT } from './sensors.ts';

/** Format tag of genome files. */
export const GENOME_FORMAT = 'neuro-tanks-genome/1';

/** Outputs of every policy network: move X, move Y, turret, fire, mine. */
export const OUTPUT_COUNT = 5;

/** The network every evolved tank uses unless a run says otherwise. */
export const DEFAULT_SHAPE: MlpShape = {
  inputs: SENSOR_COUNT,
  hidden: [16],
  outputs: OUTPUT_COUNT,
};

/** A network shape and its weights. */
export interface Genome {
  /** Layer sizes. */
  readonly shape: MlpShape;
  /** Flat weights, neuron by neuron (see `src/ai/mlp.ts`). */
  readonly weights: Float64Array;
}

/** A genome as stored in JSON. */
export interface GenomeFile {
  /** Always {@link GENOME_FORMAT}. */
  readonly format: string;
  /** Layer sizes. */
  readonly shape: MlpShape;
  /** Weights. */
  readonly weights: number[];
  /** Where it came from (run, generation, fitness…). */
  readonly meta: Readonly<Record<string, unknown>>;
}

/** Raised when genome data is malformed. */
export class GenomeError extends Error {
  /**
   * Create the error.
   *
   * @param message - What is wrong.
   */
  constructor(message: string) {
    super(`genome: ${message}`);
    this.name = 'GenomeError';
  }
}

/**
 * A random genome: each layer's weights and biases uniform in ±√(6 / (fan-in + fan-out)).
 *
 * @param shape - Layer sizes.
 * @param rng - Generator.
 * @returns The genome.
 */
export function randomGenome(shape: MlpShape, rng: Rng): Genome {
  const weights = new Float64Array(parameterCount(shape));
  const sizes = layerSizes(shape);
  let w = 0;
  for (let l = 1; l < sizes.length; l++) {
    const fanIn = sizes[l - 1] as number;
    const fanOut = sizes[l] as number;
    const limit = Math.sqrt(6 / (fanIn + fanOut));
    for (let k = 0; k < fanOut * (fanIn + 1); k++) {
      weights[w++] = rng.nextRange(-limit, limit);
    }
  }
  return { shape, weights };
}

/**
 * The JSON form of a genome.
 *
 * @param genome - The genome.
 * @param meta - Metadata to store with it.
 * @returns A plain object ready for `JSON.stringify`.
 */
export function genomeToJSON(genome: Genome, meta: Record<string, unknown> = {}): GenomeFile {
  return {
    format: GENOME_FORMAT,
    shape: {
      inputs: genome.shape.inputs,
      hidden: [...genome.shape.hidden],
      outputs: genome.shape.outputs,
    },
    weights: Array.from(genome.weights),
    meta,
  };
}

/**
 * Whether a value is a positive integer.
 *
 * @param value - Candidate.
 * @returns `true` for 1, 2, 3…
 */
function isPositiveInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0;
}

/**
 * Validate genome JSON.
 *
 * @param data - Parsed JSON.
 * @returns The genome.
 * @throws GenomeError if the format tag, the shape or the weights are wrong.
 */
export function parseGenome(data: unknown): Genome {
  if (typeof data !== 'object' || data === null) {
    throw new GenomeError('not an object');
  }
  const record = data as Record<string, unknown>;
  if (record['format'] !== GENOME_FORMAT) {
    throw new GenomeError(`format must be "${GENOME_FORMAT}"`);
  }
  const shape = record['shape'] as Record<string, unknown> | null | undefined;
  const hidden = shape?.['hidden'];
  if (
    !isPositiveInt(shape?.['inputs']) ||
    !isPositiveInt(shape['outputs']) ||
    !Array.isArray(hidden) ||
    !hidden.every(isPositiveInt)
  ) {
    throw new GenomeError('shape needs positive integer inputs, outputs and hidden sizes');
  }
  const parsed: MlpShape = { inputs: shape['inputs'], hidden, outputs: shape['outputs'] };
  const weights = record['weights'];
  if (
    !Array.isArray(weights) ||
    !weights.every((w) => typeof w === 'number' && Number.isFinite(w))
  ) {
    throw new GenomeError('weights must be finite numbers');
  }
  if (weights.length !== parameterCount(parsed)) {
    throw new GenomeError(`expected ${parameterCount(parsed)} weights, got ${weights.length}`);
  }
  return { shape: parsed, weights: Float64Array.from(weights as number[]) };
}
