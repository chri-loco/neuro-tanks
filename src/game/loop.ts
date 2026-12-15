/**
 * The frame loop: a fixed simulation step decoupled from the display's refresh rate.
 *
 * @remarks
 * Each animation frame adds the elapsed real time to an accumulator and runs as many 60 Hz ticks
 * as fit, then draws once. A long pause (a background tab, a breakpoint) is capped, so the game
 * never tries to catch up seconds of simulation in one frame: it slows down instead.
 *
 * @packageDocumentation
 */

import { DT } from '../engine/specs.ts';

/** Longest real time, in seconds, one frame may simulate. */
export const MAX_FRAME_TIME = 0.25;

/** Turns real elapsed time into a whole number of fixed ticks. */
export class FixedStep {
  /** Simulated time not yet turned into ticks, in seconds. */
  private accumulator = 0;
  /** Seconds per tick. */
  private readonly dt: number;

  /**
   * Create an accumulator.
   *
   * @param dt - Seconds per tick (default: the engine's).
   */
  constructor(dt: number = DT) {
    this.dt = dt;
  }

  /**
   * Add elapsed time and take the ticks it pays for.
   *
   * @param seconds - Real time since the last call (negative values count as zero; capped at
   *   {@link MAX_FRAME_TIME}).
   * @returns How many ticks to run now.
   */
  advance(seconds: number): number {
    this.accumulator += Math.min(Math.max(seconds, 0), MAX_FRAME_TIME);
    // A small epsilon keeps 1/60 s from rounding down to zero ticks.
    const ticks = Math.floor(this.accumulator / this.dt + 1e-9);
    this.accumulator = Math.max(0, this.accumulator - ticks * this.dt);
    return ticks;
  }
}

/** What the loop drives, and how it gets frames. */
export interface LoopHooks {
  /** Run one simulation tick. */
  tick(): void;
  /** Draw the current state. */
  render(): void;
  /** Ask for a callback on the next frame, with a timestamp in milliseconds. */
  requestFrame(callback: (time: number) => void): number;
  /** Cancel a requested frame. */
  cancelFrame(handle: number): void;
}

/**
 * Start the loop.
 *
 * @param hooks - Tick, render and the frame scheduler (`requestAnimationFrame` in the browser).
 * @returns A function that stops the loop.
 */
export function startLoop(hooks: LoopHooks): () => void {
  const stepper = new FixedStep();
  let last: number | null = null;
  let handle = 0;
  /**
   * One animation frame: run the ticks the elapsed time pays for, draw, ask for the next frame.
   *
   * @param time - Frame timestamp in milliseconds.
   */
  const frame = (time: number): void => {
    const ticks = last === null ? 0 : stepper.advance((time - last) / 1000);
    last = time;
    for (let i = 0; i < ticks; i++) {
      hooks.tick();
    }
    hooks.render();
    handle = hooks.requestFrame(frame);
  };
  handle = hooks.requestFrame(frame);
  return () => {
    hooks.cancelFrame(handle);
  };
}
