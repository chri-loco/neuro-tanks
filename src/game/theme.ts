/**
 * The game's own look: screen size, palette, chassis colours and fonts.
 *
 * @remarks
 * A "circuit board" arena: a dark navy floor with a faint trace grid, walls outlined in cyan, the
 * human's tank in amber. Every colour here is the project's own choice.
 *
 * @packageDocumentation
 */

import type { TankKind } from '../engine/specs.ts';

/** Logical canvas width in pixels; CSS scales the canvas to the window. */
export const CANVAS_WIDTH = 960;
/** Logical canvas height in pixels (24 × 16 tiles of 40 px). */
export const CANVAS_HEIGHT = 640;

/** Palette of the arena and the interface. */
export const PALETTE = {
  /** Page background around the arena. */
  backdrop: '#060b16',
  /** Floor tiles. */
  floor: '#0b1324',
  /** Trace grid on the floor. */
  grid: '#15274a',
  /** Solder points on the grid. */
  via: '#1f3866',
  /** Wall fill. */
  wallFill: '#0f2a40',
  /** Wall outline on faces open to the floor. */
  wall: '#2ee6d6',
  /** Ditch fill. */
  ditch: '#05101f',
  /** Ripples on a ditch. */
  ditchWave: '#1f4f7a',
  /** Crate fill. */
  crate: '#c98a3a',
  /** Crate bracing. */
  crateEdge: '#7a4f1d',
  /** Bullet core. */
  bullet: '#e6f1ff',
  /** Mine casing. */
  mine: '#1b1b2f',
  /** Armed mine light. */
  mineLight: '#ff4d4d',
  /** Scorch marks. */
  scorch: '#04070d',
  /** Main text. */
  text: '#e6f1ff',
  /** Secondary text. */
  muted: '#7d8fb3',
  /** Highlighted menu entry and good news. */
  accent: '#2ee6d6',
  /** Bad news. */
  danger: '#ff6b6b',
  /** Translucent panel behind overlay text. */
  panel: 'rgba(6, 11, 22, 0.78)',
} as const;

/** Body colour of each chassis. */
export const KIND_COLORS: Readonly<Record<TankKind, string>> = {
  player: '#ffb347',
  sentry: '#8aa1c1',
  rover: '#9be564',
  lancer: '#ff6b6b',
  warden: '#b388ff',
  neuro: '#ff3fa4',
};

/** Name shown for each enemy chassis in briefings. */
export const KIND_LABELS: Readonly<Record<TankKind, string>> = {
  player: 'You',
  sentry: 'Sentry',
  rover: 'Rover',
  lancer: 'Lancer',
  warden: 'Warden',
  neuro: 'Neuro',
};

/**
 * A CSS font string in the game's typeface.
 *
 * @param size - Size in pixels.
 * @param bold - Bold weight.
 * @returns The font string.
 */
export function font(size: number, bold = false): string {
  return `${bold ? 'bold ' : ''}${size}px system-ui, sans-serif`;
}
