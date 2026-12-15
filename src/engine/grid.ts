/**
 * Tile queries on a world: what blocks tanks, what blocks bullets, and circle–tile collision.
 *
 * @packageDocumentation
 */

import { Tile } from './level.ts';
import type { TileCode } from './level.ts';
import { TILE_SIZE } from './specs.ts';
import type { World } from './types.ts';

/**
 * Tile at a grid position; anything outside the grid reads as a wall.
 *
 * @param world - The world.
 * @param col - Column.
 * @param row - Row.
 * @returns The tile code.
 */
export function tileAt(world: World, col: number, row: number): TileCode {
  const { width, height } = world.level;
  if (col < 0 || row < 0 || col >= width || row >= height) {
    return Tile.Wall;
  }
  return world.tiles[row * width + col] as TileCode;
}

/**
 * Tile under a world point.
 *
 * @param world - The world.
 * @param x - World X.
 * @param y - World Y.
 * @returns The tile code.
 */
export function tileAtPoint(world: World, x: number, y: number): TileCode {
  return tileAt(world, Math.floor(x / TILE_SIZE), Math.floor(y / TILE_SIZE));
}

/**
 * Whether a tile stops tanks: everything but floor (walls, ditches, crates).
 *
 * @param code - Tile code.
 * @returns `true` if tanks cannot enter it.
 */
export function blocksTank(code: TileCode): boolean {
  return code !== Tile.Floor;
}

/**
 * Whether a tile stops bullets and sight: walls and crates (bullets fly over ditches).
 *
 * @param code - Tile code.
 * @returns `true` if bullets bounce off it.
 */
export function blocksBullet(code: TileCode): boolean {
  return code === Tile.Wall || code === Tile.Crate;
}

/**
 * Push a circle out of every tank-blocking tile it overlaps.
 *
 * @remarks
 * Tiles in the 3 × 3 neighbourhood are checked in a fixed order; each overlap moves the circle
 * along the normal from the tile's closest point. Two passes settle corners. A circle whose centre
 * is inside a tile (which a step never causes) is pushed out along X.
 *
 * @param world - The world.
 * @param pos - Circle centre, updated in place.
 * @param radius - Circle radius.
 */
export function pushOutOfTiles(world: World, pos: { x: number; y: number }, radius: number): void {
  for (let pass = 0; pass < 2; pass++) {
    const col0 = Math.floor(pos.x / TILE_SIZE);
    const row0 = Math.floor(pos.y / TILE_SIZE);
    for (let row = row0 - 1; row <= row0 + 1; row++) {
      for (let col = col0 - 1; col <= col0 + 1; col++) {
        if (!blocksTank(tileAt(world, col, row))) {
          continue;
        }
        const left = col * TILE_SIZE;
        const top = row * TILE_SIZE;
        const nearX = Math.min(Math.max(pos.x, left), left + TILE_SIZE);
        const nearY = Math.min(Math.max(pos.y, top), top + TILE_SIZE);
        const dx = pos.x - nearX;
        const dy = pos.y - nearY;
        const distSq = dx * dx + dy * dy;
        if (distSq >= radius * radius) {
          continue;
        }
        if (distSq === 0) {
          const centre = left + TILE_SIZE / 2;
          pos.x = pos.x < centre ? left - radius : left + TILE_SIZE + radius;
          continue;
        }
        const dist = Math.sqrt(distSq);
        const push = (radius - dist) / dist;
        pos.x += dx * push;
        pos.y += dy * push;
      }
    }
  }
}
