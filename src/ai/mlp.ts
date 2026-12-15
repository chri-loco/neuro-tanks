/**
 * A small multilayer perceptron: the brain of an evolved tank.
 *
 * @remarks
 * Fully connected layers, a squashing activation on every layer (outputs included, so every output
 * lies in [-1, 1]). The weights are one flat array laid out **neuron by neuron**: for each layer,
 * for each neuron, its bias then one weight per input. That layout lets the genetic algorithm cross
 * over whole neurons (see {@link neuronSpans}).
 *
 * The activation is a rational approximation of `tanh` made only of `+ - * /`, so a forward pass
 * gives the same bits in every JavaScript engine (`Math.tanh` and `Math.exp` do not promise that).
 *
 * @packageDocumentation
 */

/** Layer sizes of a network. */
export interface MlpShape {
  /** Inputs. */
  readonly inputs: number;
  /** Sizes of the hidden layers. */
  readonly hidden: readonly number[];
  /** Outputs. */
  readonly outputs: number;
}

/**
 * Smooth squashing function close to `tanh`: `x (27 + x²) / (27 + 9 x²)` on [-3, 3], ±1 outside.
 *
 * @param x - Pre-activation.
 * @returns A value in [-1, 1], odd and increasing.
 */
export function activate(x: number): number {
  if (x >= 3) {
    return 1;
  }
  if (x <= -3) {
    return -1;
  }
  const x2 = x * x;
  return (x * (27 + x2)) / (27 + 9 * x2);
}

/**
 * Every layer size, inputs first.
 *
 * @param shape - The shape.
 * @returns Sizes from the input layer to the output layer.
 */
export function layerSizes(shape: MlpShape): number[] {
  return [shape.inputs, ...shape.hidden, shape.outputs];
}

/**
 * Number of weights and biases.
 *
 * @param shape - The shape.
 * @returns The length of the weight array.
 */
export function parameterCount(shape: MlpShape): number {
  const sizes = layerSizes(shape);
  let count = 0;
  for (let l = 1; l < sizes.length; l++) {
    count += (sizes[l] as number) * ((sizes[l - 1] as number) + 1);
  }
  return count;
}

/**
 * Where each neuron's parameters lie in the weight array.
 *
 * @param shape - The shape.
 * @returns One `[start, length]` per neuron, in layout order.
 */
export function neuronSpans(shape: MlpShape): [number, number][] {
  const sizes = layerSizes(shape);
  const spans: [number, number][] = [];
  let start = 0;
  for (let l = 1; l < sizes.length; l++) {
    const width = (sizes[l - 1] as number) + 1;
    for (let n = 0; n < (sizes[l] as number); n++) {
      spans.push([start, width]);
      start += width;
    }
  }
  return spans;
}

/** A network with its weights, ready to run. */
export class Mlp {
  /** Layer sizes, inputs first. */
  private readonly sizes: number[];
  /** Flat weights. */
  private readonly weights: Float64Array;
  /** One activation buffer per layer after the input. */
  private readonly buffers: Float64Array[];

  /**
   * Bind weights to a shape.
   *
   * @param shape - Layer sizes.
   * @param weights - Flat weights, {@link parameterCount} long.
   * @throws RangeError if the weight count does not match the shape.
   */
  constructor(shape: MlpShape, weights: Float64Array) {
    const expected = parameterCount(shape);
    if (weights.length !== expected) {
      throw new RangeError(`expected ${expected} weights, got ${weights.length}`);
    }
    this.sizes = layerSizes(shape);
    this.weights = weights;
    this.buffers = this.sizes.slice(1).map((size) => new Float64Array(size));
  }

  /**
   * Run the network.
   *
   * @param input - Input values (at least as many as the input layer; extra ones are ignored).
   * @returns The output activations (a buffer reused by the next call).
   */
  forward(input: ArrayLike<number>): Float64Array {
    let previous: ArrayLike<number> = input;
    let w = 0;
    const { weights } = this;
    for (let l = 1; l < this.sizes.length; l++) {
      const fanIn = this.sizes[l - 1] as number;
      const out = this.buffers[l - 1] as Float64Array;
      for (let n = 0; n < out.length; n++) {
        let sum = weights[w++] as number;
        for (let k = 0; k < fanIn; k++) {
          sum += (weights[w++] as number) * (previous[k] as number);
        }
        out[n] = activate(sum);
      }
      previous = out;
    }
    return previous as Float64Array;
  }
}
