/**
 * Browser entry point: wires the canvas, the input, the session and the frame loop.
 *
 * @remarks
 * `index.html` calls {@link boot} with the page's `document`; the module itself has no side
 * effects, so tests import it and boot it on a jsdom page with a fake canvas context. With `?demo`
 * in the URL the game plays itself (`demo.ts`); with `&capture` too, no loop runs and the page
 * exposes `window.neuroTanksCapture` to advance it frame by frame.
 *
 * @packageDocumentation
 */

import { rulePolicy } from '../ai/policy.ts';
import { CAMPAIGN } from './campaign.ts';
import { DEMO_PILOT, parseDemo } from './demo.ts';
import type { CaptureHandle } from './demo.ts';
import { Input } from './input.ts';
import { startLoop } from './loop.ts';
import { Session } from './session.ts';
import { CANVAS_HEIGHT, CANVAS_WIDTH } from './theme.ts';

/** A running game. */
export interface Game {
  /** The session (menu, levels, lives). */
  readonly session: Session;
  /** Stop the loop and remove the listeners. */
  stop(): void;
}

/**
 * Find the game canvas, size it, and start the game on it.
 *
 * @param doc - The page document.
 * @returns The running game, or `null` if the page has no window, no `canvas#game`, or no 2D context.
 */
export function boot(doc: Document): Game | null {
  const win = doc.defaultView;
  const canvas = doc.querySelector<HTMLCanvasElement>('canvas#game');
  if (win === null || canvas === null) {
    return null;
  }
  canvas.width = CANVAS_WIDTH;
  canvas.height = CANVAS_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (ctx === null) {
    return null;
  }
  const input = new Input();
  const detach = input.attach(win, canvas);
  const demo = parseDemo(win.location.search, CAMPAIGN.length);
  const session = new Session(CAMPAIGN, input, demo === null ? null : rulePolicy(DEMO_PILOT));
  if (demo !== null) {
    session.start(demo.level, demo.opponents);
  }
  if (demo?.capture === true) {
    const handle: CaptureHandle = {
      advance: (ticks) => {
        for (let i = 0; i < ticks; i++) {
          session.tick();
        }
        session.render(ctx);
        return session.mode;
      },
    };
    (win as Window & { neuroTanksCapture?: CaptureHandle }).neuroTanksCapture = handle;
    session.render(ctx);
    return { session, stop: detach };
  }
  const stopLoop = startLoop({
    tick: () => {
      session.tick();
    },
    render: () => {
      session.render(ctx);
    },
    requestFrame: (callback) => win.requestAnimationFrame(callback),
    cancelFrame: (handle) => {
      win.cancelAnimationFrame(handle);
    },
  });
  return {
    session,
    stop: () => {
      stopLoop();
      detach();
    },
  };
}
