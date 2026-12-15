/**
 * Bullets: firing from the turret and flight with bounces off walls and crates.
 *
 * @remarks
 * A bullet moves one axis at a time; if its leading edge enters a bullet-blocking tile on that
 * axis, the velocity component flips instead (a bounce). A tick with any flip counts as one bounce;
 * one bounce more than the chassis allows and the bullet is gone. Speeds stay below a tile per tick,
 * so a bullet can never tunnel through a wall.
 *
 * @packageDocumentation
 */

import { blocksBullet, tileAtPoint } from './grid.ts';
import { cos, sin } from './math.ts';
import { BULLET_RADIUS, DT, TANK_RADIUS } from './specs.ts';
import type { Bullet, Tank, World } from './types.ts';

/** Distance from a tank's centre to a new bullet's centre: just outside the tank. */
export const MUZZLE_OFFSET = TANK_RADIUS + BULLET_RADIUS + 1;

/**
 * Bullets of a tank still in flight.
 *
 * @param world - The world.
 * @param tankId - Owner id.
 * @returns How many of its bullets are alive.
 */
export function bulletsInFlight(world: World, tankId: number): number {
  let count = 0;
  for (const bullet of world.bullets) {
    if (bullet.alive && bullet.owner === tankId) {
      count++;
    }
  }
  return count;
}

/**
 * Fire the tank's gun if the driver asks, the gun is ready and a bullet is available.
 *
 * @remarks
 * The shot uses the cooldown even when the muzzle is inside a wall; then no bullet appears, so a
 * tank pressed against a wall cannot shoot through it.
 *
 * @param world - The world; the bullet and a `fire` event are appended.
 * @param tank - The shooter.
 * @param fire - Whether the driver pressed fire.
 */
export function tryFire(world: World, tank: Tank, fire: boolean): void {
  const { spec } = tank;
  if (!fire || !tank.alive || tank.fireCooldown > 0) {
    return;
  }
  if (bulletsInFlight(world, tank.id) >= spec.maxBullets) {
    return;
  }
  tank.fireCooldown = spec.fireCooldown;
  const dirX = cos(tank.turret);
  const dirY = sin(tank.turret);
  const x = tank.x + dirX * MUZZLE_OFFSET;
  const y = tank.y + dirY * MUZZLE_OFFSET;
  if (blocksBullet(tileAtPoint(world, x, y))) {
    return;
  }
  const speed = spec.bulletSpeed * DT;
  const bullet: Bullet = {
    id: world.nextId++,
    owner: tank.id,
    team: tank.team,
    x,
    y,
    prevX: x,
    prevY: y,
    vx: dirX * speed,
    vy: dirY * speed,
    bounces: 0,
    maxBounces: spec.maxBounces,
    alive: true,
  };
  world.bullets.push(bullet);
  tank.stats.shots += 1;
  world.events.push({ type: 'fire', tank: tank.id, bullet: bullet.id, x, y });
}

/**
 * Advance a bullet by one tick, bouncing off walls and crates.
 *
 * @param world - The world; `bounce` or `bullet-expired` events are appended.
 * @param bullet - The bullet; dead bullets are left untouched.
 */
export function moveBullet(world: World, bullet: Bullet): void {
  if (!bullet.alive) {
    return;
  }
  bullet.prevX = bullet.x;
  bullet.prevY = bullet.y;
  let bounced = false;
  const nextX = bullet.x + bullet.vx;
  if (blocksBullet(tileAtPoint(world, nextX + Math.sign(bullet.vx) * BULLET_RADIUS, bullet.y))) {
    bullet.vx = -bullet.vx;
    bounced = true;
  } else {
    bullet.x = nextX;
  }
  const nextY = bullet.y + bullet.vy;
  if (blocksBullet(tileAtPoint(world, bullet.x, nextY + Math.sign(bullet.vy) * BULLET_RADIUS))) {
    bullet.vy = -bullet.vy;
    bounced = true;
  } else {
    bullet.y = nextY;
  }
  if (!bounced) {
    return;
  }
  bullet.bounces += 1;
  if (bullet.bounces > bullet.maxBounces) {
    bullet.alive = false;
    world.events.push({ type: 'bullet-expired', bullet: bullet.id, x: bullet.x, y: bullet.y });
  } else {
    world.events.push({ type: 'bounce', bullet: bullet.id, x: bullet.x, y: bullet.y });
  }
}
