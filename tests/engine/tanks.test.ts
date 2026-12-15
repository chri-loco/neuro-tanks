import { describe, expect, it } from 'vitest';

import { PI } from '../../src/engine/math.ts';
import { DT, TANK_SPECS } from '../../src/engine/specs.ts';
import { moveTank, separateTanks, tickCooldowns } from '../../src/engine/tanks.ts';
import { act, makeWorld, place, tank } from './fixtures.ts';

describe('tickCooldowns', () => {
  it('counts both cooldowns down to zero, never below', () => {
    const t = tank(makeWorld(), 0);
    t.fireCooldown = 2;
    t.mineCooldown = 1;
    tickCooldowns(t);
    expect([t.fireCooldown, t.mineCooldown]).toEqual([1, 0]);
    tickCooldowns(t);
    tickCooldowns(t);
    expect([t.fireCooldown, t.mineCooldown]).toEqual([0, 0]);
  });
});

describe('moveTank', () => {
  it('leaves a dead tank where it is', () => {
    const world = makeWorld();
    const t = place(world, 0, 200, 150);
    t.alive = false;
    moveTank(world, t, act({ moveX: 1, turret: 1 }));
    expect([t.x, t.y, t.turret]).toEqual([200, 150, 0]);
  });

  it('turns the turret at the chassis speed, clamped to [-1, 1]', () => {
    const world = makeWorld();
    const t = place(world, 0, 200, 150);
    moveTank(world, t, act({ turret: 5 }));
    expect(t.turret).toBeCloseTo(TANK_SPECS.player.turretSpeed * DT, 12);
    moveTank(world, t, act({ turret: -0.5 }));
    expect(t.turret).toBeCloseTo(TANK_SPECS.player.turretSpeed * DT * 0.5, 12);
  });

  it('drives at the chassis speed, scaled by the action length up to 1', () => {
    const world = makeWorld();
    const step = TANK_SPECS.player.speed * DT;
    const t = place(world, 0, 200, 150);
    moveTank(world, t, act({ moveX: 3, moveY: 4 }));
    expect(t.x).toBeCloseTo(200 + 0.6 * step, 12);
    expect(t.y).toBeCloseTo(150 + 0.8 * step, 12);
    place(world, 0, 200, 150);
    moveTank(world, t, act({ moveX: 0.5 }));
    expect(t.x).toBeCloseTo(200 + 0.5 * step, 12);
  });

  it('ignores a movement inside the dead zone', () => {
    const world = makeWorld();
    const t = place(world, 0, 200, 150);
    t.hull = 0.3;
    moveTank(world, t, act({ moveX: 1e-9 }));
    expect([t.x, t.y, t.hull]).toEqual([200, 150, 0.3]);
  });

  it('never moves a fixed turret', () => {
    const world = makeWorld(undefined, { seed: 1 }, ['sentry']);
    const t = place(world, 1, 300, 150);
    moveTank(world, t, act({ moveX: 1 }));
    expect([t.x, t.y]).toEqual([300, 150]);
  });

  it('turns the hull toward the movement, or drives backwards if that is closer', () => {
    const world = makeWorld();
    const t = place(world, 0, 200, 150);
    t.hull = 0;
    moveTank(world, t, act({ moveY: 1 }));
    expect(t.hull).toBeCloseTo(TANK_SPECS.player.hullTurnSpeed * DT, 12);
    t.hull = 0;
    moveTank(world, t, act({ moveX: -1 }));
    expect(t.hull).toBe(0);
    t.hull = PI / 2 - 0.01;
    moveTank(world, t, act({ moveY: 1 }));
    expect(t.hull).toBeCloseTo(PI / 2, 12);
  });

  it('stops at walls', () => {
    const world = makeWorld();
    const t = place(world, 0, 55, 150);
    for (let i = 0; i < 10; i++) {
      moveTank(world, t, act({ moveX: -1 }));
    }
    expect(t.x).toBeCloseTo(54, 10);
  });
});

describe('separateTanks', () => {
  it('pushes two moving tanks apart equally', () => {
    const world = makeWorld();
    const a = place(world, 0, 200, 150);
    const b = place(world, 1, 220, 150);
    separateTanks(world);
    expect(a.x).toBeCloseTo(196, 10);
    expect(b.x).toBeCloseTo(224, 10);
  });

  it('lets a fixed turret stand its ground, whichever id it has', () => {
    const world = makeWorld(undefined, { seed: 1 }, ['sentry']);
    const mover = place(world, 0, 200, 150);
    const sentry = place(world, 1, 220, 150);
    separateTanks(world);
    expect([mover.x, sentry.x]).toEqual([192, 220]);
    const flipped = makeWorld(undefined, { seed: 1, playerKind: 'sentry' });
    const fixed = place(flipped, 0, 200, 150);
    const other = place(flipped, 1, 220, 150);
    separateTanks(flipped);
    expect([fixed.x, other.x]).toEqual([200, 228]);
  });

  it('separates coincident tanks along X', () => {
    const world = makeWorld();
    const a = place(world, 0, 200, 150);
    const b = place(world, 1, 200, 150);
    separateTanks(world);
    expect([a.x, b.x]).toEqual([186, 214]);
  });

  it('ignores dead tanks and tanks that do not touch', () => {
    const world = makeWorld();
    const a = place(world, 0, 200, 150);
    const b = place(world, 1, 210, 150);
    b.alive = false;
    separateTanks(world);
    expect([a.x, b.x]).toEqual([200, 210]);
    b.alive = true;
    place(world, 1, 300, 150);
    separateTanks(world);
    expect([a.x, b.x]).toEqual([200, 300]);
  });
});
