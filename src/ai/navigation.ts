/**
 * Getting around the arena: breadth-first distance fields over the tile grid and steering along
 * them.
 *
 * @remarks
 * A {@link FlowField} holds, for every tile, the number of 4-neighbour steps to a goal tile through
 * tiles a tank can enter (floor only; walls, ditches and crates block). A tank follows it by
 * driving toward the centre of the neighbouring tile that is one step closer. Tanks are ignored
 * (they move); crates can disappear, so callers rebuild a field from time to time. A level is at
 * most 64 × 64 tiles, so a field costs a few thousand cell visits.
 *
 * @packageDocumentation
 */

import { blocksTank, tileAt } from '../engine/grid.ts';
import { tileCenter } from '../engine/level.ts';
import type { Point } from '../engine/level.ts';
import { length } from '../engine/math.ts';
import type { Rng } from '../engine/rng.ts';
import { TILE_SIZE } from '../engine/specs.ts';
import type { World } from '../engine/types.ts';

/** Distance of a tile that cannot reach the goal. */
export const UNREACHABLE = -1;

/** Steps from every tile to a goal tile. */
export interface FlowField {
  /** Goal column. */
  readonly goalCol: number;
  /** Goal row. */
  readonly goalRow: number;
  /** Grid width (columns). */
  readonly width: number;
  /** Row-major steps to the goal; {@link UNREACHABLE} where the goal cannot be reached. */
  readonly dist: Int32Array;
}

/** The four neighbour offsets, in a fixed order so ties always break the same way. */
const NEIGHBOURS: readonly (readonly [number, number])[] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

/**
 * Tile coordinates of a world point.
 *
 * @param point - World point.
 * @returns Column and row.
 */
export function tileOf(point: Point): { col: number; row: number } {
  return { col: Math.floor(point.x / TILE_SIZE), row: Math.floor(point.y / TILE_SIZE) };
}

/**
 * Build the distance field toward a goal tile.
 *
 * @remarks
 * The goal itself always gets distance 0, even if a tank could not stand on it, so a field toward
 * a tank that touches a wall still leads next to it.
 *
 * @param world - The world (current tiles: blown-up crates are open).
 * @param goalCol - Goal column.
 * @param goalRow - Goal row.
 * @returns The field.
 */
export function flowField(world: World, goalCol: number, goalRow: number): FlowField {
  const { width, height } = world.level;
  const dist = new Int32Array(width * height).fill(UNREACHABLE);
  const field: FlowField = { goalCol, goalRow, width, dist };
  if (goalCol < 0 || goalRow < 0 || goalCol >= width || goalRow >= height) {
    return field;
  }
  const queue: number[] = [goalRow * width + goalCol];
  dist[goalRow * width + goalCol] = 0;
  // The queue grows while it is walked: for-of visits the appended cells too.
  for (const index of queue) {
    const col = index % width;
    const row = (index - col) / width;
    const next = (dist[index] as number) + 1;
    for (const [dc, dr] of NEIGHBOURS) {
      const c = col + dc;
      const r = row + dr;
      if (blocksTank(tileAt(world, c, r))) {
        continue;
      }
      const neighbour = r * width + c;
      if (dist[neighbour] === UNREACHABLE) {
        dist[neighbour] = next;
        queue.push(neighbour);
      }
    }
  }
  return field;
}

/**
 * Steps from a tile to the field's goal.
 *
 * @param field - The field.
 * @param col - Column.
 * @param row - Row.
 * @returns The distance, or {@link UNREACHABLE} (also outside the grid).
 */
export function distanceAt(field: FlowField, col: number, row: number): number {
  if (col < 0 || row < 0 || col >= field.width) {
    return UNREACHABLE;
  }
  return field.dist[row * field.width + col] ?? UNREACHABLE;
}

/**
 * Unit direction that follows a field from a world point.
 *
 * @param field - The field.
 * @param from - Current position.
 * @returns Direction toward the centre of the next tile (or of the goal tile once on it), or
 *   `null` if the point cannot reach the goal or already sits on the goal's centre.
 */
export function steer(field: FlowField, from: Point): Point | null {
  const { col, row } = tileOf(from);
  const here = distanceAt(field, col, row);
  if (here === UNREACHABLE) {
    return null;
  }
  let target = tileCenter(col, row);
  if (here > 0) {
    for (const [dc, dr] of NEIGHBOURS) {
      if (distanceAt(field, col + dc, row + dr) === here - 1) {
        target = tileCenter(col + dc, row + dr);
        break;
      }
    }
  }
  const dx = target.x - from.x;
  const dy = target.y - from.y;
  const dist = length(dx, dy);
  return dist < 1 ? null : { x: dx / dist, y: dy / dist };
}

/**
 * Pick a random tile reachable from a field's goal, as a patrol waypoint.
 *
 * @param field - A field built from the bot's own tile.
 * @param rng - The bot's generator.
 * @param minSteps - Minimum distance in steps (falls back to any reachable tile if none is that far).
 * @returns The centre of the chosen tile (the goal's own centre if nothing is reachable).
 */
export function randomWaypoint(field: FlowField, rng: Rng, minSteps: number): Point {
  const far: number[] = [];
  const any: number[] = [];
  field.dist.forEach((steps, index) => {
    if (steps >= minSteps) {
      far.push(index);
    }
    if (steps !== UNREACHABLE) {
      any.push(index);
    }
  });
  const pool = far.length > 0 ? far : any;
  if (pool.length === 0) {
    return tileCenter(field.goalCol, field.goalRow);
  }
  const index = pool[rng.nextInt(pool.length)] as number;
  const col = index % field.width;
  return tileCenter(col, (index - col) / field.width);
}
