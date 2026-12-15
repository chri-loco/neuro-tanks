/**
 * Mapping between world units and canvas pixels.
 *
 * @remarks
 * A level is scaled uniformly to fit the canvas and centred; campaign levels are exactly 24 × 16
 * tiles, so for them the mapping is the identity. The mouse arrives in canvas pixels and is turned
 * back into world units to aim the turret.
 *
 * @packageDocumentation
 */

import type { Level, Point } from '../engine/level.ts';
import { TILE_SIZE } from '../engine/specs.ts';

/** A uniform scale plus an offset. */
export interface View {
  /** Canvas pixels per world unit. */
  readonly scale: number;
  /** Canvas X of world X = 0. */
  readonly offsetX: number;
  /** Canvas Y of world Y = 0. */
  readonly offsetY: number;
}

/** The identity view. */
export const IDENTITY_VIEW: View = { scale: 1, offsetX: 0, offsetY: 0 };

/**
 * The view that fits a level inside a canvas, centred.
 *
 * @param level - The level.
 * @param width - Canvas width in pixels.
 * @param height - Canvas height in pixels.
 * @returns The view.
 */
export function fitView(level: Level, width: number, height: number): View {
  const worldWidth = level.width * TILE_SIZE;
  const worldHeight = level.height * TILE_SIZE;
  const scale = Math.min(width / worldWidth, height / worldHeight);
  return {
    scale,
    offsetX: (width - worldWidth * scale) / 2,
    offsetY: (height - worldHeight * scale) / 2,
  };
}

/**
 * Canvas pixel → world point.
 *
 * @param view - The view.
 * @param x - Canvas X.
 * @param y - Canvas Y.
 * @returns The world point.
 */
export function toWorld(view: View, x: number, y: number): Point {
  return { x: (x - view.offsetX) / view.scale, y: (y - view.offsetY) / view.scale };
}

/**
 * Apply a view to a 2D context, so drawing happens in world units.
 *
 * @param ctx - The context (its transform is replaced).
 * @param view - The view.
 */
export function applyView(ctx: CanvasRenderingContext2D, view: View): void {
  ctx.setTransform(view.scale, 0, 0, view.scale, view.offsetX, view.offsetY);
}
