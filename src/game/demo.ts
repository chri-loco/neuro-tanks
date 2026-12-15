/**
 * The demo: the game plays itself, a rule bot in the player's seat against the chosen enemies.
 *
 * @remarks
 * `?demo` in the page URL skips the menu: the Warden rule bot ({@link DEMO_PILOT}) drives the
 * player's tank from level 1 against the Hard networks. `?demo=7` starts at level 7,
 * `&enemies=easy|medium|hard|rules` picks the enemies, and `&capture` stops the real-time loop:
 * the page then exposes a {@link CaptureHandle} as `window.neuroTanksCapture`, which advances the
 * simulation by a fixed number of ticks and draws one frame, so `scripts/gif.ts` records the same
 * frames on every run. Bad values fall back to the defaults rather than failing: it is a viewer.
 *
 * @packageDocumentation
 */

import type { BrainName } from '../ai/bots.ts';
import { OPPONENT_MODES } from './opponents.ts';
import type { OpponentMode } from './opponents.ts';

/** Who plays in the player's seat in the demo. */
export const DEMO_PILOT: BrainName = 'warden';

/** Enemies of the demo when the URL does not say. */
export const DEMO_ENEMIES: OpponentMode = 'hard';

/** What the URL asks for. */
export interface DemoOptions {
  /** 0-based level to start at. */
  readonly level: number;
  /** Who drives the enemies. */
  readonly opponents: OpponentMode;
  /** Frame-by-frame capture instead of the real-time loop. */
  readonly capture: boolean;
}

/** What a capturing page exposes as `window.neuroTanksCapture`. */
export interface CaptureHandle {
  /**
   * Advance the session and draw the resulting frame.
   *
   * @param ticks - Fixed ticks to run (60 per second of game time).
   * @returns The session mode afterwards (`briefing`, `playing`, `cleared`, ...).
   */
  advance(ticks: number): string;
}

/**
 * Read the demo options from a URL query string.
 *
 * @param search - `location.search`, e.g. `?demo=3&enemies=easy`.
 * @param levelCount - Levels in the campaign.
 * @returns The options, or `null` when the URL has no `demo` parameter.
 */
export function parseDemo(search: string, levelCount: number): DemoOptions | null {
  const params = new URLSearchParams(search);
  const demo = params.get('demo');
  if (demo === null) {
    return null;
  }
  const number = demo === '' ? 1 : Number(demo);
  const level = Number.isInteger(number) && number >= 1 && number <= levelCount ? number - 1 : 0;
  const enemies = params.get('enemies');
  const opponents = OPPONENT_MODES.find((mode) => mode === enemies) ?? DEMO_ENEMIES;
  return { level, opponents, capture: params.has('capture') };
}
