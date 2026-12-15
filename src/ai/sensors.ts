/**
 * What an evolved network perceives: a fixed vector of named, grouped inputs.
 *
 * @remarks
 * Every input has a name and a group ({@link SENSORS}); values are scaled to roughly [-1, 1]. The
 * groups:
 *
 * - `rays` (8): how close the nearest tile that stops a tank is, in 8 world directions
 *   (0 = nothing within {@link RAY_RANGE}, 1 = touching).
 * - `self` (4): turret direction (cos, sin), gun ready, share of mines in hand.
 * - `opponent` (6): the nearest opponent **in line of sight**, or else the last one seen while the
 *   memory lasts ({@link MEMORY_TICKS}): visible flag, freshness, relative position, and the
 *   turret's error toward it (sin, cos). All zero when nothing is known: no wall-hack.
 * - `aim` (4): the engine's trace of a shot fired now (bounces included) reaches an opponent the
 *   network may know about (visible, or near the remembered spot), an ally, or itself; and
 *   whether the same shot, if it missed every opponent, would end on an ally or on itself
 *   (`traceMiss`: honest, as it ignores opponents and depends only on walls and allies).
 * - `ally` (3): nearest living ally, relative position (allies always know each other).
 * - `threat` (5): the most urgent bullet on course to hit (straight path): urgency, relative
 *   position, direction.
 * - `mine` (3): push away from nearby mines (every mine, its own included) and whether one of
 *   them is armed.
 *
 * Groups can be switched off (all zero) for ablations. The state of a {@link Senses} (the memory)
 * belongs to one tank in one match.
 *
 * @packageDocumentation
 */

import { blocksTank } from '../engine/grid.ts';
import { angleDelta, atan2, clamp, cos, length, sin, TAU } from '../engine/math.ts';
import { bulletsInFlight } from '../engine/projectiles.ts';
import { minesOnField } from '../engine/mines.ts';
import { MINE_ARM_TICKS } from '../engine/specs.ts';
import { castRay, traceShot } from '../engine/trace.ts';
import type { Tank, World } from '../engine/types.ts';
import { BANK_HIT_RADIUS, pathPassesNear } from './aim.ts';
import { incomingThreat, MINE_AVOID_RADIUS, mineAvoidance } from './danger.ts';
import { alliesOf, canSee, nearestVisibleEnemy, TargetMemory } from './perception.ts';

/** Sensor groups, in input order. */
export const SENSOR_GROUPS = ['rays', 'self', 'opponent', 'aim', 'ally', 'threat', 'mine'] as const;
/** A sensor group. */
export type SensorGroup = (typeof SENSOR_GROUPS)[number];

/** One input of the network. */
export interface SensorSpec {
  /** Unique name. */
  readonly name: string;
  /** Group it belongs to. */
  readonly group: SensorGroup;
}

/** Number of wall rays. */
export const RAY_COUNT = 8;
/** Reach of a wall ray. */
export const RAY_RANGE = 320;
/** Ticks an opponent is remembered after it leaves the line of sight (3 s). */
export const MEMORY_TICKS = 180;
/** Relative positions are divided by this and clamped to [-1, 1]. */
export const POSITION_SCALE = 480;
/** Bullets are considered threats within this many ticks. */
export const THREAT_HORIZON = 45;
/** Bullet positions are divided by this and clamped. */
const THREAT_SCALE = 200;

/** Every input, in order. */
export const SENSORS: readonly SensorSpec[] = [
  ...Array.from({ length: RAY_COUNT }, (_, i) => ({
    name: `ray${String(i * (360 / RAY_COUNT))}`,
    group: 'rays' as const,
  })),
  ...['turretCos', 'turretSin', 'gunReady', 'minesInHand'].map((name) => ({
    name,
    group: 'self' as const,
  })),
  ...[
    'opponentVisible',
    'opponentFresh',
    'opponentDx',
    'opponentDy',
    'aimErrorSin',
    'aimErrorCos',
  ].map((name) => ({ name, group: 'opponent' as const })),
  ...['traceOpponent', 'traceAlly', 'traceSelf', 'traceMiss'].map((name) => ({
    name,
    group: 'aim' as const,
  })),
  ...['allyPresent', 'allyDx', 'allyDy'].map((name) => ({ name, group: 'ally' as const })),
  ...['threatUrgency', 'threatDx', 'threatDy', 'threatDirX', 'threatDirY'].map((name) => ({
    name,
    group: 'threat' as const,
  })),
  ...['minePushX', 'minePushY', 'mineArmedNear'].map((name) => ({ name, group: 'mine' as const })),
];

/** Number of inputs. */
export const SENSOR_COUNT = SENSORS.length;

/** Ray directions (unit vectors), clockwise from +X. */
const RAY_DIRECTIONS = Array.from({ length: RAY_COUNT }, (_, i) => {
  const angle = (i * TAU) / RAY_COUNT;
  return { x: cos(angle), y: sin(angle) };
});

/**
 * Index of the first input of a group.
 *
 * @param group - The group.
 * @returns Its offset in the input vector.
 */
export function groupOffset(group: SensorGroup): number {
  return SENSORS.findIndex((spec) => spec.group === group);
}

