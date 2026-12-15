import { describe, expect, it } from 'vitest';

import {
  applyDeaths,
  recordDeath,
  resolveBulletHits,
  sweptDistanceSq,
} from '../../src/engine/combat.ts';
import type { Deaths } from '../../src/engine/combat.ts';
import type { Bullet, Mine, World } from '../../src/engine/types.ts';
import { makeWorld, place, tank } from './fixtures.ts';

/**
 * Add a bullet that moved from (prevX, prevY) to (x, y) this tick.
 *
 * @param world - The world.
 * @param fields - Fields to set.
 * @returns The bullet.
 */
function bullet(world: World, fields: Partial<Bullet>): Bullet {
  const b: Bullet = {
    id: world.nextId++,
    owner: 0,
    team: 0,
    x: 0,
    y: 0,
    prevX: 0,
    prevY: 0,
    vx: 0,
    vy: 0,
    bounces: 0,
    maxBounces: 1,
    alive: true,
    ...fields,
  };
  // Unless the test says otherwise, the bullet did not move this tick.
  if (fields.prevX === undefined) {
    b.prevX = b.x;
    b.prevY = b.y;
  }
  world.bullets.push(b);
  return b;
}

/**
 * Add a mine.
 *
 * @param world - The world.
 * @param x - X.
 * @param y - Y.
 * @returns The mine.
 */
function mine(world: World, x: number, y: number): Mine {
  const m: Mine = { id: world.nextId++, owner: 0, team: 0, x, y, age: 0, alive: true };
  world.mines.push(m);
  return m;
}

describe('recordDeath', () => {
  it('keeps the first cause found', () => {
    const deaths: Deaths = new Map();
    recordDeath(deaths, 3, { killer: 1, cause: 'bullet' });
    recordDeath(deaths, 3, { killer: 2, cause: 'mine' });
    expect(deaths.get(3)).toEqual({ killer: 1, cause: 'bullet' });
  });
});

describe('sweptDistanceSq', () => {
  it('finds the closest approach of two crossing bullets inside the tick', () => {
    const world = makeWorld();
    const a = bullet(world, { prevX: 0, prevY: 0, x: 10, y: 0 });
    const b = bullet(world, { prevX: 10, prevY: 1, x: 0, y: 1 });
    expect(sweptDistanceSq(a, b)).toBeCloseTo(1, 12);
  });

  it('uses the start distance for parallel or still bullets', () => {
    const world = makeWorld();
    const a = bullet(world, { prevX: 0, prevY: 0, x: 0, y: 0 });
    const b = bullet(world, { prevX: 3, prevY: 4, x: 3, y: 4 });
    expect(sweptDistanceSq(a, b)).toBe(25);
  });

  it('clamps to the end of the tick for bullets still approaching', () => {
    const world = makeWorld();
    const a = bullet(world, { prevX: 0, prevY: 0, x: 1, y: 0 });
    const b = bullet(world, { prevX: 10, prevY: 0, x: 10, y: 0 });
    expect(sweptDistanceSq(a, b)).toBe(81);
  });
});

describe('resolveBulletHits', () => {
  it('destroys two bullets that pass through each other within a tick', () => {
    const world = makeWorld();
    place(world, 0, 100, 250);
    place(world, 1, 400, 250);
    const a = bullet(world, { prevX: 200, prevY: 150, x: 209, y: 150 });
    const b = bullet(world, { prevX: 209, prevY: 151, x: 200, y: 151 });
    resolveBulletHits(world, new Map(), new Set());
    expect([a.alive, b.alive]).toEqual([false, false]);
    expect(world.events[0]).toMatchObject({ type: 'bullet-clash', a: a.id, b: b.id });
  });

  it('kills any tank a bullet touches, its own shooter included', () => {
    const world = makeWorld();
    place(world, 0, 100, 150);
    place(world, 1, 300, 150);
    const atEnemy = bullet(world, { owner: 0, x: 285, y: 150 });
    const atSelf = bullet(world, { owner: 0, x: 110, y: 160 });
    const deaths: Deaths = new Map();
    resolveBulletHits(world, deaths, new Set());
    expect(deaths.get(1)).toEqual({ killer: 0, cause: 'bullet' });
    expect(deaths.get(0)).toEqual({ killer: 0, cause: 'bullet' });
    expect([atEnemy.alive, atSelf.alive]).toEqual([false, false]);
  });

  it('sets off a mine a bullet touches and ignores dead things', () => {
    const world = makeWorld();
    place(world, 0, 100, 250);
    place(world, 1, 400, 250);
    tank(world, 1).alive = false;
    const m = mine(world, 200, 150);
    const deadMine = mine(world, 300, 150);
    deadMine.alive = false;
    const hit = bullet(world, { x: 205, y: 150 });
    const ghost = bullet(world, { x: 400, y: 250, alive: false });
    const miss = bullet(world, { x: 302, y: 150 });
    const triggered = new Set<number>();
    const deaths: Deaths = new Map();
    resolveBulletHits(world, deaths, triggered);
    expect([...triggered]).toEqual([m.id]);
    expect([hit.alive, ghost.alive, miss.alive]).toEqual([false, false, true]);
    expect(deaths.size).toBe(0);
  });
});

describe('applyDeaths', () => {
  it('credits enemy, friendly and self kills and emits events in victim order', () => {
    const world = makeWorld(['##########', '#P..E..E.#', '#........#', '##########'], { seed: 1 }, [
      'rover',
      'rover',
    ]);
    world.tick = 42;
    const deaths: Deaths = new Map([
      [2, { killer: 1, cause: 'bullet' }],
      [0, { killer: 1, cause: 'mine' }],
      [1, { killer: 1, cause: 'bullet' }],
    ]);
    applyDeaths(world, deaths);
    const killer = tank(world, 1);
    expect([killer.stats.kills, killer.stats.friendlyKills, killer.stats.selfKills]).toEqual([
      1, 1, 1,
    ]);
    expect(world.tanks.map((t) => [t.alive, t.stats.diedAt, t.stats.killedBy])).toEqual([
      [false, 42, 1],
      [false, 42, 1],
      [false, 42, 1],
    ]);
    expect(
      world.events.map((e) => (e.type === 'kill' ? [e.victim, e.friendly, e.self] : e)),
    ).toEqual([
      [0, false, false],
      [1, false, true],
      [2, true, false],
    ]);
  });

  it('refuses a death record that points at no tank', () => {
    const world = makeWorld();
    expect(() => {
      applyDeaths(world, new Map([[0, { killer: 9, cause: 'bullet' }]]));
    }).toThrow('inconsistent death record for tank 0');
    expect(() => {
      applyDeaths(world, new Map([[9, { killer: 0, cause: 'bullet' }]]));
    }).toThrow('tank 9');
  });
});
