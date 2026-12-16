/**
 * Procedural sound: oscillator tones and filtered noise with short envelopes, on the Web Audio API.
 *
 * @remarks
 * Every sound in the game is made here from oscillators and a noise buffer; there are no audio
 * files. The module talks to a small subset of the Web Audio API ({@link AudioLike}), so tests
 * drive it with a recording fake and the browser's `AudioContext` fits it as is.
 *
 * Envelopes go from silence to the peak in `attack` seconds, then decay exponentially to silence
 * at the end of the note: short, percussive sounds that never click.
 *
 * @packageDocumentation
 */

/** An automatable value (`AudioParam`). */
export interface ParamLike {
  /** Current value. */
  value: number;
  /**
   * Jump to a value at a time.
   *
   * @param value - The value.
   * @param time - Audio-clock seconds.
   */
  setValueAtTime(value: number, time: number): unknown;
  /**
   * Ramp linearly to a value, reached at a time.
   *
   * @param value - The value.
   * @param time - Audio-clock seconds.
   */
  linearRampToValueAtTime(value: number, time: number): unknown;
  /**
   * Ramp exponentially to a (non-zero) value, reached at a time.
   *
   * @param value - The value.
   * @param time - Audio-clock seconds.
   */
  exponentialRampToValueAtTime(value: number, time: number): unknown;
  /**
   * Approach a value from a time with a time constant.
   *
   * @param value - The target.
   * @param time - Audio-clock seconds.
   * @param constant - Time constant in seconds.
   */
  setTargetAtTime(value: number, time: number, constant: number): unknown;
}

/** A node of the audio graph. */
export interface NodeLike {
  /**
   * Send this node's output to another node.
   *
   * @param destination - The node.
   */
  connect(destination: NodeLike): unknown;
}

/** A volume node (`GainNode`). */
export interface GainLike extends NodeLike {
  /** The volume. */
  readonly gain: ParamLike;
}

/** A tone generator (`OscillatorNode`). */
export interface OscillatorLike extends NodeLike {
  /** Waveform. */
  type: OscillatorType;
  /** Pitch in hertz. */
  readonly frequency: ParamLike;
  /**
   * Start sounding.
   *
   * @param time - Audio-clock seconds.
   */
  start(time?: number): void;
  /**
   * Stop sounding.
   *
   * @param time - Audio-clock seconds.
   */
  stop(time?: number): void;
}

/** A filter (`BiquadFilterNode`). */
export interface FilterLike extends NodeLike {
  /** Filter kind. */
  type: BiquadFilterType;
  /** Cutoff or centre frequency in hertz. */
  readonly frequency: ParamLike;
}

/** Sample data (`AudioBuffer`). */
export interface BufferLike {
  /**
   * The samples of one channel.
   *
   * @param channel - Channel index.
   * @returns The samples, writable.
   */
  getChannelData(channel: number): Float32Array;
}

/** Plays a buffer (`AudioBufferSourceNode`). */
export interface BufferSourceLike extends NodeLike {
  /** What to play. */
  buffer: BufferLike | null;
  /**
   * Start playing.
   *
   * @param time - Audio-clock seconds.
   * @param offset - Where in the buffer to start, in seconds.
   */
  start(time?: number, offset?: number): void;
  /**
   * Stop playing.
   *
   * @param time - Audio-clock seconds.
   */
  stop(time?: number): void;
}

/** The part of `AudioContext` the game uses. */
export interface AudioLike {
  /** Audio clock in seconds. */
  readonly currentTime: number;
  /** Samples per second. */
  readonly sampleRate: number;
  /** The speakers. */
  readonly destination: NodeLike;
  /** `running`, or `suspended` until a user gesture. */
  readonly state: string;
  /**
   * Resume a suspended context.
   *
   * @returns When it runs.
   */
  resume(): Promise<void>;
  /**
   * A volume node.
   *
   * @returns The node.
   */
  createGain(): GainLike;
  /**
   * A tone generator.
   *
   * @returns The node.
   */
  createOscillator(): OscillatorLike;
  /**
   * A filter.
   *
   * @returns The node.
   */
  createBiquadFilter(): FilterLike;
  /**
   * An empty sample buffer.
   *
   * @param channels - Channel count.
   * @param length - Samples per channel.
   * @param sampleRate - Samples per second.
   * @returns The buffer.
   */
  createBuffer(channels: number, length: number, sampleRate: number): BufferLike;
  /**
   * A buffer player.
   *
   * @returns The node.
   */
  createBufferSource(): BufferSourceLike;
}

/** The quietest level an exponential ramp can reach (it cannot reach 0). */
export const SILENCE = 0.0001;

