/**
 * A play session: the menu, the campaign's levels, lives, and what happens between them.
 *
 * @remarks
 * A small state machine advanced once per fixed tick:
 *
 * `menu` → `briefing` → `playing` ⇄ `paused`; `playing` → `cleared` → next `briefing` (or
 * `victory` after the last level); `playing` → `defeated` → same level again while lives remain,
 * else `gameover`; `victory` and `gameover` go back to the `menu`.
 *
 * Tank 0 is the human (driven by {@link PlayerInput}), or, in the demo, a rule-bot pilot (a
 * {@link Policy}) that plays in the human's place until the session first reaches the menu: from
 * there on the human drives; the enemies are driven by the mode chosen
 * in the menu: the rule tier of each chassis, or an evolved network on the `neuro` chassis. Each attempt at a level has its own seed, `(level + 1) × 1000 + attempt`, so a
 * level replays differently after a defeat but the same way in every browser. Losing both the
 * human tank and the last enemy in the same tick counts as a defeat.
 *
 * @packageDocumentation
 */

import type { Policy } from '../ai/policy.ts';
import type { Level } from '../engine/level.ts';
import { collectActions, matchStatus } from '../engine/match.ts';
import type { Controller } from '../engine/match.ts';
import { PLAYER_TEAM } from '../engine/types.ts';
import type { Tank, World } from '../engine/types.ts';
import { createWorld, step } from '../engine/world.ts';
import { Effects } from './effects.ts';
import { drawHud, drawOverlay } from './hud.ts';
import type { OverlayLine } from './hud.ts';
import type { Command, PlayerInput } from './input.ts';
import { drawMenu, INITIAL_MENU, updateMenu } from './menu.ts';
import type { MenuState } from './menu.ts';
import { enemyController, isNeural, OPPONENT_LABELS, OPPONENT_MODES } from './opponents.ts';
import type { OpponentMode } from './opponents.ts';
import { drawWorld } from './render.ts';
import { SILENT } from './sound.ts';
import type { Jingle, SoundSink } from './sound.ts';
import { CANVAS_HEIGHT, CANVAS_WIDTH, KIND_LABELS, PALETTE } from './theme.ts';
import { applyView, fitView, IDENTITY_VIEW } from './view.ts';
import type { View } from './view.ts';

/** Where the session is. */
export type Mode =
  'menu' | 'briefing' | 'playing' | 'paused' | 'cleared' | 'defeated' | 'gameover' | 'victory';

/** Lives at the start of a campaign. */
export const START_LIVES = 3;
/** Ticks a briefing stays up before the level starts on its own. */
export const BRIEFING_TICKS = 150;
/** Ticks a cleared or defeated banner stays up before moving on. */
export const RESULT_TICKS = 150;
/** Ticks before a banner can be skipped (so a held click does not skip it by accident). */
export const MIN_SKIP_TICKS = 20;

/** The jingle each mode starts with, if any. */
const JINGLES: Partial<Record<Mode, Jingle>> = {
  cleared: 'cleared',
  victory: 'victory',
  defeated: 'defeated',
  gameover: 'gameover',
};

/** Menu commands that move the selection or change a value (a blip each). */
const MENU_MOVES: ReadonlySet<Command> = new Set<Command>(['up', 'down', 'left', 'right']);

/**
 * "2 × Sentry, 1 × Rover": the enemy roster of a level.
 *
 * @param level - The level.
 * @param mode - Who drives the enemies.
 * @returns The roster in order of first appearance; with networks, "3 × Neuro (Neural · Hard)".
 */
