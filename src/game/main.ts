/**
 * Browser entry point: wires the canvas, the input, the session and the frame loop.
 *
 * @remarks
 * `index.html` calls {@link boot} with the page's `document`; the module itself has no side
 * effects, so tests import it and boot it on a jsdom page with a fake canvas context.
 *
 * @packageDocumentation
 */

import { CAMPAIGN } from './campaign.ts';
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
  const session = new Session(CAMPAIGN, input);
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
