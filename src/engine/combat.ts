/**
 * Hits between bullets, tanks and mines, resolved simultaneously, and the deaths they cause.
 *
 * @remarks
 * All bullets move first; then every contact of the tick is found against the same positions, and
 * only then is anything removed. Two tanks that shoot each other on the same tick both die, and
 * tank order never gives anyone a first-shot edge. Friendly fire is on: a bullet destroys any tank
 * it touches, its own shooter included. When several causes reach the same tank in one tick, the
 * first one found is credited (bullets in id order, then blasts in detonation order).
 *
 * @packageDocumentation
 */

import { distSq } from './math.ts';
import { BULLET_RADIUS, MINE_RADIUS, TANK_RADIUS } from './specs.ts';
import type { Bullet, DeathCause, World } from './types.ts';

/** Who destroyed a tank this tick, and how. */
export interface Death {
  /** Id of the tank credited with the kill (may itself be dead). */
  readonly killer: number;
  /** Bullet or mine. */
  readonly cause: DeathCause;
}

/** Deaths found during a tick, by victim id. */
export type Deaths = Map<number, Death>;

/**
 * Record a death unless the victim already has one this tick.
 *
 * @param deaths - Deaths of the tick.
 * @param victim - Victim id.
 * @param death - Killer and cause.
 */
export function recordDeath(deaths: Deaths, victim: number, death: Death): void {
  if (!deaths.has(victim)) {
    deaths.set(victim, death);
  }
}

/**
 * Smallest squared distance between two bullets moving straight from their previous to their
 * current position during the tick.
 *
 * @param a - First bullet.
 * @param b - Second bullet.
 * @returns The squared closest distance over the tick.
 */
export function sweptDistanceSq(a: Bullet, b: Bullet): number {
  const px = a.prevX - b.prevX;
  const py = a.prevY - b.prevY;
  const vx = a.x - a.prevX - (b.x - b.prevX);
  const vy = a.y - a.prevY - (b.y - b.prevY);
  const vv = vx * vx + vy * vy;
  const t = vv === 0 ? 0 : Math.min(1, Math.max(0, -(px * vx + py * vy) / vv));
  const dx = px + vx * t;
  const dy = py + vy * t;
  return dx * dx + dy * dy;
}

/**
 * Find every bullet contact of the tick and mark what it destroys.
 *
 * @remarks
 * Bullet–bullet contacts use the swept distance (two fast bullets would otherwise pass through each
 * other); bullet–tank and bullet–mine use end positions (a tick moves a bullet less than the
 * contact radius). A bullet that touches anything is gone; it destroys every tank it touches and
 * sets off every mine it touches.
 *
 * @param world - The world after all bullets moved; `bullet-clash` events are appended.
 * @param deaths - Deaths of the tick, filled in.
 * @param triggered - Ids of mines set off by bullets, filled in.
 */
export function resolveBulletHits(world: World, deaths: Deaths, triggered: Set<number>): void {
  const bullets = world.bullets.filter((bullet) => bullet.alive);
  const spent = new Set<number>();
  const clash = 2 * BULLET_RADIUS * (2 * BULLET_RADIUS);
  for (let i = 0; i < bullets.length; i++) {
    const a = bullets[i] as Bullet;
    for (let j = i + 1; j < bullets.length; j++) {
      const b = bullets[j] as Bullet;
      if (sweptDistanceSq(a, b) < clash) {
        spent.add(a.id).add(b.id);
        world.events.push({
          type: 'bullet-clash',
          a: a.id,
          b: b.id,
          x: (a.x + b.x) / 2,
          y: (a.y + b.y) / 2,
        });
      }
    }
  }
  const tankHit = (TANK_RADIUS + BULLET_RADIUS) * (TANK_RADIUS + BULLET_RADIUS);
  const mineHit = (MINE_RADIUS + BULLET_RADIUS) * (MINE_RADIUS + BULLET_RADIUS);
  for (const bullet of bullets) {
    for (const tank of world.tanks) {
      if (tank.alive && distSq(tank.x, tank.y, bullet.x, bullet.y) < tankHit) {
        recordDeath(deaths, tank.id, { killer: bullet.owner, cause: 'bullet' });
        spent.add(bullet.id);
      }
    }
    for (const mine of world.mines) {
      if (mine.alive && distSq(mine.x, mine.y, bullet.x, bullet.y) < mineHit) {
        triggered.add(mine.id);
        spent.add(bullet.id);
      }
    }
  }
  for (const bullet of bullets) {
    if (spent.has(bullet.id)) {
      bullet.alive = false;
    }
  }
}

/**
 * Apply the deaths of the tick: mark tanks dead, update both sides' counters, emit `kill` events.
 *
 * @param world - The world.
 * @param deaths - Deaths of the tick.
 */
export function applyDeaths(world: World, deaths: Deaths): void {
  const ordered = [...deaths].sort(([a], [b]) => a - b);
  for (const [id, death] of ordered) {
    const victim = world.tanks[id];
    const killer = world.tanks[death.killer];
    if (victim === undefined || killer === undefined) {
      throw new Error(`inconsistent death record for tank ${id}`);
    }
    victim.alive = false;
    victim.stats.diedAt = world.tick;
    victim.stats.killedBy = killer.id;
    const self = killer.id === victim.id;
    const friendly = !self && killer.team === victim.team;
    if (self) {
      killer.stats.selfKills += 1;
    } else if (friendly) {
      killer.stats.friendlyKills += 1;
    } else {
      killer.stats.kills += 1;
    }
    world.events.push({
      type: 'kill',
      killer: killer.id,
      victim: victim.id,
      cause: death.cause,
      friendly,
      self,
      x: victim.x,
      y: victim.y,
    });
  }
}
