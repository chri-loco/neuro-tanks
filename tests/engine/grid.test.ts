import { describe, expect, it } from 'vitest';

import {
  blocksBullet,
  blocksTank,
  pushOutOfTiles,
  tileAt,
  tileAtPoint,
} from '../../src/engine/grid.ts';
import { Tile } from '../../src/engine/level.ts';
import { MIXED, makeWorld } from './fixtures.ts';

describe('tile queries', () => {
  const world = makeWorld(MIXED);

  it('reads tiles and treats the outside as wall', () => {
    expect(tileAt(world, 1, 1)).toBe(Tile.Floor);
    expect(tileAt(world, 7, 1)).toBe(Tile.Wall);
    expect(tileAt(world, -1, 0)).toBe(Tile.Wall);
    expect(tileAt(world, 0, -1)).toBe(Tile.Wall);
    expect(tileAt(world, 16, 0)).toBe(Tile.Wall);
    expect(tileAt(world, 0, 8)).toBe(Tile.Wall);
    expect(tileAtPoint(world, 125, 125)).toBe(Tile.Crate);
  });

  it('lets bullets over ditches but not tanks', () => {
    expect([Tile.Floor, Tile.Wall, Tile.Ditch, Tile.Crate].map(blocksTank)).toEqual([
      false,
      true,
      true,
      true,
    ]);
    expect([Tile.Floor, Tile.Wall, Tile.Ditch, Tile.Crate].map(blocksBullet)).toEqual([
      false,
      true,
      false,
      true,
    ]);
  });
});

describe('pushOutOfTiles', () => {
  const world = makeWorld();

  it('leaves a circle clear of walls where it is', () => {
    const pos = { x: 200, y: 150 };
    pushOutOfTiles(world, pos, 14);
    expect(pos).toEqual({ x: 200, y: 150 });
  });

  it('pushes a circle out of a wall face', () => {
    const pos = { x: 50, y: 150 };
    pushOutOfTiles(world, pos, 14);
    expect(pos.x).toBeCloseTo(54, 10);
    expect(pos.y).toBe(150);
  });

  it('pushes a circle out of a corner along the diagonal', () => {
    const pos = { x: 45, y: 45 };
    pushOutOfTiles(world, pos, 14);
    expect(pos.x).toBeCloseTo(54, 10);
    expect(pos.y).toBeCloseTo(54, 10);
  });

  it('pushes a centre inside a tile out along X, toward the nearer side', () => {
    const left = { x: 85, y: 100 };
    pushOutOfTiles(makeWorld(['#####', '#...#', '#P#E#', '#...#', '#####']), left, 14);
    expect(left.x).toBe(66);
    const right = { x: 115, y: 100 };
    pushOutOfTiles(makeWorld(['#####', '#...#', '#P#E#', '#...#', '#####']), right, 14);
    expect(right.x).toBe(134);
  });
});
