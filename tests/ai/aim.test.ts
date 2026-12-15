import { describe, expect, it } from 'vitest';

import {
  angleTo,
  BANK_HIT_RADIUS,
  findBankShot,
  isSafeShot,
  leadPoint,
  pathPassesNear,
  turretCommand,
} from '../../src/ai/aim.ts';
import { angleDelta, PI } from '../../src/engine/math.ts';
import { DT, TANK_SPECS } from '../../src/engine/specs.ts';
import { traceShot } from '../../src/engine/trace.ts';
import { makeWorld, place, tank } from '../engine/fixtures.ts';

/** A one-tile pillar between the player and the enemy: only bank shots get through. */
const PILLAR = ['############', '#..........#', '#.P...#..E.#', '#..........#', '############'];

/** The enemy sealed in a box: nothing reaches it. */
const SEALED = ['############', '#.......####', '#.P.....#E.#', '#.......####', '############'];

/** Player, an ally of the enemy's team in the way of the top bounce, and the enemy. */
const ESCORT = ['############', '#.....E....#', '#.P...#..E.#', '#..........#', '############'];

describe('turretCommand', () => {
  it('turns at full speed toward far angles and proportionally near the target', () => {
    const world = makeWorld();
    const me = place(world, 0, 100, 100, 0);
    expect(turretCommand(me, 1)).toBe(1);
    expect(turretCommand(me, -1)).toBe(-1);
    const perTick = me.spec.turretSpeed * DT;
    expect(turretCommand(me, perTick / 2)).toBeCloseTo(0.5, 12);
    // Across the ±π seam the short way round is taken.
    me.turret = PI - 0.01;
    expect(turretCommand(me, -PI + 0.01)).toBeGreaterThan(0);
  });

  it('does nothing for a turret that cannot turn', () => {
    const world = makeWorld();
    const fixed = { ...tank(world, 0), spec: { ...TANK_SPECS.player, turretSpeed: 0 } };
    expect(turretCommand(fixed, 1)).toBe(0);
  });
});

describe('angleTo', () => {
  it('measures the angle from the tank centre', () => {
    const world = makeWorld();
    const me = place(world, 0, 100, 100);
    expect(angleTo(me, { x: 200, y: 100 })).toBeCloseTo(0, 12);
    expect(angleTo(me, { x: 100, y: 200 })).toBeCloseTo(PI / 2, 12);
  });
});

describe('leadPoint', () => {
  it('aims at a still target directly and ahead of a moving one', () => {
    const world = makeWorld();
    const me = place(world, 0, 100, 100);
    expect(leadPoint(me, { x: 380, y: 100 }, 0, 0)).toEqual({ x: 380, y: 100 });
    const ahead = leadPoint(me, { x: 380, y: 100 }, 0, 1);
    expect(ahead.x).toBe(380);
    // ~280 units at 260/60 units per tick is ~65 ticks of target motion.
    expect(ahead.y).toBeGreaterThan(160);
    expect(ahead.y).toBeLessThan(180);
  });
});

describe('isSafeShot', () => {
  it('rejects shots whose first tank is an ally or the shooter', () => {
    const base = { tankId: null, points: [] };
    expect(isSafeShot({ ...base, target: 'enemy' })).toBe(true);
    expect(isSafeShot({ ...base, target: 'none' })).toBe(true);
    expect(isSafeShot({ ...base, target: 'ally' })).toBe(false);
    expect(isSafeShot({ ...base, target: 'self' })).toBe(false);
  });
});

describe('pathPassesNear', () => {
  it('measures the distance to every segment of a path', () => {
    const path = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 100 },
    ];
    expect(pathPassesNear(path, { x: 50, y: 10 }, 10)).toBe(true);
    expect(pathPassesNear(path, { x: 110, y: 50 }, 10)).toBe(true);
    expect(pathPassesNear(path, { x: 50, y: 50 }, 10)).toBe(false);
    // Beyond the ends, the distance is to the end point.
    expect(pathPassesNear(path, { x: -8, y: 0 }, 10)).toBe(true);
    expect(pathPassesNear(path, { x: 100, y: 112 }, 10)).toBe(false);
  });

  it('handles single points and zero-length segments', () => {
    expect(pathPassesNear([{ x: 0, y: 0 }], { x: 0, y: 0 }, 1)).toBe(false);
    const still = [
      { x: 5, y: 5 },
      { x: 5, y: 5 },
    ];
    expect(pathPassesNear(still, { x: 5, y: 9 }, 5)).toBe(true);
    expect(pathPassesNear(still, { x: 5, y: 11 }, 5)).toBe(false);
  });
});

describe('findBankShot', () => {
  it('finds a bounce around a pillar that the direct shot cannot pass', () => {
    const world = makeWorld(PILLAR);
    const me = tank(world, 0);
    const target = tank(world, 1);
    // The direct shot bounces off the pillar straight back into the shooter.
    expect(traceShot(world, me, { angle: angleTo(me, target) }).target).toBe('self');
    const angle = findBankShot(world, me, target);
    expect(angle).not.toBeNull();
    const trace = traceShot(world, me, { angle: angle ?? 0 });
    expect(trace.target).toBe('enemy');
    expect(trace.points.length).toBe(3);
  });

  it('returns null when nothing can reach the point', () => {
    const world = makeWorld(SEALED);
    expect(findBankShot(world, tank(world, 0), tank(world, 1))).toBeNull();
  });

  it('skips paths whose first tank is not the target side, and keeps the smallest turn', () => {
    const world = makeWorld(ESCORT, { seed: 1 }, ['rover', 'rover']);
    // Seen from tank 1 (enemy team), tank 2 is an ally: shots through it are rejected.
    const shooter = place(world, 2, 380, 100, PI);
    const ally = place(world, 1, 300, 140);
    const playerSpot = { x: 100, y: 100 };
    const angle = findBankShot(world, shooter, playerSpot);
    expect(angle).not.toBeNull();
    expect(traceShot(world, shooter, { angle: angle ?? 0 }).tankId).not.toBe(ally.id);
    // The chosen direction needs the least turret rotation among the valid ones.
    const alternatives = Array.from({ length: 120 }, (_, i) => (i * 2 * PI) / 120).filter((a) => {
      const trace = traceShot(world, shooter, { angle: a });
      return isSafeShot(trace) && pathPassesNear(trace.points, playerSpot, BANK_HIT_RADIUS);
    });
    const turns = alternatives.map((a) => Math.abs(angleDelta(shooter.turret, a)));
    expect(Math.abs(angleDelta(shooter.turret, angle ?? 0))).toBe(Math.min(...turns));
  });
});