/**
 * A relative coordinate scaled and clamped to [-1, 1].
 *
 * @param delta - Difference in world units.
 * @param scale - Units that map to 1.
 * @returns The scaled value.
 */
function rel(delta: number, scale: number): number {
  return clamp(delta / scale, -1, 1);
}

/** The senses of one tank: the input vector and the memory behind it. */
export class Senses {
  /** Last opponent seen. */
  private readonly memory = new TargetMemory(MEMORY_TICKS);
  /** Groups forced to zero. */
  private readonly disabled: ReadonlySet<SensorGroup>;

  /**
   * Create the senses of a tank.
   *
   * @param disabled - Groups whose inputs stay at zero (for ablations).
   */
  constructor(disabled: readonly SensorGroup[] = []) {
    this.disabled = new Set(disabled);
  }

  /**
   * Fill the input vector for this tick.
   *
   * @param world - The world.
   * @param tank - The tank.
   * @param out - Vector of {@link SENSOR_COUNT} values, overwritten.
   */
  read(world: World, tank: Tank, out: Float64Array): void {
    out.fill(0);
    let i = 0;
    for (const dir of RAY_DIRECTIONS) {
      const ray = castRay(world, tank.x, tank.y, dir.x, dir.y, RAY_RANGE, blocksTank);
      out[i++] = 1 - ray.distance / RAY_RANGE;
    }

    out[i++] = cos(tank.turret);
    out[i++] = sin(tank.turret);
    const ready = tank.fireCooldown === 0 && bulletsInFlight(world, tank.id) < tank.spec.maxBullets;
    out[i++] = Number(ready);
    out[i++] =
      tank.spec.maxMines === 0
        ? 0
        : (tank.spec.maxMines - minesOnField(world, tank.id)) / tank.spec.maxMines;

    const visible = nearestVisibleEnemy(world, tank);
    const sighting =
      visible === null ? this.memory.recall(world.tick) : this.memory.see(visible, world.tick);
    if (sighting !== null) {
      const dx = sighting.x - tank.x;
      const dy = sighting.y - tank.y;
      const error = angleDelta(tank.turret, atan2(dy, dx));
      out[i] = Number(visible !== null);
      out[i + 1] = 1 - (world.tick - sighting.tick) / MEMORY_TICKS;
      out[i + 2] = rel(dx, POSITION_SCALE);
      out[i + 3] = rel(dy, POSITION_SCALE);
      out[i + 4] = sin(error);
      out[i + 5] = cos(error);
    }
    i += 6;

    const trace = traceShot(world, tank);
    if (trace.target === 'enemy') {
      // Honest: an opponent on the path counts only if the network could know it is there.
      const hit = world.tanks[trace.tankId as number] as Tank;
      const known =
        canSee(world, tank, hit) ||
        (sighting !== null && pathPassesNear(trace.points, sighting, BANK_HIT_RADIUS));
      out[i] = Number(known);
    }
    out[i + 1] = Number(trace.target === 'ally');
    out[i + 2] = Number(trace.target === 'self');
    // A miss changes the outcome only when an opponent is first on the path: otherwise the path
    // through opponents is the same one, already traced.
    const miss =
      trace.target === 'enemy'
        ? traceShot(world, tank, { throughOpponents: true }).target
        : trace.target;
    out[i + 3] = Number(miss === 'ally' || miss === 'self');
    i += 4;

    let nearest: Tank | null = null;
    let best = Infinity;
    for (const ally of alliesOf(world, tank)) {
      const dist = length(ally.x - tank.x, ally.y - tank.y);
      if (dist < best) {
        best = dist;
        nearest = ally;
      }
    }
    if (nearest !== null) {
      out[i] = 1;
      out[i + 1] = rel(nearest.x - tank.x, POSITION_SCALE);
      out[i + 2] = rel(nearest.y - tank.y, POSITION_SCALE);
    }
    i += 3;

    const threat = incomingThreat(world, tank, THREAT_HORIZON);
    if (threat !== null) {
      const speed = length(threat.vx, threat.vy);
      out[i] = 1 - threat.ticks / THREAT_HORIZON;
      out[i + 1] = rel(threat.at.x - threat.vx * threat.ticks - tank.x, THREAT_SCALE);
      out[i + 2] = rel(threat.at.y - threat.vy * threat.ticks - tank.y, THREAT_SCALE);
      out[i + 3] = threat.vx / speed;
      out[i + 4] = threat.vy / speed;
    }
    i += 5;

    const push = mineAvoidance(world, tank);
    out[i] = clamp(push.x, -1, 1);
    out[i + 1] = clamp(push.y, -1, 1);
    out[i + 2] = Number(
      world.mines.some(
        (mine) =>
          mine.alive &&
          mine.age >= MINE_ARM_TICKS &&
          length(mine.x - tank.x, mine.y - tank.y) < MINE_AVOID_RADIUS,
      ),
    );

    if (this.disabled.size > 0) {
      SENSORS.forEach((spec, k) => {
        if (this.disabled.has(spec.group)) {
          out[k] = 0;
        }
      });
    }
  }
}
