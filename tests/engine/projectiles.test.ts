import { describe, expect, it } from 'vitest';

import { HALF_PI, PI } from '../../src/engine/math.ts';
import {
  bulletsInFlight,
  moveBullet,
  MUZZLE_OFFSET,
  tryFire,
} from '../../src/engine/projectiles.ts';
import { DT, TANK_SPECS } from '../../src/engine/specs.ts';
import type { Bullet, World } from '../../src/engine/types.ts';
import { MIXED, makeWorld, place } from './fixtures.ts';

/**
 * Add a bullet to a world.
 *
 * @param world - The world.
 * @param fields - Position, velocity and bounce limit.
 * @returns The bullet.
 */
function addBullet(world: World, fields: Partial<Bullet>): Bullet {
  const bullet: Bullet = {
    id: world.nextId++,
    owner: 0,
    team: 0,
    x: 200,
    y: 150,
    prevX: 200,
    prevY: 150,
    vx: 0,
    vy: 0,
    bounces: 0,
    maxBounces: 1,
    alive: true,
    ...fields,
  };
  world.bullets.push(bullet);
  return bullet;
}

describe('bulletsInFlight', () => {
  it('counts only the living bullets of one tank', () => {
    const world = makeWorld();
    addBullet(world, { owner: 0 });
    addBullet(world, { owner: 0, alive: false });
    addBullet(world, { owner: 1 });
    expect(bulletsInFlight(world, 0)).toBe(1);
  });
});

describe('tryFire', () => {
  it('fires from the muzzle along the turret and starts the cooldown', () => {
    const world = makeWorld();
    const t = place(world, 0, 200, 150, HALF_PI);
    tryFire(world, t, true);
    const [bullet] = world.bullets;
    expect(bullet?.x).toBeCloseTo(200, 10);
    expect(bullet?.y).toBeCloseTo(150 + MUZZLE_OFFSET, 10);
    expect(bullet?.vy).toBeCloseTo(TANK_SPECS.player.bulletSpeed * DT, 10);
    expect(bullet?.maxBounces).toBe(TANK_SPECS.player.maxBounces);
    expect(t.fireCooldown).toBe(TANK_SPECS.player.fireCooldown);
    expect(t.stats.shots).toBe(1);
    expect(world.events).toEqual([
      { type: 'fire', tank: 0, bullet: bullet?.id, x: bullet?.x, y: bullet?.y },
    ]);
  });

  it('does nothing without the trigger, when dead or while cooling down', () => {
    const world = makeWorld();
    const t = place(world, 0, 200, 150);
    tryFire(world, t, false);
    t.alive = false;
    tryFire(world, t, true);
    t.alive = true;
    t.fireCooldown = 3;
    tryFire(world, t, true);
    expect(world.bullets).toEqual([]);
  });

  it('respects the bullets-in-flight limit', () => {
    const world = makeWorld(undefined, { seed: 1 }, ['sentry']);
    const sentry = place(world, 1, 300, 150);
    addBullet(world, { owner: 1 });
    tryFire(world, sentry, true);
    expect(world.bullets).toHaveLength(1);
    expect(sentry.fireCooldown).toBe(0);
  });

  it('uses the cooldown but spawns nothing when the muzzle is inside a wall', () => {
    const world = makeWorld();
    const t = place(world, 0, 55, 150, PI);
    tryFire(world, t, true);
    expect(world.bullets).toEqual([]);
    expect(t.fireCooldown).toBe(TANK_SPECS.player.fireCooldown);
    expect(t.stats.shots).toBe(0);
  });
});

describe('moveBullet', () => {
  it('flies straight and remembers where it started the tick', () => {
    const world = makeWorld();
    const bullet = addBullet(world, { vx: 3, vy: -2 });
    moveBullet(world, bullet);
    expect([bullet.prevX, bullet.prevY, bullet.x, bullet.y]).toEqual([200, 150, 203, 148]);
    expect(world.events).toEqual([]);
  });

  it('bounces off a vertical wall by flipping vx', () => {
    const world = makeWorld();
    const bullet = addBullet(world, { x: 434, y: 150, vx: 3, vy: 1 });
    moveBullet(world, bullet);
    expect([bullet.x, bullet.y, bullet.vx, bullet.vy, bullet.bounces]).toEqual([
      434, 151, -3, 1, 1,
    ]);
    expect(world.events[0]).toMatchObject({ type: 'bounce', bullet: bullet.id });
  });

  it('bounces off a horizontal wall by flipping vy', () => {
    const world = makeWorld();
    const bullet = addBullet(world, { x: 200, y: 45, vx: 0, vy: -3 });
    moveBullet(world, bullet);
    expect([bullet.y, bullet.vy, bullet.bounces]).toEqual([45, 3, 1]);
  });

  it('counts a corner as one bounce', () => {
    const world = makeWorld();
    const bullet = addBullet(world, { x: 435, y: 45, vx: 3, vy: -3 });
    moveBullet(world, bullet);
    expect([bullet.vx, bullet.vy, bullet.bounces]).toEqual([-3, 3, 1]);
  });

  it('expires on the bounce after the last one allowed', () => {
    const world = makeWorld();
    const bullet = addBullet(world, { x: 434, y: 150, vx: 3, bounces: 1, maxBounces: 1 });
    moveBullet(world, bullet);
    expect(bullet.alive).toBe(false);
    expect(world.events[0]).toMatchObject({ type: 'bullet-expired', bullet: bullet.id });
  });

  it('leaves a dead bullet alone', () => {
    const world = makeWorld();
    const bullet = addBullet(world, { vx: 3, alive: false });
    moveBullet(world, bullet);
    expect(bullet.x).toBe(200);
  });

  it('flies over ditches and bounces off crates', () => {
    const world = makeWorld(MIXED);
    const overDitch = addBullet(world, { x: 100, y: 196, vx: 0, vy: 3 });
    moveBullet(world, overDitch);
    expect([overDitch.y, overDitch.bounces]).toEqual([199, 0]);
    const atCrate = addBullet(world, { x: 115, y: 140, vx: 3, vy: 0 });
    moveBullet(world, atCrate);
    expect([atCrate.x, atCrate.vx, atCrate.bounces]).toEqual([115, -3, 1]);
  });
});
