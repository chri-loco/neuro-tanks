/** Shared builders for engine tests (not a test file: no mirror, no TSDoc rule). */
import { parseLevel } from '../../src/engine/level.ts';
import type { Level } from '../../src/engine/level.ts';
import type { TankKind } from '../../src/engine/specs.ts';
import { IDLE } from '../../src/engine/types.ts';
import type { Action, Tank, World } from '../../src/engine/types.ts';
import { createWorld } from '../../src/engine/world.ts';
import type { WorldOptions } from '../../src/engine/world.ts';

/** 12 × 8 open arena, player on the left, one enemy on the right. */
export const OPEN = [
  '############',
  '#..........#',
  '#.P......E.#',
  '#..........#',
  '#..........#',
  '#..........#',
  '#..........#',
  '############',
];

/** Every tile type: walls, a ditch row, crates, two enemies. */
export const MIXED = [
  '################',
  '#P.....#.......#',
  '#......#...E...#',
  '#..x...#.......#',
  '#..x...........#',
  '#~~~~~...xx....#',
  '#..........E...#',
  '################',
];

/**
 * Build a level from rows.
 *
 * @param tiles - Rows of tile characters.
 * @param enemies - Chassis per `E` (default: `rover` for each).
 * @param id - Level id.
 * @returns The parsed level.
 */
export function makeLevel(tiles: string[], enemies?: TankKind[], id = 'test'): Level {
  const count = tiles.join('').split('E').length - 1;
  return parseLevel({
    id,
    name: 'Test',
    tiles,
    enemies: enemies ?? Array.from({ length: count }, () => 'rover'),
  });
}

/**
 * Build a world on a level.
 *
 * @param tiles - Rows of tile characters (default {@link OPEN}).
 * @param options - World options (default seed 1).
 * @param enemies - Chassis per `E`.
 * @returns The world.
 */
export function makeWorld(
  tiles: string[] = OPEN,
  options: WorldOptions = { seed: 1 },
  enemies?: TankKind[],
): World {
  return createWorld(makeLevel(tiles, enemies), options);
}

/**
 * An action with some fields set.
 *
 * @param fields - Fields to override.
 * @returns The action.
 */
export function act(fields: Partial<Action>): Action {
  return { ...IDLE, ...fields };
}

/**
 * Place a tank exactly.
 *
 * @param world - The world.
 * @param id - Tank id.
 * @param x - X.
 * @param y - Y.
 * @param turret - Turret angle.
 * @returns The tank.
 */
export function place(world: World, id: number, x: number, y: number, turret = 0): Tank {
  const tank = world.tanks[id];
  if (tank === undefined) {
    throw new Error(`no tank ${id}`);
  }
  tank.x = x;
  tank.y = y;
  tank.turret = turret;
  return tank;
}

/**
 * A tank by id, failing the test if it does not exist.
 *
 * @param world - The world.
 * @param id - Tank id.
 * @returns The tank.
 */
export function tank(world: World, id: number): Tank {
  const found = world.tanks[id];
  if (found === undefined) {
    throw new Error(`no tank ${id}`);
  }
  return found;
}
