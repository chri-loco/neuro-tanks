// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';

import { boot } from '../../src/game/main.ts';
import { CANVAS_HEIGHT, CANVAS_WIDTH } from '../../src/game/theme.ts';
import { fakeContext } from './fake-canvas.ts';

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

afterEach(() => {
  vi.restoreAllMocks();
});

describe('boot', () => {
  it('returns null without a game canvas or a window', () => {
    document.body.innerHTML = '<canvas id="other"></canvas>';
    expect(boot(document)).toBeNull();
    const detached = document.implementation.createHTMLDocument('no window');
    detached.body.innerHTML = '<canvas id="game"></canvas>';
    expect(boot(detached)).toBeNull();
  });

  it('returns null when the 2D context is unavailable', () => {
    document.body.innerHTML = '<canvas id="game"></canvas>';
    vi.spyOn(gameCanvas(), 'getContext').mockReturnValue(null);
    expect(boot(document)).toBeNull();
  });

  it('sizes the canvas, draws the menu every frame, and reacts to input', () => {
    document.body.innerHTML = '<canvas id="game"></canvas>';
    const canvas = gameCanvas();
    const rec = fakeContext();
    vi.spyOn(canvas, 'getContext').mockReturnValue(rec.ctx);
    const frames: FrameRequestCallback[] = [];
    let requested = 0;
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
      frames.push(callback);
      return ++requested;
    });
    const cancel = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => undefined);

    const game = boot(document);
    expect(game).not.toBeNull();
    expect([canvas.width, canvas.height]).toEqual([CANVAS_WIDTH, CANVAS_HEIGHT]);
    frames.shift()?.(0);
    expect(rec.texts()).toContain('NEURO TANKS');

    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Enter' }));
    frames.shift()?.(20);
    expect(game?.session.mode).toBe('briefing');

    game?.stop();
    expect(cancel).toHaveBeenCalledWith(3);
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyQ' }));
    frames.shift()?.(40);
    expect(game?.session.mode).toBe('briefing');
  });
});
