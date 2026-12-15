import { describe, expect, it } from 'vitest';

import {
  alliesOf,
  canSee,
  clearShot,
  nearestVisibleEnemy,
  TargetMemory,
} from '../../src/ai/perception.ts';
import { makeWorld, place, tank } from '../engine/fixtures.ts';

/** Player left, enemy right, a wall pillar between them on row 2. */
const PILLAR = ['############', '#..........#', '#.P...#..E.#', '#..........#', '############'];

/** Same, with a ditch instead of the pillar. */
const DITCH = ['############', '#..........#', '#.P...~..E.#', '#..........#', '############'];

/** Three enemies for the nearest-enemy tests. */
const CROWD = ['############', '#.E......E.#', '#.P........#', '#.....#..E.#', '############'];

describe('canSee', () => {
  it('is blocked by walls and not by ditches', () => {
    const walled = makeWorld(PILLAR);
    expect(canSee(walled, tank(walled, 0), tank(walled, 1))).toBe(false);
    const ditched = makeWorld(DITCH);
    expect(canSee(ditched, tank(ditched, 0), tank(ditched, 1))).toBe(true);
  });
});

describe('clearShot', () => {
  it('rejects a line a bullet would clip on a corner the thin ray misses', () => {
    const world = makeWorld(PILLAR);
    // The pillar spans y 80–120 at column 6; a line at y = 77 passes 3 units above it.
    const from = { x: 100, y: 77 };
    const to = { x: 380, y: 77 };
    place(world, 0, from.x, from.y);
    place(world, 1, to.x, to.y);
    expect(canSee(world, tank(world, 0), tank(world, 1))).toBe(true);
    expect(clearShot(world, from, to)).toBe(false);
    expect(clearShot(world, { x: 100, y: 60 }, { x: 380, y: 60 })).toBe(true);
  });

  it('treats a zero-length line as clear on open floor', () => {
    const world = makeWorld(PILLAR);
    expect(clearShot(world, { x: 100, y: 100 }, { x: 100, y: 100 })).toBe(true);
  });
});

describe('nearestVisibleEnemy', () => {
  it('picks the nearest visible opponent and skips hidden, dead and allied tanks', () => {
    const world = makeWorld(CROWD);
    const me = tank(world, 0);
    // Tank 1 (top left) is nearest; tank 3 (behind the pillar) is hidden; tank 2 is far right.
    expect(nearestVisibleEnemy(world, me)?.id).toBe(1);
    tank(world, 1).alive = false;
    expect(nearestVisibleEnemy(world, me)?.id).toBe(2);
    tank(world, 2).alive = false;
    expect(nearestVisibleEnemy(world, me)).toBeNull();
    // From an enemy's point of view, the other enemies are allies, not targets.
    expect(nearestVisibleEnemy(world, tank(world, 3))?.id).toBeUndefined();
    place(world, 0, 330, 100);
    expect(nearestVisibleEnemy(world, tank(world, 3))?.id).toBe(0);
  });
});

describe('alliesOf', () => {
  it('lists living teammates, not the tank itself', () => {
    const world = makeWorld(CROWD);
    expect(alliesOf(world, tank(world, 1)).map((t) => t.id)).toEqual([2, 3]);
    tank(world, 2).alive = false;
    expect(alliesOf(world, tank(world, 1)).map((t) => t.id)).toEqual([3]);
    expect(alliesOf(world, tank(world, 0))).toEqual([]);
  });
});

describe('TargetMemory', () => {
  it('remembers a sighting for its duration, then forgets it', () => {
    const world = makeWorld(PILLAR);
    const memory = new TargetMemory(10);
    expect(memory.recall(0)).toBeNull();
    const seen = memory.see(tank(world, 1), 5);
    expect(seen).toMatchObject({ id: 1, tick: 5, vx: 0, vy: 0 });
    expect(memory.recall(15)).toBe(seen);
    expect(memory.recall(16)).toBeNull();
    memory.forget();
    expect(memory.recall(5)).toBeNull();
  });

  it('estimates velocity only from consecutive sightings of the same tank', () => {
    const world = makeWorld(CROWD);
    const memory = new TargetMemory(60);
    const target = place(world, 1, 100, 60);
    memory.see(target, 1);
    place(world, 1, 103, 58);
    expect(memory.see(target, 2)).toMatchObject({ vx: 3, vy: -2 });
    // A gap of one tick: no estimate.
    expect(memory.see(target, 4)).toMatchObject({ vx: 0, vy: 0 });
    // Another tank right after: no estimate either.
    expect(memory.see(tank(world, 2), 5)).toMatchObject({ id: 2, vx: 0, vy: 0 });
  });
});
