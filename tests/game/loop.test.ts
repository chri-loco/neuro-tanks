import { describe, expect, it } from 'vitest';

import { DT } from '../../src/engine/specs.ts';
import { FixedStep, MAX_FRAME_TIME, startLoop } from '../../src/game/loop.ts';

describe('FixedStep', () => {
  it('pays one tick per tick-length of real time and keeps the remainder', () => {
    const step = new FixedStep();
    expect(step.advance(DT)).toBe(1);
    expect(step.advance(DT / 2)).toBe(0);
    expect(step.advance(DT / 2)).toBe(1);
    expect(step.advance(DT * 3.5)).toBe(3);
    expect(step.advance(DT / 2)).toBe(1);
  });

  it('ignores negative time and caps long pauses', () => {
    const step = new FixedStep(0.01);
    expect(step.advance(-1)).toBe(0);
    expect(step.advance(10)).toBe(Math.round(MAX_FRAME_TIME / 0.01));
  });
});

describe('startLoop', () => {
  it('draws every frame, ticks by elapsed time, and stops on request', () => {
    const pending: ((time: number) => void)[] = [];
    const cancelled: number[] = [];
    let ticks = 0;
    let renders = 0;
    let requested = 0;
    const stop = startLoop({
      tick: () => {
        ticks++;
      },
      render: () => {
        renders++;
      },
      requestFrame: (callback) => {
        pending.push(callback);
        return ++requested;
      },
      cancelFrame: (handle) => {
        cancelled.push(handle);
      },
    });
    const run = (time: number): void => {
      const callback = pending.shift();
      if (callback === undefined) {
        throw new Error('no frame requested');
      }
      callback(time);
    };
    run(1000);
    expect([ticks, renders]).toEqual([0, 1]);
    run(1050);
    expect([ticks, renders]).toEqual([3, 2]);
    stop();
    expect(cancelled).toEqual([3]);
  });
});