/** A tone. */
export interface ToneOptions {
  /** Start, audio-clock seconds. */
  readonly at: number;
  /** Pitch at the start, hertz. */
  readonly freq: number;
  /** Pitch at the end (an exponential glide), or none. */
  readonly to?: number;
  /** Length in seconds. */
  readonly duration: number;
  /** Peak volume, 0–1. */
  readonly gain: number;
  /** Waveform (default `square`). */
  readonly wave?: OscillatorType;
  /** Seconds from silence to the peak (default 5 ms). */
  readonly attack?: number;
  /** Low-pass cutoff in hertz, or none. */
  readonly cutoff?: number;
}

/** A burst of filtered noise. */
export interface NoiseOptions {
  /** Start, audio-clock seconds. */
  readonly at: number;
  /** Length in seconds. */
  readonly duration: number;
  /** Peak volume, 0–1. */
  readonly gain: number;
  /** Filter kind (default `lowpass`). */
  readonly filter?: BiquadFilterType;
  /** Filter frequency at the start, hertz. */
  readonly freq: number;
  /** Filter frequency at the end (an exponential sweep), or none. */
  readonly to?: number;
  /** Seconds from silence to the peak (default 2 ms). */
  readonly attack?: number;
}

/**
 * Shape a volume: silence, up to the peak, then an exponential decay to silence.
 *
 * @param param - The gain to automate.
 * @param at - Start, audio-clock seconds.
 * @param duration - Seconds until silence again.
 * @param peak - Peak volume.
 * @param attack - Seconds to the peak.
 */
export function envelope(
  param: ParamLike,
  at: number,
  duration: number,
  peak: number,
  attack: number,
): void {
  const top = Math.min(attack, duration / 2);
  param.setValueAtTime(SILENCE, at);
  param.linearRampToValueAtTime(Math.max(peak, SILENCE), at + top);
  param.exponentialRampToValueAtTime(SILENCE, at + duration);
}

/**
 * One second of white noise from a fixed linear congruential sequence, so every run sounds the
 * same and tests can check the samples.
 *
 * @param samples - Length.
 * @returns Values in [-1, 1).
 */
export function noiseSamples(samples: number): Float32Array {
  const out = new Float32Array(samples);
  let state = 0x2f6b1d3;
  for (let i = 0; i < samples; i++) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    out[i] = state / 2 ** 31 - 1;
  }
  return out;
}

/** Makes tones and noise bursts on an audio context. */
export class Synth {
  /** The context. */
  readonly ctx: AudioLike;
  /** Noise samples, made on first use. */
  private noiseBuffer: BufferLike | null = null;

  /**
   * Wrap a context.
   *
   * @param ctx - The audio context.
   */
  constructor(ctx: AudioLike) {
    this.ctx = ctx;
  }

  /** The audio clock, seconds. */
  get now(): number {
    return this.ctx.currentTime;
  }

  /**
   * Play a tone.
   *
   * @param options - Pitch, timing, volume, waveform, filter.
   * @param out - Where it goes (a bus).
   */
  tone(options: ToneOptions, out: NodeLike): void {
    const { at, duration } = options;
    const osc = this.ctx.createOscillator();
    osc.type = options.wave ?? 'square';
    osc.frequency.setValueAtTime(options.freq, at);
    if (options.to !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(options.to, at + duration);
    }
    const volume = this.ctx.createGain();
    envelope(volume.gain, at, duration, options.gain, options.attack ?? 0.005);
    if (options.cutoff === undefined) {
      osc.connect(volume);
    } else {
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(options.cutoff, at);
      osc.connect(filter);
      filter.connect(volume);
    }
    volume.connect(out);
    osc.start(at);
    osc.stop(at + duration + 0.02);
  }

  /**
   * Play a burst of filtered noise.
   *
   * @param options - Timing, volume, filter and its sweep.
   * @param out - Where it goes (a bus).
   */
  noise(options: NoiseOptions, out: NodeLike): void {
    const { at, duration } = options;
    if (this.noiseBuffer === null) {
      const length = Math.round(this.ctx.sampleRate);
      this.noiseBuffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
      this.noiseBuffer.getChannelData(0).set(noiseSamples(length));
    }
    const source = this.ctx.createBufferSource();
    source.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = options.filter ?? 'lowpass';
    filter.frequency.setValueAtTime(options.freq, at);
    if (options.to !== undefined) {
      filter.frequency.exponentialRampToValueAtTime(options.to, at + duration);
    }
    const volume = this.ctx.createGain();
    envelope(volume.gain, at, duration, options.gain, options.attack ?? 0.002);
    source.connect(filter);
    filter.connect(volume);
    volume.connect(out);
    source.start(at);
    source.stop(at + duration + 0.02);
  }
}
