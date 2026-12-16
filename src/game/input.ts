/**
 * Keyboard and mouse: menu commands and the human's tank action.
 *
 * @remarks
 * Two kinds of input. **Commands** (`up`, `confirm`, `pause`, …) are discrete: each key press
 * queues one, and the session takes them once per tick. The **tank action** is continuous: WASD
 * or the arrows drive in world directions, the turret turns toward the mouse as fast as the
 * chassis allows, holding the left button fires whenever the gun is ready, and Space drops one mine
 * per press. Losing focus releases every key, so a tank never keeps driving on its own.
 *
 * @packageDocumentation
 */

import { turretCommand } from '../ai/aim.ts';
import { atan2 } from '../engine/math.ts';
import type { Action, Tank } from '../engine/types.ts';
import { toWorld } from './view.ts';
import type { View } from './view.ts';

/** A discrete interface command. */
export type Command = 'up' | 'down' | 'left' | 'right' | 'confirm' | 'pause' | 'quit' | 'mute';

/** Key code → command. */
export const KEY_COMMANDS: Readonly<Record<string, Command>> = {
  ArrowUp: 'up',
  KeyW: 'up',
  ArrowDown: 'down',
  KeyS: 'down',
  ArrowLeft: 'left',
  KeyA: 'left',
  ArrowRight: 'right',
  KeyD: 'right',
  Enter: 'confirm',
  Escape: 'pause',
  KeyP: 'pause',
  KeyQ: 'quit',
  KeyM: 'mute',
};

/** Keys whose browser default (scrolling) is suppressed while the game has focus. */
const CAPTURED = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space']);

/** What the session needs from the input each tick. */
export interface PlayerInput {
  /** Commands queued since the last call, oldest first. */
  takeCommands(): Command[];
  /** The human tank's action for this tick. */
  playerAction(tank: Tank, view: View): Action;
  /** Forget one-shot requests (a mine) made while the game was not running. */
  clearPending(): void;
}

/** Collects browser events into commands and a tank action. */
export class Input implements PlayerInput {
  /** Key codes held down. */
  private readonly held = new Set<string>();
  /** Commands not yet taken. */
  private commands: Command[] = [];
  /** Mouse position in canvas pixels, or `null` before the first move. */
  private mouse: { x: number; y: number } | null = null;
  /** Left button held. */
  private firing = false;
  /** A mine was asked for and not yet handed to the tank. */
  private minePending = false;

  /**
   * A key went down.
   *
   * @param code - `KeyboardEvent.code`.
   * @param repeat - `true` for auto-repeat events (they queue no command and no mine).
   */
  keyDown(code: string, repeat: boolean): void {
    this.held.add(code);
    if (repeat) {
      return;
    }
    const command = KEY_COMMANDS[code];
    if (command !== undefined) {
      this.commands.push(command);
    }
    if (code === 'Space') {
      this.minePending = true;
    }
  }

  /**
   * A key went up.
   *
   * @param code - `KeyboardEvent.code`.
   */
  keyUp(code: string): void {
    this.held.delete(code);
  }

  /**
   * The mouse moved.
   *
   * @param x - Canvas X in pixels.
   * @param y - Canvas Y in pixels.
   */
  mouseMove(x: number, y: number): void {
    this.mouse = { x, y };
  }

  /**
   * The left button went down or up.
   *
   * @param down - `true` when pressed.
   */
  mouseButton(down: boolean): void {
    if (down && !this.firing) {
      this.commands.push('confirm');
    }
    this.firing = down;
  }

  /** Forget a mine asked for while no tank was listening. */
  clearPending(): void {
    this.minePending = false;
  }

  /** The page lost focus: release everything. */
  release(): void {
    this.held.clear();
    this.firing = false;
    this.minePending = false;
  }

  /**
   * Commands queued since the last call.
   *
   * @returns The commands, oldest first; the queue is emptied.
   */
  takeCommands(): Command[] {
    const taken = this.commands;
    this.commands = [];
    return taken;
  }

