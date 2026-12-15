import { describe, expect, it } from 'vitest';

import { HALF_PI, PI } from '../../src/engine/math.ts';
import { MUZZLE_OFFSET } from '../../src/engine/projectiles.ts';
import { BULLET_RADIUS } from '../../src/engine/specs.ts';
import { blocksTank } from '../../src/engine/grid.ts';
import { castRay, lineOfSight, traceShot } from '../../src/engine/trace.ts';
import { MIXED, makeWorld, place, tank } from './fixtures.ts';

/** Three tanks in a row: player, enemy, enemy (an ally of the second). */
const ROW = ['############', '#..........#', '#P...E...E.#', '#..........#', '############'];

describe('castRay', () => {
  it('stops at ditches only when asked to', () => {
    const world = makeWorld(['########', '#P.~..E#', '########']);
    expect(castRay(world, 60, 60, 1, 0, 1000).distance).toBe(220);
    expect(castRay(world, 60, 60, 1, 0, 1000, blocksTank)).toEqual({
      distance: 60,
      hit: true,
      axis: 'x',
    });
  });

  const world = makeWorld();

  it('measures the distance to the wall it hits, and which face', () => {
    expect(castRay(world, 200, 150, 1, 0, 1000)).toEqual({ distance: 240, hit: true, axis: 'x' });
    expect(castRay(world, 200, 150, -1, 0, 1000)).toEqual({ distance: 160, hit: true, axis: 'x' });
    expect(castRay(world, 200, 150, 0, 1, 1000)).toEqual({ distance: 130, hit: true, axis: 'y' });
    expect(castRay(world, 200, 150, 0, -1, 1000)).toEqual({ distance: 110, hit: true, axis: 'y' });
  });

  it('walks diagonals cell by cell', () => {
    const ray = castRay(world, 200, 200, Math.SQRT1_2, Math.SQRT1_2, 1000);
    expect(ray.hit).toBe(true);
    expect(ray.distance).toBeCloseTo(80 * Math.SQRT2, 9);
  });

  it('gives up at the maximum distance and reports a start inside a wall', () => {
    expect(castRay(world, 200, 150, 1, 0, 50)).toEqual({ distance: 50, hit: false, axis: null });
    expect(castRay(world, 20, 20, 1, 0, 50)).toEqual({ distance: 0, hit: true, axis: null });
  });

  it('sees over ditches and stops at crates', () => {
    const mixed = makeWorld(MIXED);
    expect(castRay(mixed, 100, 140, 0, 1, 1000).distance).toBe(140);
    expect(castRay(mixed, 60, 140, 1, 0, 1000).distance).toBe(60);
  });
});

describe('lineOfSight', () => {
  const world = makeWorld(MIXED);

  it('is blocked by walls and crates, not by ditches', () => {
    expect(lineOfSight(world, { x: 60, y: 60 }, { x: 260, y: 60 })).toBe(true);
    expect(lineOfSight(world, { x: 60, y: 60 }, { x: 400, y: 60 })).toBe(false);
    expect(lineOfSight(world, { x: 60, y: 140 }, { x: 220, y: 140 })).toBe(false);
    expect(lineOfSight(world, { x: 100, y: 180 }, { x: 100, y: 260 })).toBe(true);
  });

  it('handles a zero-length segment', () => {
    expect(lineOfSight(world, { x: 60, y: 60 }, { x: 60, y: 60 })).toBe(true);
    expect(lineOfSight(world, { x: 20, y: 20 }, { x: 20, y: 20 })).toBe(false);
  });
});

describe('traceShot', () => {
  it('reports the first enemy on a straight path', () => {
    const world = makeWorld(ROW);
    const shooter = place(world, 0, 100, 100, 0);
    place(world, 1, 220, 100);
    place(world, 2, 380, 100);
    const trace = traceShot(world, shooter);
    expect([trace.target, trace.tankId]).toEqual(['enemy', 1]);
    expect(trace.points[0]).toEqual({ x: 100 + MUZZLE_OFFSET, y: 100 });
    expect(trace.points[1]?.x).toBeCloseTo(220 - 18, 9);
  });

  it('reports an ally standing in the way', () => {
    const world = makeWorld(ROW);
    place(world, 0, 100, 100);
    const enemy = place(world, 2, 380, 100, PI);
    place(world, 1, 220, 100);
    expect(traceShot(world, enemy)).toMatchObject({ target: 'ally', tankId: 1 });
  });

  it('follows bounces and can end on the shooter itself', () => {
    const world = makeWorld(ROW);
    const shooter = place(world, 0, 100, 100, 0);
    place(world, 1, 300, 60);
    place(world, 2, 300, 140);
    const trace = traceShot(world, shooter, { maxBounces: 1 });
    expect(trace.target).toBe('self');
    expect(trace.points[1]).toEqual({ x: 440 - BULLET_RADIUS, y: 100 });
  });

  it('finds nothing when the bounces run out or the path is too short', () => {
    const world = makeWorld(ROW);
    const shooter = place(world, 0, 100, 100, HALF_PI);
    place(world, 1, 300, 60);
    place(world, 2, 300, 140);
    const bounced = traceShot(world, shooter, { maxBounces: 0 });
    expect([bounced.target, bounced.tankId, bounced.points.length]).toEqual(['none', null, 2]);
    const short = traceShot(world, shooter, { angle: 0, maxDistance: 50 });
    expect(short.target).toBe('none');
    expect(short.points[1]?.x).toBeCloseTo(100 + MUZZLE_OFFSET + 50, 9);
  });

  it('traces where a miss would end when passing through opponents', () => {
    const world = makeWorld(ROW);
    place(world, 1, 100, 100);
    place(world, 0, 220, 100);
    const shooter = place(world, 2, 380, 100, PI);
    expect(traceShot(world, shooter)).toMatchObject({ target: 'enemy', tankId: 0 });
    expect(traceShot(world, shooter, { throughOpponents: true })).toMatchObject({
      target: 'ally',
      tankId: 1,
    });
    tank(world, 1).alive = false;
    expect(traceShot(world, shooter, { throughOpponents: true, maxBounces: 0 }).target).toBe(
      'none',
    );
  });

  it('ignores dead tanks and tanks behind the muzzle', () => {
    const world = makeWorld(ROW);
    const shooter = place(world, 0, 200, 100, 0);
    place(world, 1, 120, 100);
    const ahead = place(world, 2, 300, 100);
    ahead.alive = false;
    expect(traceShot(world, shooter, { maxBounces: 0 }).target).toBe('none');
    expect(tank(world, 1).alive).toBe(true);
  });
});
