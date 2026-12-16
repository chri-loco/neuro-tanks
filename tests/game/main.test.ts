// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { CaptureHandle } from '../../src/game/demo.ts';
import { boot, createAudio, storageOf } from '../../src/game/main.ts';
import { BRIEFING_TICKS } from '../../src/game/session.ts';
import { CANVAS_HEIGHT, CANVAS_WIDTH } from '../../src/game/theme.ts';
import { Sound } from '../../src/game/sound.ts';
import { FakeAudio } from './fake-audio.ts';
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

  it('plays itself with ?demo: the pilot drives the player from the chosen level', () => {
    window.history.replaceState(null, '', '/?demo=2&enemies=easy');
    document.body.innerHTML = '<canvas id="game"></canvas>';
    const rec = fakeContext();
    vi.spyOn(gameCanvas(), 'getContext').mockReturnValue(rec.ctx);
    const frames: FrameRequestCallback[] = [];
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
      frames.push(callback);
      return frames.length;
    });
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => undefined);
    try {
      const game = boot(document);
      expect(game?.session.mode).toBe('briefing');
      expect(game?.session.levelIndex).toBe(1);
      expect(game?.session.opponents).toBe('easy');
      expect(frames).toHaveLength(1);
      game?.stop();
    } finally {
      window.history.replaceState(null, '', '/');
    }
  });

  it('exposes a frame-by-frame handle with &capture and runs no loop', () => {
    window.history.replaceState(null, '', '/?demo&capture');
    document.body.innerHTML = '<canvas id="game"></canvas>';
    const rec = fakeContext();
    vi.spyOn(gameCanvas(), 'getContext').mockReturnValue(rec.ctx);
    const request = vi.spyOn(window, 'requestAnimationFrame');
    try {
      const game = boot(document);
      expect(request).not.toHaveBeenCalled();
      const handle = (window as Window & { neuroTanksCapture?: CaptureHandle }).neuroTanksCapture;
      expect(handle).toBeDefined();
      expect(game?.session.opponents).toBe('hard');
      expect(handle?.advance(BRIEFING_TICKS)).toBe('playing');
      const tick = game?.session.world?.tick ?? -1;
      expect(handle?.advance(30)).toBe('playing');
      expect(game?.session.world?.tick).toBe(tick + 30);
      expect(rec.texts().length).toBeGreaterThan(0);
      game?.stop();
    } finally {
      window.history.replaceState(null, '', '/');
      delete (window as Window & { neuroTanksCapture?: CaptureHandle }).neuroTanksCapture;
    }
  });

  it('plugs in the sound, unlocked by the first key press or click, theme only in the menu', () => {
    /** Every context the page creates. */
    const made: FakeAudio[] = [];
    /** A fake context class that records its instances. */
    class PageAudio extends FakeAudio {
      /** Record the instance. */
      constructor() {
        super();
        made.push(this);
      }
    }
    const audioWindow = window as Window & { AudioContext?: unknown };
    audioWindow.AudioContext = PageAudio;
    document.body.innerHTML = '<canvas id="game"></canvas>';
    const rec = fakeContext();
    vi.spyOn(gameCanvas(), 'getContext').mockReturnValue(rec.ctx);
    const frames: FrameRequestCallback[] = [];
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
      frames.push(callback);
      return frames.length;
    });
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => undefined);
    try {
      const idle = boot(document);
      idle?.stop();
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyX' }));
      expect(made).toHaveLength(0);

      const game = boot(document);
      expect(game?.session.sound).toBeInstanceOf(Sound);
      window.dispatchEvent(new Event('pointerdown'));
      expect(made).toHaveLength(1);
      // Two engine drones plus the whole theme.
      expect(made[0]?.oscillators().length).toBeGreaterThan(80);
      frames.shift()?.(0);
      game?.stop();

      window.history.replaceState(null, '', '/?demo=2');
      const demo = boot(document);
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyX' }));
      expect(made).toHaveLength(2);
      expect(made[1]?.oscillators()).toHaveLength(2);
      demo?.stop();
    } finally {
      delete audioWindow.AudioContext;
      window.history.replaceState(null, '', '/');
    }
  });
});

describe('createAudio and storageOf', () => {
  it('find no audio context in jsdom, and the storage unless reading it throws', () => {
    expect(createAudio(window)).toBeNull();
    expect(storageOf(window)).toBe(window.localStorage);
    const locked = {
      get localStorage(): Storage {
        throw new Error('denied');
      },
    } as unknown as Window;
    expect(storageOf(locked)).toBeNull();
  });
});
