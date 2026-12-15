import { describe, expect, it } from 'vitest';

import { applyView, fitView, IDENTITY_VIEW, toWorld } from '../../src/game/view.ts';
import { makeLevel, OPEN } from '../engine/fixtures.ts';
import { fakeContext } from './fake-canvas.ts';

/** A 24 × 16 level: the canvas size. */
const FULL = [
  '#'.repeat(24),
  ...Array.from(
    { length: 14 },
    (_, i) => `#${i === 0 ? 'P' : i === 1 ? 'E' : '.'}${'.'.repeat(21)}#`,
  ),
  '#'.repeat(24),
];

describe('fitView', () => {
  it('is the identity for a canvas-sized level', () => {
    expect(fitView(makeLevel(FULL), 960, 640)).toEqual(IDENTITY_VIEW);
  });

  it('scales a smaller level up uniformly and centres it', () => {
    // OPEN is 12 × 8 tiles = 480 × 320: it doubles to 960 × 640.
    expect(fitView(makeLevel(OPEN), 960, 640)).toEqual({ scale: 2, offsetX: 0, offsetY: 0 });
    // On a square canvas the height has room to spare: centred vertically.
    expect(fitView(makeLevel(OPEN), 960, 960)).toEqual({ scale: 2, offsetX: 0, offsetY: 160 });
  });
});

describe('toWorld and applyView', () => {
  it('inverts the view', () => {
    const view = { scale: 2, offsetX: 10, offsetY: 20 };
    expect(toWorld(view, 210, 220)).toEqual({ x: 100, y: 100 });
  });

  it('sets the context transform', () => {
    const { ctx, calls } = fakeContext();
    applyView(ctx, { scale: 2, offsetX: 10, offsetY: 20 });
    expect(calls).toEqual([{ name: 'setTransform', args: [2, 0, 0, 2, 10, 20] }]);
  });
});