  /**
   * Whether either of two keys is held.
   *
   * @param a - First key code.
   * @param b - Second key code.
   * @returns `true` if one of them is down.
   */
  private down(a: string, b: string): boolean {
    return this.held.has(a) || this.held.has(b);
  }

  /**
   * The human tank's action for this tick.
   *
   * @param tank - The human's tank.
   * @param view - The current view (to place the mouse in the world).
   * @returns Movement from the keys, turret toward the mouse, fire while the button is held, and a
   *   mine if Space was pressed since the last action.
   */
  playerAction(tank: Tank, view: View): Action {
    const moveX = Number(this.down('KeyD', 'ArrowRight')) - Number(this.down('KeyA', 'ArrowLeft'));
    const moveY = Number(this.down('KeyS', 'ArrowDown')) - Number(this.down('KeyW', 'ArrowUp'));
    let turret = 0;
    if (this.mouse !== null) {
      const aim = toWorld(view, this.mouse.x, this.mouse.y);
      turret = turretCommand(tank, atan2(aim.y - tank.y, aim.x - tank.x));
    }
    const mine = this.minePending;
    this.minePending = false;
    return { moveX, moveY, turret, fire: this.firing, mine };
  }

  /**
   * Listen to a page's keyboard and a canvas's mouse.
   *
   * @param keys - Where keyboard and focus events arrive (usually `window`).
   * @param canvas - The game canvas.
   * @returns A function that removes every listener.
   */
  attach(keys: EventTarget, canvas: HTMLCanvasElement): () => void {
    /**
     * Key pressed: queue its command; keep arrows and Space from scrolling the page.
     *
     * @param event - The DOM event.
     */
    const onKeyDown = (event: Event): void => {
      const { code, repeat } = event as KeyboardEvent;
      if (CAPTURED.has(code)) {
        event.preventDefault();
      }
      this.keyDown(code, repeat);
    };
    /**
     * Key released.
     *
     * @param event - The DOM event.
     */
    const onKeyUp = (event: Event): void => {
      this.keyUp((event as KeyboardEvent).code);
    };
    /**
     * Focus lost: release every key and button.
     */
    const onBlur = (): void => {
      this.release();
    };
    /**
     * Mouse moved: convert CSS pixels to canvas pixels (the canvas may be scaled by CSS).
     *
     * @param event - The DOM event.
     */
    const onMouseMove = (event: Event): void => {
      const { clientX, clientY } = event as MouseEvent;
      const rect = canvas.getBoundingClientRect();
      const sx = rect.width > 0 ? canvas.width / rect.width : 1;
      const sy = rect.height > 0 ? canvas.height / rect.height : 1;
      this.mouseMove((clientX - rect.left) * sx, (clientY - rect.top) * sy);
    };
    /**
     * Left button pressed over the canvas.
     *
     * @param event - The DOM event.
     */
    const onMouseDown = (event: Event): void => {
      if ((event as MouseEvent).button === 0) {
        this.mouseButton(true);
      }
    };
    /**
     * Left button released anywhere on the page.
     *
     * @param event - The DOM event.
     */
    const onMouseUp = (event: Event): void => {
      if ((event as MouseEvent).button === 0) {
        this.mouseButton(false);
      }
    };
    /**
     * No context menu over the canvas.
     *
     * @param event - The DOM event.
     */
    const onContextMenu = (event: Event): void => {
      event.preventDefault();
    };
    const listeners: [EventTarget, string, (event: Event) => void][] = [
      [keys, 'keydown', onKeyDown],
      [keys, 'keyup', onKeyUp],
      [keys, 'blur', onBlur],
      [canvas, 'mousemove', onMouseMove],
      [canvas, 'mousedown', onMouseDown],
      [keys, 'mouseup', onMouseUp],
      [canvas, 'contextmenu', onContextMenu],
    ];
    for (const [target, type, listener] of listeners) {
      target.addEventListener(type, listener);
    }
    return () => {
      for (const [target, type, listener] of listeners) {
        target.removeEventListener(type, listener);
      }
    };
  }
}
