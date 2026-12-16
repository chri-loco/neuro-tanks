/**
 * The title menu: start the campaign from the first level or from any level, against rule bots or
 * evolved networks.
 *
 * @remarks
 * The menu is a tiny state (selected entry, chosen level) updated by commands; drawing is a pure
 * function of that state, so both are tested without a browser.
 *
 * @packageDocumentation
 */

import type { Level } from '../engine/level.ts';
import type { Command } from './input.ts';
import { OPPONENT_LABELS, OPPONENT_MODES } from './opponents.ts';
import type { OpponentMode } from './opponents.ts';
import { CANVAS_HEIGHT, CANVAS_WIDTH, font, KIND_COLORS, PALETTE } from './theme.ts';

/** Entries of the menu, top to bottom. */
export const MENU_ENTRIES = ['campaign', 'level', 'enemies'] as const;

/** State of the menu. */
export interface MenuState {
  /** Index of the highlighted entry in {@link MENU_ENTRIES}. */
  readonly selected: number;
  /** Level chosen on the `level` entry (0-based). */
  readonly level: number;
  /** Index in {@link OPPONENT_MODES} chosen on the `enemies` entry. */
  readonly opponents: number;
}

/** The menu as it opens. */
export const INITIAL_MENU: MenuState = { selected: 0, level: 0, opponents: 0 };

/** Result of a command on the menu. */
export interface MenuUpdate {
  /** The new state. */
  readonly state: MenuState;
  /** Level to start (0-based), or `null` to stay in the menu. */
  readonly start: number | null;
}

/**
 * Apply a command to the menu.
 *
 * @param state - Current state.
 * @param command - The command.
 * @param levels - Number of levels in the campaign.
 * @returns The new state, and the level to start if the command confirmed an entry.
 */
export function updateMenu(state: MenuState, command: Command, levels: number): MenuUpdate {
  const entries = MENU_ENTRIES.length;
  switch (command) {
    case 'up':
      return {
        state: { ...state, selected: (state.selected + entries - 1) % entries },
        start: null,
      };
    case 'down':
      return { state: { ...state, selected: (state.selected + 1) % entries }, start: null };
    case 'left':
    case 'right': {
      const entry = MENU_ENTRIES[state.selected];
      if (entry === 'level') {
        const delta = command === 'left' ? levels - 1 : 1;
        return { state: { ...state, level: (state.level + delta) % levels }, start: null };
      }
      if (entry === 'enemies') {
        const modes = OPPONENT_MODES.length;
        const delta = command === 'left' ? modes - 1 : 1;
        return {
          state: { ...state, opponents: (state.opponents + delta) % modes },
          start: null,
        };
      }
      return { state, start: null };
    }
    case 'confirm':
      return { state, start: MENU_ENTRIES[state.selected] === 'level' ? state.level : 0 };
    case 'pause':
    case 'quit':
    case 'mute':
      return { state, start: null };
  }
}

/**
 * Draw the title screen.
 *
 * @param ctx - Context with the identity transform.
 * @param state - Menu state.
 * @param levels - The campaign.
 */
export function drawMenu(
  ctx: CanvasRenderingContext2D,
  state: MenuState,
  levels: readonly Level[],
): void {
  ctx.fillStyle = PALETTE.floor;
  ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
  ctx.strokeStyle = PALETTE.grid;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = 40; x < CANVAS_WIDTH; x += 40) {
    ctx.moveTo(x + 0.5, 0);
    ctx.lineTo(x + 0.5, CANVAS_HEIGHT);
  }
  for (let y = 40; y < CANVAS_HEIGHT; y += 40) {
    ctx.moveTo(0, y + 0.5);
    ctx.lineTo(CANVAS_WIDTH, y + 0.5);
  }
  ctx.stroke();
  ctx.strokeStyle = PALETTE.wall;
  ctx.lineWidth = 4;
  ctx.strokeRect(20, 20, CANVAS_WIDTH - 40, CANVAS_HEIGHT - 40);

  const middle = CANVAS_WIDTH / 2;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = KIND_COLORS.player;
  ctx.font = font(64, true);
  ctx.fillText('NEURO TANKS', middle, 150);
  ctx.fillStyle = PALETTE.muted;
  ctx.font = font(20);
  ctx.fillText('Bouncing shots, timed mines, friendly fire. Clear every arena.', middle, 205);

  // The menu only ever holds a valid level index.
  const chosen = levels[state.level] as Level;
  // Likewise for the enemy mode.
  const mode = OPPONENT_MODES[state.opponents] as OpponentMode;
  const labels = [
    'Start campaign',
    `Level ${state.level + 1}: ${chosen.name}`,
    `Enemies: ${OPPONENT_LABELS[mode]}`,
  ];
  labels.forEach((label, i) => {
    const active = i === state.selected;
    ctx.font = font(26, active);
    ctx.fillStyle = active ? PALETTE.accent : PALETTE.text;
    const text = active ? (i === 0 ? `▶  ${label}` : `◀  ${label}  ▶`) : label;
    ctx.fillText(text, middle, 285 + i * 50);
  });

  ctx.font = font(16);
  ctx.fillStyle = PALETTE.muted;
  const help = [
    'W/S or arrows choose · A/D change level or enemies · Enter or click starts · M mutes',
    'In the arena: WASD drive · mouse aims · click fires · Space drops a mine · P pauses',
    'Bullets bounce off walls and hit everyone, you included. Mines arm after a second.',
  ];
  help.forEach((line, i) => {
    ctx.fillText(line, middle, 470 + i * 28);
  });
}