export function roster(level: Level, mode: OpponentMode = 'rules'): string {
  if (isNeural(mode)) {
    return `${level.enemySpawns.length} × ${KIND_LABELS.neuro} (${OPPONENT_LABELS[mode]})`;
  }
  const counts = new Map<string, number>();
  for (const spawn of level.enemySpawns) {
    const label = KIND_LABELS[spawn.kind];
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  return [...counts].map(([label, count]) => `${count} × ${label}`).join(', ');
}

/** The game, from the title menu to the last level. */
export class Session {
  /** Current mode. */
  mode: Mode = 'menu';
  /** Ticks spent in the current mode. */
  modeTicks = 0;
  /** Menu state. */
  menu: MenuState = INITIAL_MENU;
  /** 0-based index of the current level. */
  levelIndex = 0;
  /** Lives left, the current one included. */
  lives = START_LIVES;
  /** Attempts already made at the current level. */
  attempt = 0;
  /** The world of the current attempt, or `null` in the menu. */
  world: World | null = null;
  /** One controller per tank of the current world. */
  private controllers: Controller[] = [];
  /** World → canvas mapping of the current level. */
  view: View = IDENTITY_VIEW;
  /** Visual effects. */
  readonly effects = new Effects();
  /** Where sounds go: {@link SILENT} until the page plugs in the real sound. */
  sound: SoundSink = SILENT;
  /** The campaign. */
  private readonly levels: readonly Level[];
  /** Where commands and the human's actions come from. */
  private readonly input: PlayerInput;
  /** Who drives the player's tank instead of the human, or `null`; dropped at the menu. */
  private pilot: Policy | null;

  /**
   * Create a session at the title menu.
   *
   * @param levels - The campaign (at least one level).
   * @param input - Keyboard and mouse, or a scripted stand-in in tests.
   * @param pilot - A policy that drives the player's tank (the demo), or `null` for the human.
   */
  constructor(levels: readonly Level[], input: PlayerInput, pilot: Policy | null = null) {
    this.levels = levels;
    this.input = input;
    this.pilot = pilot;
  }

  /** Who drives the enemies, as chosen in the menu. */
  get opponents(): OpponentMode {
    return OPPONENT_MODES[this.menu.opponents] as OpponentMode;
  }

  /** Whether a pilot drives the player's tank (the demo). */
  get demo(): boolean {
    return this.pilot !== null;
  }

  /** The current level. */
  get level(): Level {
    return this.levels[this.levelIndex] as Level;
  }

  /**
   * Switch mode and reset the mode timer. Reaching the menu ends the demo: the pilot leaves the
   * player's seat, so the next run is the human's. The sound follows: the theme plays only in
   * the menu, the engines only in play, and the end of a level or a run has its jingle.
   *
   * @param mode - The new mode.
   */
  private enter(mode: Mode): void {
    if (mode === 'menu') {
      this.pilot = null;
    }
    this.mode = mode;
    this.modeTicks = 0;
    this.sound.music(mode === 'menu');
    if (mode !== 'playing') {
      this.sound.engines(null);
    }
    const jingle = JINGLES[mode];
    if (jingle !== undefined) {
      this.sound.jingle(jingle);
    }
  }

  /**
   * Build the world of the current level for a new attempt and show its briefing.
   */
  private brief(): void {
    const level = this.level;
    const seed = (this.levelIndex + 1) * 1000 + this.attempt;
    const mode = this.opponents;
    const world = createWorld(level, isNeural(mode) ? { seed, enemyKind: 'neuro' } : { seed });
    this.world = world;
    const pilot = this.pilot;
    this.controllers = world.tanks.map((tank) => {
      if (tank.team !== PLAYER_TEAM) {
        return enemyController(mode, tank, seed * 31 + tank.id);
      }
      return pilot === null
        ? (_world, own) => this.input.playerAction(own, this.view)
        : pilot.create(seed * 31 + tank.id);
    });
    this.view = fitView(level, CANVAS_WIDTH, CANVAS_HEIGHT);
    this.effects.clear();
    this.enter('briefing');
  }

  /**
   * Whether a banner should move on: timed out, or confirmed after the minimum delay.
   *
   * @param commands - This tick's commands.
   * @param timeout - Ticks after which it moves on by itself (`Infinity` for never).
   * @returns `true` to move on.
   */
  private advanced(commands: readonly Command[], timeout: number): boolean {
    return (
      this.modeTicks >= timeout ||
      (this.modeTicks >= MIN_SKIP_TICKS && commands.includes('confirm'))
    );
  }

  /** Advance the session by one tick. */
  tick(): void {
    const commands = this.input.takeCommands();
    this.modeTicks += 1;
    if (commands.includes('mute')) {
      this.sound.toggleMute();
    }
    if (this.demo && commands.includes('quit')) {
      // Q leaves the demo from any screen; the menu hands the tank to the human.
      this.enter('menu');
    }
    switch (this.mode) {
      case 'menu':
        this.tickMenu(commands);
        break;
      case 'briefing':
        if (commands.includes('quit')) {
          this.enter('menu');
        } else if (this.advanced(commands, BRIEFING_TICKS)) {
          this.input.clearPending();
          this.enter('playing');
        }
        break;
      case 'playing':
        this.tickPlaying(commands);
        break;
      case 'paused':
        if (commands.includes('quit')) {
          this.enter('menu');
        } else if (commands.includes('pause')) {
          this.input.clearPending();
          this.enter('playing');
        }
        break;
      case 'cleared':
        if (this.advanced(commands, RESULT_TICKS)) {
          if (this.levelIndex + 1 >= this.levels.length) {
            this.enter('victory');
          } else {
            this.levelIndex += 1;
            this.attempt = 0;
            this.brief();
          }
        }
        break;
      case 'defeated':
        if (this.advanced(commands, RESULT_TICKS)) {
          if (this.lives > 0) {
            this.attempt += 1;
            this.brief();
          } else {
            this.enter('gameover');
          }
        }
        break;
      case 'gameover':
      case 'victory':
        if (commands.includes('quit') || this.advanced(commands, Infinity)) {
          this.enter('menu');
        }
        break;
    }
    this.effects.update();
  }

  /**
   * Start a run at a level against the given enemies, as the menu does.
   *
   * @param levelIndex - 0-based level.
   * @param opponents - Who drives the enemies.
   */
  start(levelIndex: number, opponents: OpponentMode): void {
    this.menu = {
      ...this.menu,
      level: levelIndex,
      opponents: OPPONENT_MODES.indexOf(opponents),
    };
    this.levelIndex = levelIndex;
    this.lives = START_LIVES;
    this.attempt = 0;
    this.brief();
  }

  /**
   * The menu: apply commands, start a run when an entry is confirmed.
   *
   * @param commands - This tick's commands.
   */
  private tickMenu(commands: readonly Command[]): void {
    for (const command of commands) {
      const { state, start } = updateMenu(this.menu, command, this.levels.length);
      if (MENU_MOVES.has(command)) {
        this.sound.ui('move');
      }
      this.menu = state;
      if (start !== null) {
        this.sound.ui('confirm');
        this.start(start, this.opponents);
        return;
      }
    }
  }

  /**
   * One tick of play: pause, or step the world and check for the end of the level.
   *
   * @param commands - This tick's commands.
   */
  private tickPlaying(commands: readonly Command[]): void {
    if (commands.includes('pause')) {
      this.enter('paused');
      return;
    }
    // `brief` always builds a world before play starts.
    const world = this.world as World;
    step(world, collectActions(world, this.controllers));
    this.effects.ingest(world, world.events);
    this.sound.events(world, world.events);
    this.sound.engines(world);
    const status = matchStatus(world);
    if (!status.over) {
      return;
    }
    if (status.winner === PLAYER_TEAM) {
      this.enter('cleared');
    } else {
      this.lives -= 1;
      this.enter('defeated');
    }
  }

  /**
   * Draw the current mode.
   *
   * @param ctx - The canvas context.
   */
  render(ctx: CanvasRenderingContext2D): void {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (this.mode === 'menu') {
      drawMenu(ctx, this.menu, this.levels);
      return;
    }
    // Every mode but the menu comes after `brief`, which builds a world.
    const world = this.world as World;
    ctx.fillStyle = PALETTE.backdrop;
    ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
    applyView(ctx, this.view);
    drawWorld(ctx, world, this.effects);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    drawHud(ctx, world, {
      level: this.levelIndex + 1,
      levels: this.levels.length,
      name: this.level.name,
      lives: this.lives,
      demo: this.demo,
      muted: this.sound.muted,
    });
    const overlay = this.overlay(world);
    if (overlay !== null) {
      drawOverlay(ctx, overlay.title, overlay.color, overlay.lines);
    }
  }

  /**
   * The banner of the current mode.
   *
   * @param world - The current world.
   * @returns Title, colour and lines, or `null` while playing.
   */
  private overlay(world: World): { title: string; color: string; lines: OverlayLine[] } | null {
    const level = this.level;
    const levels = this.levels.length;
    switch (this.mode) {
      case 'briefing':
        return {
          title: `LEVEL ${this.levelIndex + 1}`,
          color: PALETTE.accent,
          lines: [
            { text: level.name, color: PALETTE.text },
            { text: `Enemies: ${roster(level, this.opponents)}` },
            {
              text: this.demo
                ? 'Demo: a rule bot drives your tank. Q for the menu, then play yourself'
                : 'Click or press Enter to start',
            },
          ],
        };
      case 'paused':
        return {
          title: 'PAUSED',
          color: PALETTE.text,
          lines: [{ text: 'P or Esc to resume' }, { text: 'Q to quit to the menu' }],
        };
      case 'cleared':
        return {
          title: 'CLEARED',
          color: PALETTE.accent,
          lines: [
            { text: `${level.name} is clear`, color: PALETTE.text },
            {
              text:
                this.levelIndex + 1 < levels
                  ? `Next: level ${this.levelIndex + 2}`
                  : 'Last arena down',
            },
          ],
        };
      case 'defeated': {
        const self = (world.tanks[0] as Tank).stats.selfKills > 0;
        return {
          title: 'DESTROYED',
          color: PALETTE.danger,
          lines: [
            {
              text: self ? 'Your own shot came back for you' : 'An enemy got you',
              color: PALETTE.text,
            },
            { text: this.lives > 0 ? `Lives left: ${this.lives}` : 'No lives left' },
          ],
        };
      }
      case 'gameover':
        return {
          title: 'GAME OVER',
          color: PALETTE.danger,
          lines: [
            { text: `Reached level ${this.levelIndex + 1} of ${levels}`, color: PALETTE.text },
            { text: 'Click or press Enter for the menu' },
          ],
        };
      case 'victory':
        return {
          title: 'ALL CLEAR',
          color: PALETTE.accent,
          lines: [
            {
              text: `Every arena cleared with ${this.lives} of ${START_LIVES} lives`,
              color: PALETTE.text,
            },
            { text: 'Click or press Enter for the menu' },
          ],
        };
      default:
        return null;
    }
  }
}
