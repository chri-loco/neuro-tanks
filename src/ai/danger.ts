/**
 * Threat assessment for bots: bullets about to hit, and mines to keep away from.
 *
 * @remarks
 * A bullet is a threat when its straight path, before any bounce, passes within a margin of the
 * tank within a horizon of ticks and no wall stops it first. Bounced trajectories are ignored: a
 * bot dodges what it sees coming, not what might come back. Every bullet counts, the bot's own and
 * its allies' too, because friendly fire is on. Mines push a bot away with a strength that grows as
 * it gets closer to the blast radius; again every mine counts, its own included.
 *
 * @packageDocumentation
 */

import { blocksTank, tileAtPoint } from '../engine/grid.ts';
import type { Point } from '../engine/level.ts';
import { length } from '../engine/math.ts';
import { BULLET_RADIUS, MINE_BLAST_RADIUS, TANK_RADIUS } from '../engine/specs.ts';
import { castRay } from '../engine/trace.ts';
import type { Tank, World } from '../engine/types.ts';

/** Extra clearance, beyond touching, that still counts as a hit when judging threats. */
export const THREAT_MARGIN = 8;
/** Mines push within this distance of their centre. */
export const MINE_AVOID_RADIUS = MINE_BLAST_RADIUS + 12;

/** A bullet on course to hit a tank. */
export interface Threat {
  /** Id of the bullet. */
  readonly bullet: number;
  /** Ticks until the closest approach. */
  readonly ticks: number;
  /** Closest approach to the tank's centre. */
  readonly miss: number;
  /** Bullet velocity X, units per tick. */
  readonly vx: number;
  /** Bullet velocity Y, units per tick. */
  readonly vy: number;
  /** Bullet position at the closest approach. */
  readonly at: Point;
}

/**
 * The bullet that will come closest soonest to hitting a tank.
 *
 * @param world - The world.
 * @param tank - The tank.
 * @param horizon - Only threats within this many ticks count.
 * @returns The most urgent threat, or `null`.
 */
export function incomingThreat(world: World, tank: Tank, horizon: number): Threat | null {
  const reach = TANK_RADIUS + BULLET_RADIUS + THREAT_MARGIN;
  let best: Threat | null = null;
  for (const bullet of world.bullets) {
    if (!bullet.alive) {
      continue;
    }
    const { vx, vy } = bullet;
    const speedSq = vx * vx + vy * vy;
    const ticks = ((tank.x - bullet.x) * vx + (tank.y - bullet.y) * vy) / speedSq;
    if (ticks <= 0 || ticks > horizon) {
      continue;
    }
    const at = { x: bullet.x + vx * ticks, y: bullet.y + vy * ticks };
    const miss = length(at.x - tank.x, at.y - tank.y);
    if (miss > reach || (best !== null && best.ticks <= ticks)) {
      continue;
    }
    const speed = Math.sqrt(speedSq);
    if (castRay(world, bullet.x, bullet.y, vx / speed, vy / speed, ticks * speed).hit) {
      continue;
    }
    best = { bullet: bullet.id, ticks, miss, vx, vy, at };
  }
  return best;
}

/**
 * Whether a tank could drive into the point a short step away in a direction.
 *
 * @param world - The world.
 * @param tank - The tank.
 * @param dir - Unit direction.
 * @returns `true` if the tile just beyond the tank's edge in that direction is open floor.
 */
export function isOpen(world: World, tank: Tank, dir: Point): boolean {
  const reach = TANK_RADIUS + 10;
  return !blocksTank(tileAtPoint(world, tank.x + dir.x * reach, tank.y + dir.y * reach));
}

/**
 * The open direction closest to a preferred one.
 *
 * @remarks
 * Tries the preferred direction, then the ones turned by 45°, 90° and 135° to either side, then
 * the opposite one, and returns the first that {@link isOpen}.
 *
 * @param world - The world.
 * @param tank - The tank.
 * @param preferred - Unit direction it would like to take.
 * @returns An open unit direction, or `preferred` if the tank is boxed in.
 */
export function escapeDirection(world: World, tank: Tank, preferred: Point): Point {
  const { x, y } = preferred;
  const h = Math.SQRT1_2;
  const candidates: Point[] = [
    preferred,
    { x: (x - y) * h, y: (x + y) * h },
    { x: (x + y) * h, y: (y - x) * h },
    { x: -y, y: x },
    { x: y, y: -x },
    { x: (-x - y) * h, y: (x - y) * h },
    { x: (y - x) * h, y: (-x - y) * h },
    { x: -x, y: -y },
  ];
  return candidates.find((dir) => isOpen(world, tank, dir)) ?? preferred;
}

/**
 * Direction to sidestep a threat: perpendicular to the bullet, away from its line.
 *
 * @param world - The world.
 * @param tank - The threatened tank.
 * @param threat - The threat.
 * @returns A unit direction; the other side is used when a wall blocks the preferred one.
 */
export function dodgeDirection(world: World, tank: Tank, threat: Threat): Point {
  const speed = length(threat.vx, threat.vy);
  let nx = -threat.vy / speed;
  let ny = threat.vx / speed;
  if ((tank.x - threat.at.x) * nx + (tank.y - threat.at.y) * ny < 0) {
    nx = -nx;
    ny = -ny;
  }
  const preferred = { x: nx, y: ny };
  return isOpen(world, tank, preferred) ? preferred : { x: -nx, y: -ny };
}

/**
 * Push away from nearby mines, stronger the closer they are.
 *
 * @param world - The world.
 * @param tank - The tank.
 * @returns A vector (not normalised; zero when no mine is near).
 */
export function mineAvoidance(world: World, tank: Tank): Point {
  let x = 0;
  let y = 0;
  for (const mine of world.mines) {
    const dx = tank.x - mine.x;
    const dy = tank.y - mine.y;
    const dist = length(dx, dy);
    if (!mine.alive || dist >= MINE_AVOID_RADIUS) {
      continue;
    }
    const weight = (MINE_AVOID_RADIUS - dist) / MINE_AVOID_RADIUS;
    // A tank exactly on a mine (it was just dropped) has no direction away: leave along X.
    x += dist === 0 ? weight : (dx / dist) * weight;
    y += dist === 0 ? 0 : (dy / dist) * weight;
  }
  return { x, y };
}
