/**
 * Levels as data: the JSON format, its validation and the tile grid helpers.
 *
 * @remarks
 * A level is a rectangle of characters: `#` wall (blocks tanks and bullets), `~` ditch (blocks
 * tanks, bullets fly over it), `x` crate (blocks both, destroyed by mine blasts), `.` floor, `P`
 * the player's spawn, `E` an enemy spawn. The border must be walls, so nothing can leave the
 * arena. `enemies` lists the chassis of each `E`, in reading order (row by row, left to right).
 *
 * @packageDocumentation
 */

import { isTankKind, TILE_SIZE } from './specs.ts';
import type { TankKind } from './specs.ts';

/** Tile codes stored in a level grid. */
export const Tile = { Floor: 0, Wall: 1, Ditch: 2, Crate: 3 } as const;

/** One of the {@link Tile} codes. */
export type TileCode = (typeof Tile)[keyof typeof Tile];

/** Smallest and largest grid side accepted. */
const MIN_SIDE = 3;
const MAX_SIDE = 64;

/** Character → tile code; `P` and `E` are floor tiles with a spawn on them. */
const LEGEND: Readonly<Record<string, TileCode>> = {
  '.': Tile.Floor,
  '#': Tile.Wall,
  '~': Tile.Ditch,
  x: Tile.Crate,
  P: Tile.Floor,
  E: Tile.Floor,
};

/** Level as stored in `levels/**\/*.json`. */
export interface LevelData {
  /** Unique id, e.g. `campaign-03`. */
  readonly id: string;
  /** Name shown in the game. */
  readonly name: string;
  /** Rows of tile characters, all the same length. */
  readonly tiles: readonly string[];
  /** Chassis of each `E` spawn, in reading order. */
  readonly enemies: readonly TankKind[];
}

/** A point in world units. */
export interface Point {
  /** X coordinate. */
  readonly x: number;
  /** Y coordinate. */
  readonly y: number;
}

/** An enemy spawn: tile centre and chassis. */
export interface EnemySpawn extends Point {
  /** Chassis placed here. */
  readonly kind: TankKind;
}

/** A validated level, ready for the engine. */
export interface Level {
  /** Unique id. */
  readonly id: string;
  /** Display name. */
  readonly name: string;
  /** Columns. */
  readonly width: number;
  /** Rows. */
  readonly height: number;
  /** Row-major tile codes (`row * width + col`); never mutated, the world copies it. */
  readonly tiles: Readonly<Uint8Array>;
  /** Centre of the player's spawn tile. */
  readonly playerSpawn: Point;
  /** Enemy spawns in reading order. */
  readonly enemySpawns: readonly EnemySpawn[];
}

/** Raised when level data is malformed; the message says what and where. */
export class LevelError extends Error {
  /**
   * Create the error.
   *
   * @param id - Level id, or `?` if unknown.
   * @param message - What is wrong.
   */
  constructor(id: string, message: string) {
    super(`level ${id}: ${message}`);
    this.name = 'LevelError';
  }
}

/**
 * Centre of a tile in world units.
 *
 * @param col - Column.
 * @param row - Row.
 * @returns The world coordinates of the tile centre.
 */
export function tileCenter(col: number, row: number): Point {
  return { x: (col + 0.5) * TILE_SIZE, y: (row + 0.5) * TILE_SIZE };
}

/**
 * Check the JSON shape of a level before reading its grid.
 *
 * @param data - Parsed JSON.
 * @returns The data typed as {@link LevelData}.
 * @throws LevelError if a field is missing or has the wrong type.
 */
function checkShape(data: unknown): LevelData {
  if (typeof data !== 'object' || data === null) {
    throw new LevelError('?', 'not an object');
  }
  const record = data as Record<string, unknown>;
  const id = typeof record['id'] === 'string' && record['id'] !== '' ? record['id'] : null;
  if (id === null) {
    throw new LevelError('?', '"id" must be a non-empty string');
  }
  if (typeof record['name'] !== 'string' || record['name'] === '') {
    throw new LevelError(id, '"name" must be a non-empty string');
  }
  const tiles = record['tiles'];
  if (!Array.isArray(tiles) || !tiles.every((row): row is string => typeof row === 'string')) {
    throw new LevelError(id, '"tiles" must be an array of strings');
  }
  const enemies = record['enemies'];
  if (!Array.isArray(enemies) || !enemies.every((kind) => isTankKind(kind) && kind !== 'player')) {
    throw new LevelError(id, '"enemies" must list enemy chassis names');
  }
  return { id, name: record['name'], tiles, enemies };
}

/**
 * Validate level JSON and build the engine's grid.
 *
 * @param data - Parsed JSON of a level file.
 * @returns The validated level.
 * @throws LevelError if the data is malformed: wrong types, ragged or out-of-range grid, unknown
 *   characters, an open border, not exactly one `P`, or `E` count different from `enemies`.
 */
export function parseLevel(data: unknown): Level {
  const { id, name, tiles: rows, enemies } = checkShape(data);
  const height = rows.length;
  const width = rows[0]?.length ?? 0;
  if (height < MIN_SIDE || height > MAX_SIDE || width < MIN_SIDE || width > MAX_SIDE) {
    throw new LevelError(id, `grid must be ${MIN_SIDE}–${MAX_SIDE} tiles per side`);
  }
  const tiles = new Uint8Array(width * height);
  const players: Point[] = [];
  const enemyPoints: Point[] = [];
  rows.forEach((line, row) => {
    if (line.length !== width) {
      throw new LevelError(id, `row ${row} has ${line.length} tiles, expected ${width}`);
    }
    for (let col = 0; col < width; col++) {
      const char = line.charAt(col);
      const code = LEGEND[char];
      if (code === undefined) {
        throw new LevelError(id, `unknown tile "${char}" at row ${row}, column ${col}`);
      }
      const border = row === 0 || col === 0 || row === height - 1 || col === width - 1;
      if (border && code !== Tile.Wall) {
        throw new LevelError(id, `border tile at row ${row}, column ${col} must be a wall`);
      }
      tiles[row * width + col] = code;
      if (char === 'P') {
        players.push(tileCenter(col, row));
      } else if (char === 'E') {
        enemyPoints.push(tileCenter(col, row));
      }
    }
  });
  const playerSpawn = players[0];
  if (players.length !== 1 || playerSpawn === undefined) {
    throw new LevelError(id, `needs exactly one P spawn, found ${players.length}`);
  }
  if (enemyPoints.length === 0 || enemyPoints.length !== enemies.length) {
    throw new LevelError(
      id,
      `has ${enemyPoints.length} E spawns but "enemies" lists ${enemies.length} (at least one)`,
    );
  }
  const enemySpawns = enemyPoints.map((point, i) => ({ ...point, kind: enemies[i] as TankKind }));
  return { id, name, width, height, tiles, playerSpawn, enemySpawns };
}
