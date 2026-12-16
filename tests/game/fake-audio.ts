/** A recording stand-in for the Web Audio API (jsdom has none). Not a test file. */

import type {
  AudioLike,
  BufferLike,
  BufferSourceLike,
  FilterLike,
  GainLike,
  NodeLike,
  OscillatorLike,
  ParamLike,
} from '../../src/game/synth.ts';

/** One automation call on a parameter: method name, then its arguments. */
export type Automation = [string, ...number[]];

/** A recorded parameter. */
export class FakeParam implements ParamLike {
  /** Current value. */
  value = 0;
  /** Every automation call, in order. */
  readonly calls: Automation[] = [];

  /**
   * Record a jump.
   *
   * @param value - Value.
   * @param time - Time.
   */
  setValueAtTime(value: number, time: number): void {
    this.calls.push(['set', value, time]);
  }

  /**
   * Record a linear ramp.
   *
   * @param value - Value.
   * @param time - Time.
   */
  linearRampToValueAtTime(value: number, time: number): void {
    this.calls.push(['linear', value, time]);
  }

  /**
   * Record an exponential ramp.
   *
   * @param value - Value.
   * @param time - Time.
   */
  exponentialRampToValueAtTime(value: number, time: number): void {
    this.calls.push(['exp', value, time]);
  }

  /**
   * Record an approach.
   *
   * @param value - Target.
   * @param time - Time.
   * @param constant - Time constant.
   */
  setTargetAtTime(value: number, time: number, constant: number): void {
    this.calls.push(['target', value, time, constant]);
  }

  /**
   * The last target set with `setTargetAtTime`.
   *
   * @returns The value, or `undefined`.
   */
  lastTarget(): number | undefined {
    return this.calls.filter((c) => c[0] === 'target').at(-1)?.[1];
  }
}

/** A recorded node. */
export class FakeNode implements NodeLike {
  /** Node kind. */
  readonly kind: string;
  /** Where it was connected. */
  readonly outputs: NodeLike[] = [];

  /**
   * Make a node.
   *
   * @param kind - Its kind.
   */
  constructor(kind: string) {
    this.kind = kind;
  }

  /**
   * Record a connection.
   *
   * @param destination - Target node.
   */
  connect(destination: NodeLike): void {
    this.outputs.push(destination);
  }
}

/** A recorded gain. */
export class FakeGain extends FakeNode implements GainLike {
  /** Volume. */
  readonly gain = new FakeParam();

  /** Make one. */
  constructor() {
    super('gain');
  }
}

/** A recorded oscillator. */
export class FakeOscillator extends FakeNode implements OscillatorLike {
  /** Waveform. */
  type: OscillatorType = 'sine';
  /** Pitch. */
  readonly frequency = new FakeParam();
  /** Start time, once started. */
  started: number | undefined;
  /** Stop time, once stopped. */
  stopped: number | undefined;

  /** Make one. */
  constructor() {
    super('oscillator');
  }

  /**
   * Record the start.
   *
   * @param time - Time (0 when omitted).
   */
  start(time = 0): void {
    this.started = time;
  }

  /**
   * Record the stop.
   *
   * @param time - Time (0 when omitted).
   */
  stop(time = 0): void {
    this.stopped = time;
  }
}

/** A recorded filter. */
export class FakeFilter extends FakeNode implements FilterLike {
  /** Kind. */
  type: BiquadFilterType = 'lowpass';
  /** Frequency. */
  readonly frequency = new FakeParam();

  /** Make one. */
  constructor() {
    super('filter');
  }
}

/** A buffer of samples. */
export class FakeBuffer implements BufferLike {
  /** Channel 0. */
  readonly data: Float32Array;

  /**
   * Make one.
   *
   * @param length - Samples.
   */
  constructor(length: number) {
    this.data = new Float32Array(length);
  }

  /**
   * Channel samples.
   *
   * @returns Channel 0, whatever the index.
   */
  getChannelData(): Float32Array {
    return this.data;
  }
}

/** A recorded buffer player. */
export class FakeSource extends FakeNode implements BufferSourceLike {
  /** What it plays. */
  buffer: BufferLike | null = null;
  /** Start time, once started. */
  started: number | undefined;
  /** Stop time, once stopped. */
  stopped: number | undefined;

  /** Make one. */
  constructor() {
    super('source');
  }

  /**
   * Record the start.
   *
   * @param time - Time (0 when omitted).
   */
  start(time = 0): void {
    this.started = time;
  }

  /**
   * Record the stop.
   *
   * @param time - Time (0 when omitted).
   */
  stop(time = 0): void {
    this.stopped = time;
  }
}

/** A recording audio context. */
export class FakeAudio implements AudioLike {
  /** Audio clock; tests move it. */
  currentTime = 0;
  /** Small, to keep buffers small. */
  readonly sampleRate = 100;
  /** The speakers. */
  readonly destination = new FakeNode('destination');
  /** `suspended` until resumed. */
  state = 'suspended';
  /** Times `resume` was called. */
  resumed = 0;
  /** Every node created, in order. */
  readonly nodes: FakeNode[] = [];
  /** Every buffer created. */
  readonly buffers: FakeBuffer[] = [];

  /**
   * Record a resume.
   *
   * @returns Resolved at once.
   */
  resume(): Promise<void> {
    this.resumed++;
    this.state = 'running';
    return Promise.resolve();
  }

  /**
   * A gain.
   *
   * @returns The node.
   */
  createGain(): FakeGain {
    return this.add(new FakeGain());
  }

  /**
   * An oscillator.
   *
   * @returns The node.
   */
  createOscillator(): FakeOscillator {
    return this.add(new FakeOscillator());
  }

  /**
   * A filter.
   *
   * @returns The node.
   */
  createBiquadFilter(): FakeFilter {
    return this.add(new FakeFilter());
  }

  /**
   * A buffer.
   *
   * @param _channels - Ignored.
   * @param length - Samples.
   * @returns The buffer.
   */
  createBuffer(_channels: number, length: number): FakeBuffer {
    const buffer = new FakeBuffer(length);
    this.buffers.push(buffer);
    return buffer;
  }

  /**
   * A buffer player.
   *
   * @returns The node.
   */
  createBufferSource(): FakeSource {
    return this.add(new FakeSource());
  }

  /**
   * Remember a node.
   *
   * @param node - The node.
   * @returns The same node.
   */
  private add<T extends FakeNode>(node: T): T {
    this.nodes.push(node);
    return node;
  }

  /**
   * Oscillators created so far.
   *
   * @returns Them, in order.
   */
  oscillators(): FakeOscillator[] {
    return this.nodes.filter((n): n is FakeOscillator => n instanceof FakeOscillator);
  }

  /**
   * Noise players created so far.
   *
   * @returns Them, in order.
   */
  sources(): FakeSource[] {
    return this.nodes.filter((n): n is FakeSource => n instanceof FakeSource);
  }
}
