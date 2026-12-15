import { describe, expect, it } from 'vitest';

import {
  dodgeDirection,
  escapeDirection,
  incomingThreat,
  isOpen,
  MINE_AVOID_RADIUS,
  mineAvoidance,
} from '../../src/ai/danger.ts';
import type { Bullet, Mine, World } from '../../src/engine/types.ts';
import { makeWorld, place } from '../engine/fixtures.ts';

/** A pillar at column 6, row 2. */
const PILLAR = ['############', '#..........#', '#.P...#..E.#', '#..........#', '############'];

/**
 * Add a bullet to a world.
 *
 * @param world - The world.
 * @param fields - Position and velocity, plus overrides.
 * @returns The bullet.
 */
function bullet(
  world: World,
  fields: Partial<Bullet> & Pick<Bullet, 'x' | 'y' | 'vx' | 'vy'>,
): Bullet {
  const made: Bullet = {
    id: world.nextId++,
    owner: 1,
    team: 1,
    prevX: fields.x,
    prevY: fields.y,
    bounces: 0,
    maxBounces: 1,
    alive: true,
    ...fields,
  };
  world.bullets.push(made);
  return made;
}

/**
 * Add a mine to a world.
 *
 * @param world - The world.
 * @param x - X.
 * @param y - Y.
 * @param alive - Whether it is still on the field.
 * @returns The mine.
 */
function mine(world: World, x: number, y: number, alive = true): Mine {
  const made: Mine = { id: world.nextId++, owner: 1, team: 1, x, y, age: 0, alive };
  world.mines.push(made);
  return made;
}

describe('incomingThreat', () => {
  it('reports a bullet on course within the horizon', () => {
    const world = makeWorld();
    const me = place(world, 0, 100, 100);
    bullet(world, { x: 300, y: 100, vx: -4, vy: 0 });
    expect(incomingThreat(world, me, 40)).toBeNull();
    const threat = incomingThreat(world, me, 60);
    expect(threat).toMatchObject({ ticks: 50, miss: 0, vx: -4, vy: 0, at: { x: 100, y: 100 } });
  });

  it('ignores bullets moving away, passing wide, dead, or stopped by a wall', () => {
    const world = makeWorld(PILLAR);
    const me = place(world, 0, 100, 100);
    bullet(world, { x: 150, y: 100, vx: 4, vy: 0 });
    bullet(world, { x: 200, y: 127, vx: -4, vy: 0 });
    bullet(world, { x: 200, y: 100, vx: -4, vy: 0, alive: false });
    bullet(world, { x: 380, y: 100, vx: -4, vy: 0 });
    expect(incomingThreat(world, me, 200)).toBeNull();
    bullet(world, { x: 200, y: 120, vx: -4, vy: 0 });
    expect(incomingThreat(world, me, 200)?.miss).toBe(20);
  });

  it('picks the threat that arrives first', () => {
    const world = makeWorld();
    const me = place(world, 0, 100, 100);
    const soon = bullet(world, { x: 100, y: 180, vx: 0, vy: -4 });
    bullet(world, { x: 300, y: 100, vx: -4, vy: 0 });
    expect(incomingThreat(world, me, 100)?.bullet).toBe(soon.id);
    const sooner = bullet(world, { x: 140, y: 100, vx: -4, vy: 0 });
    expect(incomingThreat(world, me, 100)?.bullet).toBe(sooner.id);
  });
});

describe('isOpen and escapeDirection', () => {
  it('sees walls just beyond the tank edge', () => {
    const world = makeWorld();
    const me = place(world, 0, 60, 60);
    expect(isOpen(world, me, { x: 1, y: 0 })).toBe(true);
    expect(isOpen(world, me, { x: -1, y: 0 })).toBe(false);
    expect(isOpen(world, me, { x: 0, y: -1 })).toBe(false);
  });

  it('turns the preferred direction until it finds an opening', () => {
    const world = makeWorld();
    const me = place(world, 0, 60, 60);
    expect(escapeDirection(world, me, { x: 1, y: 0 })).toEqual({ x: 1, y: 0 });
    // Up is a wall: the first open candidate is turned 45° (up-right, still blocked) then the other way.
    const out = escapeDirection(world, me, { x: 0, y: -1 });
    expect(isOpen(world, me, out)).toBe(true);
    expect(out.y).toBeLessThan(0.01);
  });

  it('keeps the preferred direction when boxed in', () => {
    const world = makeWorld();
    // Inside the border wall every candidate is blocked.
    const stuck = place(world, 0, 20, 20);
    expect(escapeDirection(world, stuck, { x: 0, y: 1 })).toEqual({ x: 0, y: 1 });
  });
});

/**
 * A direction with negative zeros turned positive, for exact comparisons.
 *
 * @param dir - Direction.
 * @returns The same direction.
 */
function plain(dir: { x: number; y: number }): { x: number; y: number } {
  return { x: dir.x + 0, y: dir.y + 0 };
}

describe('dodgeDirection', () => {
  it('sidesteps away from the bullet line, or the other way when a wall is there', () => {
    const world = makeWorld();
    const me = place(world, 0, 200, 104);
    const threat = { bullet: 0, ticks: 10, miss: 4, vx: -4, vy: 0, at: { x: 200, y: 100 } };
    expect(plain(dodgeDirection(world, me, threat))).toEqual({ x: 0, y: 1 });
    place(world, 0, 200, 96);
    expect(plain(dodgeDirection(world, me, { ...threat, at: { x: 200, y: 100 } }))).toEqual({
      x: 0,
      y: -1,
    });
    // Against the bottom wall the downward dodge is blocked.
    place(world, 0, 200, 262);
    const low = { ...threat, at: { x: 200, y: 258 } };
    expect(plain(dodgeDirection(world, me, low))).toEqual({ x: 0, y: -1 });
  });
});

describe('mineAvoidance', () => {
  it('pushes away from near mines, harder when closer', () => {
    const world = makeWorld();
    const me = place(world, 0, 200, 100);
    expect(mineAvoidance(world, me)).toEqual({ x: 0, y: 0 });
    mine(world, 200 - MINE_AVOID_RADIUS, 100);
    mine(world, 150, 100, false);
    expect(mineAvoidance(world, me)).toEqual({ x: 0, y: 0 });
    mine(world, 158, 100);
    const far = mineAvoidance(world, me).x;
    expect(far).toBeGreaterThan(0);
    mine(world, 200, 140);
    const push = mineAvoidance(world, me);
    expect(push.x).toBeCloseTo(far, 12);
    expect(push.y).toBeLessThan(0);
  });

  it('leaves along X from a mine right underneath', () => {
    const world = makeWorld();
    const me = place(world, 0, 200, 100);
    mine(world, 200, 100);
    expect(mineAvoidance(world, me)).toEqual({ x: 1, y: 0 });
  });
});
