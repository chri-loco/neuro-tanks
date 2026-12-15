/**
 * The genetic algorithm: elitism, tournament selection, neuron-wise crossover, gaussian mutation.
 *
 * @remarks
 * A generation is a list of flat weight vectors and their fitness. The next one keeps the best
 * `elites` unchanged, then fills the rest with children: a parent picked by tournament (the best of
 * `tournament` random individuals), crossed over with a second one with probability
 * `crossoverRate` (each **neuron** — its bias and incoming weights — comes from one parent or the
 * other, so working feature detectors are not torn apart), then mutated: each weight gets gaussian
 * noise of standard deviation `sigma` with probability `mutationRate`.
 *
 * Small σ and a low rate keep children close to their parents (heredity); elitism means the best
 * fitness seen on a generation's matches is never thrown away.
 *
 * Randomness comes from the engine's seeded `Rng`; gaussian draws use Box–Muller, which needs
 * `Math.log` and `Math.cos`. That is allowed here (training runs only in Node) and keeps a run
 * reproducible on the same Node version.
 *
 * @packageDocumentation
 */

import type { Rng } from '../engine/rng.ts';
import { neuronSpans } from '../ai/mlp.ts';
import type { MlpShape } from '../ai/mlp.ts';

/** Parameters of the genetic algorithm. */
export interface GaConfig {
  /** Individuals per generation. */
  readonly population: number;
  /** Best individuals copied unchanged. */
  readonly elites: number;
  /** Individuals drawn per tournament. */
  readonly tournament: number;
  /** Probability that a child has two parents. */
  readonly crossoverRate: number;
  /** Probability that a weight is mutated. */
  readonly mutationRate: number;
  /** Standard deviation of a mutation. */
  readonly sigma: number;
}

/** Defaults used by `scripts/train.ts`. */
export const DEFAULT_GA: GaConfig = {
  population: 64,
  elites: 4,
  tournament: 4,
  crossoverRate: 0.5,
  mutationRate: 0.1,
  sigma: 0.1,
};

/**
 * A standard normal draw (Box–Muller).
 *
 * @param rng - Generator (two draws).
 * @returns A sample of N(0, 1).
 */
export function gaussian(rng: Rng): number {
  const u = 1 - rng.nextFloat();
  const v = rng.nextFloat();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

/**
 * Indices sorted by fitness, best first; ties keep index order.
 *
 * @param fitness - Fitness per individual.
 * @returns The ranking.
 */
export function rank(fitness: readonly number[]): number[] {
  return fitness
    .map((value, index) => ({ value, index }))
    .sort((a, b) => b.value - a.value || a.index - b.index)
    .map((entry) => entry.index);
}

/**
 * Tournament selection.
 *
 * @param fitness - Fitness per individual.
 * @param size - Individuals drawn (with replacement).
 * @param rng - Generator.
 * @returns Index of the fittest one drawn (the lowest index on ties).
 */
export function tournament(fitness: readonly number[], size: number, rng: Rng): number {
  let best = rng.nextInt(fitness.length);
  for (let i = 1; i < size; i++) {
    const other = rng.nextInt(fitness.length);
    const a = fitness[best] as number;
    const b = fitness[other] as number;
    if (b > a || (b === a && other < best)) {
      best = other;
    }
  }
  return best;
}

/**
 * Neuron-wise uniform crossover.
 *
 * @param a - First parent.
 * @param b - Second parent.
 * @param spans - Neuron spans of the shape (`neuronSpans`).
 * @param rng - Generator (one draw per neuron).
 * @returns The child.
 */
export function crossover(
  a: Float64Array,
  b: Float64Array,
  spans: readonly (readonly [number, number])[],
  rng: Rng,
): Float64Array {
  const child = new Float64Array(a.length);
  for (const [start, width] of spans) {
    const source = rng.nextFloat() < 0.5 ? a : b;
    child.set(source.subarray(start, start + width), start);
  }
  return child;
}

/**
 * Gaussian mutation in place.
 *
 * @param weights - Weights to mutate.
 * @param rate - Probability per weight.
 * @param sigma - Standard deviation.
 * @param rng - Generator.
 */
export function mutate(weights: Float64Array, rate: number, sigma: number, rng: Rng): void {
  for (let i = 0; i < weights.length; i++) {
    if (rng.nextFloat() < rate) {
      weights[i] = (weights[i] as number) + gaussian(rng) * sigma;
    }
  }
}

/**
 * Breed the next generation.
 *
 * @param population - Current weights.
 * @param fitness - Their fitness.
 * @param shape - Network shape (for neuron boundaries).
 * @param config - GA parameters (its `population` sets the size of the result).
 * @param rng - Generator.
 * @returns The new population: the elites first, best first, then the children.
 */
export function nextGeneration(
  population: readonly Float64Array[],
  fitness: readonly number[],
  shape: MlpShape,
  config: GaConfig,
  rng: Rng,
): Float64Array[] {
  const spans = neuronSpans(shape);
  const order = rank(fitness);
  const next: Float64Array[] = order
    .slice(0, Math.min(config.elites, config.population))
    .map((index) => Float64Array.from(population[index] as Float64Array));
  while (next.length < config.population) {
    const a = population[tournament(fitness, config.tournament, rng)] as Float64Array;
    let child: Float64Array;
    if (rng.nextFloat() < config.crossoverRate) {
      const b = population[tournament(fitness, config.tournament, rng)] as Float64Array;
      child = crossover(a, b, spans, rng);
    } else {
      child = Float64Array.from(a);
    }
    mutate(child, config.mutationRate, config.sigma, rng);
    next.push(child);
  }
  return next;
}
