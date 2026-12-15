import { describe, expect, it } from 'vitest';

import type { Deaths } from '../../src/engine/combat.ts';
import { Tile } from '../../src/engine/level.ts';
import { ageMines, detonate, minesOnField, tryPlaceMine } from '../../src/engine/mines.ts';
import {
  MINE_ARM_TICKS,
  MINE_BLAST_RADIUS,
  MINE_COOLDOWN_TICKS,
  MINE_FUSE_TICKS,
} from '../../src/engine/specs.ts';
import type { Bullet, Mine, World } from '../../src/engine/types.ts';
import { makeWorld, place } from './fixtures.ts';

/**
 * Add a mine.
 *
 * @param world - The world.
 * @param x - X.
 * @param y - Y.
 * @param fields - Other fields.
 * @returns The mine.
 */
function mine(world: World, x: number, y: number, fields: Partial<Mine> = {}): Mine {
  const m: Mine = { id: world.nextId++, owner: 0, team: 0, x, y, age: 0, alive: true, ...fields };
  world.mines.push(m);
  return m;
}

/** Arena with a crate column next to open floor. */
const CRATES = ['##########', '#P.x.....#', '#..x..E..#', '#..x.....#', '##########'];

describe('tryPlaceMine', () => {
  it('drops a mine under the tank and starts the mine cooldown', () => {
    const world = makeWorld();
    const t = place(world, 0, 200, 150);
    tryPlaceMine(world, t, true);
    expect(world.mines).toMatchObject([{ owner: 0, team: 0, x: 200, y: 150, age: 0 }]);
    expect(t.mineCooldown).toBe(MINE_COOLDOWN_TICKS);
    expect(t.stats.minesPlaced).toBe(1);
    expect(world.events[0]).toMatchObject({ type: 'mine-placed', tank: 0 });
    expect(minesOnField(world, 0)).toBe(1);
  });

  it('does nothing without the request, when dead, cooling down, at the limit or without mines', () => {
    const world = makeWorld();
    const t = place(world, 0, 200, 150);
    tryPlaceMine(world, t, false);
    t.alive = false;
    tryPlaceMine(world, t, true);
    t.alive = true;
    t.mineCooldown = 5;
    tryPlaceMine(world, t, true);
    expect(world.mines).toEqual([]);
    t.mineCooldown = 0;
    mine(world, 100, 100);
    mine(world, 120, 100);
    tryPlaceMine(world, t, true);
    expect(minesOnField(world, 0)).toBe(2);
    const rover = place(world, 1, 300, 150);
    tryPlaceMine(world, rover, true);
    expect(minesOnField(world, 1)).toBe(0);
  });

  it('counts only living mines of the owner', () => {
    const world = makeWorld();
    mine(world, 100, 100, { alive: false });
    mine(world, 100, 100, { owner: 1 });
    expect(minesOnField(world, 0)).toBe(0);
  });
});

describe('ageMines', () => {
  it('ignores tanks before arming, then triggers on any tank, its owner included', () => {
    const world = makeWorld();
    place(world, 0, 200, 150);
    place(world, 1, 400, 250);
    const m = mine(world, 210, 150);
    const triggered = new Set<number>();
    for (let i = 0; i < MINE_ARM_TICKS - 1; i++) {
      ageMines(world, triggered);
    }
    expect(triggered.size).toBe(0);
    ageMines(world, triggered);
    expect([...triggered]).toEqual([m.id]);
  });

  it('goes off when the fuse runs out and skips exploded mines', () => {
    const world = makeWorld();
    place(world, 0, 60, 60);
    place(world, 1, 400, 250);
    const m = mine(world, 200, 150, { age: MINE_FUSE_TICKS - 1 });
    const gone = mine(world, 200, 150, { age: MINE_FUSE_TICKS - 1, alive: false });
    const quiet = mine(world, 300, 150, { age: MINE_ARM_TICKS + 5 });
    const triggered = new Set<number>();
    ageMines(world, triggered);
    expect([...triggered]).toEqual([m.id]);
    expect([gone.age, quiet.age]).toEqual([MINE_FUSE_TICKS - 1, MINE_ARM_TICKS + 6]);
  });

  it('does not count dead tanks as present', () => {
    const world = makeWorld();
    const t = place(world, 0, 200, 150);
    t.alive = false;
    place(world, 1, 400, 250);
    const triggered = new Set<number>();
    mine(world, 200, 150, { age: MINE_ARM_TICKS });
    ageMines(world, triggered);
    expect(triggered.size).toBe(0);
  });
});

describe('detonate', () => {
  it('destroys tanks, bullets and crates in range, credits the owner, chains other mines', () => {
    const world = makeWorld(CRATES);
    place(world, 0, 112, 100);
    place(world, 1, 300, 130);
    const first = mine(world, 180, 100, { owner: 1, team: 1 });
    const chained = mine(world, 240, 120, { owner: 1, team: 1 });
    const far = mine(world, 340, 60, { owner: 1, team: 1, age: 3 });
    world.bullets.push({ id: world.nextId++, x: 190, y: 110, alive: true } as Bullet);
    const deaths: Deaths = new Map();
    detonate(world, new Set([first.id]), deaths);
    expect([first.alive, chained.alive, far.alive]).toEqual([false, false, true]);
    expect(deaths.get(0)).toEqual({ killer: 1, cause: 'mine' });
    expect(deaths.get(1)).toEqual({ killer: 1, cause: 'mine' });
    expect(world.bullets[0]?.alive).toBe(false);
    expect(world.tiles[1 * 10 + 3]).toBe(Tile.Floor);
    expect(world.tiles[2 * 10 + 3]).toBe(Tile.Floor);
    expect(world.tiles[0 * 10 + 3]).toBe(Tile.Wall);
    const types = world.events.map((e) => e.type);
    expect(types.filter((t) => t === 'mine-exploded')).toHaveLength(2);
    expect(types).toContain('crate-destroyed');
  });

  it('skips unknown ids, dead mines and dead tanks, and keeps far crates', () => {
    const world = makeWorld(CRATES);
    place(world, 0, 330, 60);
    place(world, 1, 340, 140);
    place(world, 1, 340, 140).alive = false;
    const dead = mine(world, 300, 100, { alive: false });
    const live = mine(world, 330 + MINE_BLAST_RADIUS + 20, 60);
    const deaths: Deaths = new Map();
    detonate(world, new Set([999, dead.id]), deaths);
    expect(deaths.size).toBe(0);
    detonate(world, new Set([live.id]), deaths);
    expect(deaths.size).toBe(0);
    expect(world.tiles[2 * 10 + 3]).toBe(Tile.Crate);
  });

  it('keeps crates near the mine but outside the blast circle', () => {
    const world = makeWorld(CRATES);
    place(world, 0, 380, 140);
    place(world, 1, 380, 60);
    const m = mine(world, 220, 100);
    detonate(world, new Set([m.id]), new Map());
    expect([1, 2, 3].map((row) => world.tiles[row * 10 + 3])).toEqual([
      Tile.Crate,
      Tile.Crate,
      Tile.Crate,
    ]);
  });
});
