// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';

import {
  boot,
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  drawPlaceholder,
  PALETTE,
} from '../../src/game/main.ts';

/**
 * The page's game canvas, failing the test if it is missing.
 *
 * @returns The canvas element.
 */
function gameCanvas(): HTMLCanvasElement {
  const canvas = document.querySelector<HTMLCanvasElement>('canvas#game');
  if (canvas === null) {
    throw new Error('no canvas#game in the test page');
  }
  return canvas;
}

/**
 * A recording stand-in for CanvasRenderingContext2D (jsdom has no canvas implementation).
 *
 * @returns The fake context and the list of text drawn on it.
 */
function fakeContext(): { ctx: CanvasRenderingContext2D; texts: string[]; fills: string[] } {
  const texts: string[] = [];
  const fills: string[] = [];
  const ctx = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 0,
    font: '',
    textAlign: '',
    textBaseline: '',
    fillRect: vi.fn(function (this: { fillStyle: string }) {
      fills.push(this.fillStyle);
    }),
    strokeRect: vi.fn(),
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    stroke: vi.fn(),
    fillText: vi.fn((text: string) => texts.push(text)),
  };
  return { ctx: ctx as unknown as CanvasRenderingContext2D, texts, fills };
}

describe('drawPlaceholder', () => {
  it('paints the floor, the grid and the title', () => {
    const { ctx, texts, fills } = fakeContext();
    drawPlaceholder(ctx);
    expect(fills[0]).toBe(PALETTE.floor);
    expect(ctx.fillRect).toHaveBeenCalledWith(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
    // 23 vertical + 15 horizontal grid lines.
    expect(ctx.moveTo).toHaveBeenCalledTimes(38);
    expect(texts[0]).toBe('NEURO TANKS');
    expect(texts).toHaveLength(2);
  });
});

describe('boot', () => {
  it('returns false without a game canvas', () => {
    document.body.innerHTML = '<canvas id="other"></canvas>';
    expect(boot(document)).toBe(false);
  });

  it('returns false when the 2D context is unavailable', () => {
    document.body.innerHTML = '<canvas id="game"></canvas>';
    const canvas = gameCanvas();
    vi.spyOn(canvas, 'getContext').mockReturnValue(null);
    expect(boot(document)).toBe(false);
  });

  it('sizes the canvas and draws the placeholder', () => {
    document.body.innerHTML = '<canvas id="game"></canvas>';
    const canvas = gameCanvas();
    const { ctx, texts } = fakeContext();
    vi.spyOn(canvas, 'getContext').mockReturnValue(ctx);
    expect(boot(document)).toBe(true);
    expect([canvas.width, canvas.height]).toEqual([CANVAS_WIDTH, CANVAS_HEIGHT]);
    expect(texts).toContain('NEURO TANKS');
  });
});
