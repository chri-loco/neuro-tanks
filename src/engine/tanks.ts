/**
 * Tank motion: turret rotation, driving with wall collisions, and tank–tank separation.
 *
 * @remarks
 * Movement is in world coordinates: the action's (moveX, moveY) vector is the direction to drive,
 * at the chassis speed times its length. The hull turns toward that direction (or the opposite one,
 * since tanks drive backwards too) at the hull turn speed; it does not limit movement, it is what
 * the player sees. The turret turns at a rate set by the action, never snapping to a target.
 *
 * @packageDocumentation
 */

import { pushOutOfTiles } from './grid.ts';
import { angleDelta, atan2, clamp, length, PI, wrapAngle } from './math.ts';
import { DT, TANK_RADIUS } from './specs.ts';
import type { Action, Tank, World } from './types.ts';

/** Movement vectors shorter than this count as "stand still". */
const DEAD_ZONE = 1e-6;

/**
 * Count down a tank's gun and mine cooldowns by one tick.
 *
 * @param tank - The tank.
 */
export function tickCooldowns(tank: Tank): void {
  if (tank.fireCooldown > 0) {
    tank.fireCooldown -= 1;
  }
  if (tank.mineCooldown > 0) {
    tank.mineCooldown -= 1;
  }
}

/**
 * Turn the hull toward a heading, or toward its opposite if that is closer (driving backwards).
 *
 * @param tank - The tank.
 * @param heading - Movement direction in radians.
 */
function steerHull(tank: Tank, heading: number): void {
  const forward = angleDelta(tank.hull, heading);
  const backward = angleDelta(tank.hull, heading + PI);
  const delta = Math.abs(forward) <= Math.abs(backward) ? forward : backward;
  const maxTurn = tank.spec.hullTurnSpeed * DT;
  tank.hull = wrapAngle(tank.hull + clamp(delta, -maxTurn, maxTurn));
}

/**
 * Apply one tick of an action's turret and movement to a living tank.
 *
 * @param world - The world (for wall collisions).
 * @param tank - The tank; dead tanks are left untouched.
 * @param action - The driver's action.
 */
export function moveTank(world: World, tank: Tank, action: Action): void {
  if (!tank.alive) {
    return;
  }
  tank.turret = wrapAngle(tank.turret + clamp(action.turret, -1, 1) * tank.spec.turretSpeed * DT);
  const magnitude = length(action.moveX, action.moveY);
  if (tank.spec.speed === 0 || magnitude < DEAD_ZONE) {
    return;
  }
  const scale = magnitude > 1 ? 1 / magnitude : 1;
  const mx = action.moveX * scale;
  const my = action.moveY * scale;
  steerHull(tank, atan2(my, mx));
  const step = tank.spec.speed * DT;
  tank.x += mx * step;
  tank.y += my * step;
  pushOutOfTiles(world, tank, TANK_RADIUS);
}

/**
 * Push overlapping living tanks apart, then out of walls again.
 *
 * @remarks
 * Pairs are visited in id order. A fixed turret (speed 0) never moves: the other tank takes the
 * whole push. Two coincident centres are separated along X.
 *
 * @param world - The world.
 */
export function separateTanks(world: World): void {
  const { tanks } = world;
  const minDist = 2 * TANK_RADIUS;
  for (let i = 0; i < tanks.length; i++) {
    const a = tanks[i] as Tank;
    for (let j = i + 1; j < tanks.length; j++) {
      const b = tanks[j] as Tank;
      if (!a.alive || !b.alive) {
        continue;
      }
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = length(dx, dy);
      if (dist >= minDist) {
        continue;
      }
      // Coincident centres have no direction: separate them along X.
      const nx = dist === 0 ? 1 : dx / dist;
      const ny = dist === 0 ? 0 : dy / dist;
      const overlap = minDist - dist;
      const aMoves = a.spec.speed > 0;
      const bMoves = b.spec.speed > 0;
      const shareA = aMoves && bMoves ? 0.5 : aMoves ? 1 : 0;
      const shareB = aMoves && bMoves ? 0.5 : bMoves ? 1 : 0;
      a.x -= nx * overlap * shareA;
      a.y -= ny * overlap * shareA;
      b.x += nx * overlap * shareB;
      b.y += ny * overlap * shareB;
      pushOutOfTiles(world, a, TANK_RADIUS);
      pushOutOfTiles(world, b, TANK_RADIUS);
    }
  }
}
