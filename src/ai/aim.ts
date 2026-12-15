/**
 * Aiming: turning the turret without overshooting, leading a moving target, checking that a shot
 * is safe for the shooter's team, and searching for bank shots around corners.
 *
 * @remarks
 * Every check of "would this shot hit a friend" uses the engine's {@link traceShot}, which follows
 * the would-be bullet through its bounces: a bot never fires when the first tank on the path is an
 * ally or itself. Bank shots are searched against a remembered point, not against the hidden tank,
 * so the search does not see through walls.
 *
 * @packageDocumentation
 */

import type { Point } from '../engine/level.ts';
import { angleDelta, atan2, clamp, distSq, length, TAU } from '../engine/math.ts';
import { BULLET_RADIUS, DT, TANK_RADIUS } from '../engine/specs.ts';
import { traceShot } from '../engine/trace.ts';
import type { ShotTrace } from '../engine/trace.ts';
import type { Tank, World } from '../engine/types.ts';

/** Default number of directions tried by {@link findBankShot}. */
export const BANK_SAMPLES = 120;
/**
 * A bank shot counts when its traced path passes this close to the aimed point: a traced path ends
 * where a bullet first touches a tank, `TANK_RADIUS + BULLET_RADIUS` from its centre, plus 2 units.
 */
export const BANK_HIT_RADIUS = TANK_RADIUS + BULLET_RADIUS + 2;

/**
 * Turret command that turns toward an angle as fast as allowed, without overshooting.
 *
 * @param tank - The tank.
 * @param desired - Angle to point at.
 * @returns Value for `Action.turret`, in [-1, 1].
 */
export function turretCommand(tank: Tank, desired: number): number {
  const perTick = tank.spec.turretSpeed * DT;
  if (perTick === 0) {
    return 0;
  }
  return clamp(angleDelta(tank.turret, desired) / perTick, -1, 1);
}

/**
 * Angle from a tank's centre to a point.
 *
 * @param tank - The tank.
 * @param target - The point.
 * @returns Angle in radians.
 */
export function angleTo(tank: Tank, target: Point): number {
  return atan2(target.y - tank.y, target.x - tank.x);
}

/**
 * Where to aim to meet a target moving in a straight line at constant speed.
 *
 * @param shooter - The shooting tank (its chassis gives the bullet speed).
 * @param target - Target position now.
 * @param vx - Target velocity X in units per tick.
 * @param vy - Target velocity Y in units per tick.
 * @returns The predicted meeting point (three fixed-point iterations).
 */
export function leadPoint(shooter: Tank, target: Point, vx: number, vy: number): Point {
  const speed = shooter.spec.bulletSpeed * DT;
  let x = target.x;
  let y = target.y;
  for (let i = 0; i < 3; i++) {
    const ticks = length(x - shooter.x, y - shooter.y) / speed;
    x = target.x + vx * ticks;
    y = target.y + vy * ticks;
  }
  return { x, y };
}

/**
 * Whether a traced shot spares the shooter's team.
 *
 * @param trace - Result of {@link traceShot}.
 * @returns `false` if the first tank on the path is an ally or the shooter itself.
 */
export function isSafeShot(trace: ShotTrace): boolean {
  return trace.target !== 'ally' && trace.target !== 'self';
}

/**
 * Squared distance from a point to a segment.
 *
 * @param p - The point.
 * @param a - Segment start.
 * @param b - Segment end.
 * @returns The squared distance.
 */
function segmentDistSq(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  const t = lenSq === 0 ? 0 : clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq, 0, 1);
  return distSq(p.x, p.y, a.x + dx * t, a.y + dy * t);
}

/**
 * Whether a polyline comes within a radius of a point.
 *
 * @param points - Path points (muzzle, bounces, end), as in {@link ShotTrace.points}.
 * @param target - The point.
 * @param radius - Distance that counts as "near".
 * @returns `true` if any segment of the path passes that close.
 */
export function pathPassesNear(points: readonly Point[], target: Point, radius: number): boolean {
  for (let i = 1; i < points.length; i++) {
    if (segmentDistSq(target, points[i - 1] as Point, points[i] as Point) <= radius * radius) {
      return true;
    }
  }
  return false;
}

/**
 * Search for a shot, usually with bounces, whose path reaches a point and spares the shooter's team.
 *
 * @remarks
 * Tries `samples` evenly spaced directions and keeps the valid one closest to the current turret
 * angle, so the bot turns as little as possible. It costs `samples` shot traces: bots call it every
 * few ticks, not every tick.
 *
 * @param world - The world.
 * @param shooter - The shooting tank.
 * @param target - Point to reach (a remembered position).
 * @param samples - Directions to try.
 * @returns The chosen angle, or `null` if no sampled direction works.
 */
export function findBankShot(
  world: World,
  shooter: Tank,
  target: Point,
  samples: number = BANK_SAMPLES,
): number | null {
  let best: number | null = null;
  let bestTurn = Infinity;
  for (let i = 0; i < samples; i++) {
    const angle = (i * TAU) / samples;
    const trace = traceShot(world, shooter, { angle });
    if (!isSafeShot(trace) || !pathPassesNear(trace.points, target, BANK_HIT_RADIUS)) {
      continue;
    }
    const turn = Math.abs(angleDelta(shooter.turret, angle));
    if (turn < bestTurn) {
      best = angle;
      bestTurn = turn;
    }
  }
  return best;
}
