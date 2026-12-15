import { describe, expect, it } from 'vitest';

import {
  distanceAt,
  flowField,
  randomWaypoint,
  steer,
  tileOf,
  UNREACHABLE,
} from '../../src/ai/navigation.ts';
import { Rng } from '../../src/engine/rng.ts';
import { makeWorld } from '../engine/fixtures.ts';

/** A corridor with a ditch, a crate and a sealed cell on the right. */
const MAZE = [
  '#########',
  '#P..#...#',
  '#.#.#.#.#',
  '#.#...#E#',
  '#~#####x#',
  '#...#.#.#',
  '#########',
];

describe('tileOf', () => {
  it('maps world points to tiles', () => {
    expect(tileOf({ x: 0, y: 0 })).toEqual({ col: 0, row: 0 });
    expect(tileOf({ x: 79.9, y: 40 })).toEqual({ col: 1, row: 1 });
  });
});

describe('flowField', () => {
  it('counts 4-neighbour steps through floor only', () => {
    const world = makeWorld(MAZE);
    const field = flowField(world, 1, 1);
    expect(distanceAt(field, 1, 1)).toBe(0);
    expect(distanceAt(field, 3, 1)).toBe(2);
    // Around the wall at (4,1): down column 3, right along row 3, up column 5.
    expect(distanceAt(field, 5, 1)).toBe(8);
    expect(distanceAt(field, 7, 3)).toBe(12);
    // The ditch, the crate and the sealed cell (5,5) are unreachable; so are walls.
    expect(distanceAt(field, 1, 4)).toBe(UNREACHABLE);
    expect(distanceAt(field, 7, 4)).toBe(UNREACHABLE);
    expect(distanceAt(field, 5, 5)).toBe(UNREACHABLE);
    expect(distanceAt(field, 0, 0)).toBe(UNREACHABLE);
  });

  it('opens up when a crate is gone', () => {
    const world = makeWorld(MAZE);
    world.tiles[4 * world.level.width + 7] = 0;
    expect(distanceAt(flowField(world, 1, 1), 7, 5)).toBe(14);
  });

  it('gives a goal outside the grid an empty field', () => {
    const world = makeWorld(MAZE);
    const field = flowField(world, -1, 3);
    expect(field.dist.every((steps) => steps === UNREACHABLE)).toBe(true);
    expect(flowField(world, 3, 99).dist.every((steps) => steps === UNREACHABLE)).toBe(true);
  });
});

describe('distanceAt', () => {
  it('reads outside the grid as unreachable', () => {
    const field = flowField(makeWorld(MAZE), 1, 1);
    expect(distanceAt(field, -1, 1)).toBe(UNREACHABLE);
    expect(distanceAt(field, 1, -1)).toBe(UNREACHABLE);
    expect(distanceAt(field, 9, 1)).toBe(UNREACHABLE);
    expect(distanceAt(field, 1, 7)).toBe(UNREACHABLE);
  });
});

describe('steer', () => {
  it('heads for the centre of the next tile on the path', () => {
    const field = flowField(makeWorld(MAZE), 5, 1);
    // From (3,1) the path goes down to (3,2).
    expect(steer(field, { x: 140, y: 60 })).toEqual({ x: 0, y: 1 });
    // Off-centre on (3,3), the next tile is (4,3): the direction also corrects the offset.
    const dir = steer(field, { x: 140, y: 150 });
    expect(dir?.x).toBeGreaterThan(0.9);
    expect(dir?.y).toBeLessThan(0);
  });

  it('settles on the goal centre, and gives up when unreachable', () => {
    const field = flowField(makeWorld(MAZE), 1, 1);
    expect(steer(field, { x: 70, y: 60 })).toEqual({ x: -1, y: 0 });
    expect(steer(field, { x: 60.5, y: 60 })).toBeNull();
    expect(steer(field, { x: 220, y: 220 })).toBeNull();
  });
});

describe('randomWaypoint', () => {
  it('prefers tiles at least the minimum number of steps away', () => {
    const field = flowField(makeWorld(MAZE), 1, 1);
    const rng = new Rng(3);
    for (let i = 0; i < 20; i++) {
      const point = randomWaypoint(field, rng, 10);
      const { col, row } = tileOf(point);
      expect(distanceAt(field, col, row)).toBeGreaterThanOrEqual(10);
      expect(point.x % 40).toBe(20);
    }
  });

  it('falls back to any reachable tile, then to the goal itself', () => {
    const world = makeWorld(MAZE);
    const near = randomWaypoint(flowField(world, 1, 1), new Rng(1), 99);
    const { col, row } = tileOf(near);
    expect(distanceAt(flowField(world, 1, 1), col, row)).not.toBe(UNREACHABLE);
    expect(randomWaypoint(flowField(world, -1, 3), new Rng(1), 1)).toEqual({ x: -20, y: 140 });
  });
});
