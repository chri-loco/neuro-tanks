/**
 * What a bot is allowed to know about its opponents: what it sees, and what it remembers.
 *
 * @remarks
 * Rule bots are honest in the same way the networks' sensors will be: an opponent is known only
 * while it is in line of sight (walls and crates block sight, ditches do not), and after it
 * disappears the bot keeps a memory of where it was last seen, and how fast it was going, for a
 * limited number of ticks. Allies are always known: a team shares its positions.
 *
 * @packageDocumentation
 */

import type { Point } from '../engine/level.ts';
import { distSq, length } from '../engine/math.ts';
import { BULLET_RADIUS } from '../engine/specs.ts';
import { lineOfSight } from '../engine/trace.ts';
import type { Tank, World } from '../engine/types.ts';

/**
 * Whether one tank can see another.
 *
 * @param world - The world.
 * @param from - The observer.
 * @param to - The observed tank.
 * @returns `true` if no wall or crate lies between their centres.
 */
export function canSee(world: World, from: Tank, to: Tank): boolean {
  return lineOfSight(world, from, to);
}

/**
 * Whether a bullet as wide as the real ones could fly straight from one point to another.
 *
 * @remarks
 * {@link canSee} uses a thin ray between centres; a bullet has a radius and can clip a corner the
 * thin ray misses. This checks the centre line and two lines offset sideways by the bullet radius
 * (plus one unit).
 *
 * @param world - The world.
 * @param from - Start point (the shooter's centre).
 * @param to - End point (the target's centre).
 * @returns `true` if all three lines are clear.
 */
export function clearShot(world: World, from: Point, to: Point): boolean {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dist = length(dx, dy);
  if (dist === 0) {
    return lineOfSight(world, from, to);
  }
  const ox = (-dy / dist) * (BULLET_RADIUS + 1);
  const oy = (dx / dist) * (BULLET_RADIUS + 1);
  return (
    lineOfSight(world, from, to) &&
    lineOfSight(world, { x: from.x + ox, y: from.y + oy }, { x: to.x + ox, y: to.y + oy }) &&
    lineOfSight(world, { x: from.x - ox, y: from.y - oy }, { x: to.x - ox, y: to.y - oy })
  );
}

/**
 * The nearest living opponent in line of sight.
 *
 * @param world - The world.
 * @param tank - The observer.
 * @returns The opponent, or `null` if none is visible.
 */
export function nearestVisibleEnemy(world: World, tank: Tank): Tank | null {
  let best: Tank | null = null;
  let bestDist = Infinity;
  for (const other of world.tanks) {
    if (!other.alive || other.team === tank.team) {
      continue;
    }
    const dist = distSq(tank.x, tank.y, other.x, other.y);
    if (dist < bestDist && canSee(world, tank, other)) {
      best = other;
      bestDist = dist;
    }
  }
  return best;
}

/**
 * Living allies of a tank (same team, itself excluded).
 *
 * @param world - The world.
 * @param tank - The tank.
 * @returns Its allies in id order.
 */
export function alliesOf(world: World, tank: Tank): Tank[] {
  return world.tanks.filter((other) => other.alive && other.team === tank.team && other !== tank);
}

/** Last known position and velocity of an opponent. */
export interface Sighting extends Point {
  /** Id of the opponent. */
  readonly id: number;
  /** Tick of the sighting. */
  readonly tick: number;
  /** Estimated velocity X in units per tick (0 until it has been seen twice in a row). */
  readonly vx: number;
  /** Estimated velocity Y in units per tick. */
  readonly vy: number;
}

/** A fading memory of the last opponent seen. */
export class TargetMemory {
  /** The last sighting, or `null` if nothing is remembered. */
  private last: Sighting | null = null;
  /** Ticks a sighting is remembered. */
  private readonly duration: number;

  /**
   * Create a memory.
   *
   * @param duration - Ticks a sighting is remembered after the opponent disappears.
   */
  constructor(duration: number) {
    this.duration = duration;
  }

  /**
   * Record that an opponent is visible now.
   *
   * @remarks
   * The velocity is estimated from the previous sighting only if it was the same opponent on the
   * previous tick; otherwise it is zero.
   *
   * @param target - The visible opponent.
   * @param tick - Current tick.
   * @returns The new sighting.
   */
  see(target: Tank, tick: number): Sighting {
    const prev = this.last;
    const continuous = prev !== null && prev.id === target.id && prev.tick === tick - 1;
    this.last = {
      id: target.id,
      x: target.x,
      y: target.y,
      tick,
      vx: continuous ? target.x - prev.x : 0,
      vy: continuous ? target.y - prev.y : 0,
    };
    return this.last;
  }

  /**
   * The remembered sighting, if still fresh.
   *
   * @param tick - Current tick.
   * @returns The sighting, or `null` if none or older than the memory duration.
   */
  recall(tick: number): Sighting | null {
    if (this.last === null || tick - this.last.tick > this.duration) {
      return null;
    }
    return this.last;
  }

  /** Forget everything (e.g. after reaching the last-seen spot and finding nothing). */
  forget(): void {
    this.last = null;
  }
}
