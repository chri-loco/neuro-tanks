/**
 * Geometry queries for sensors and bots: rays through the tile grid, line of sight, and the path a
 * shot would take with its bounces.
 *
 * @remarks
 * Rays walk the grid cell by cell (Amanatides–Woo), stopping at the first tile that blocks bullets
 * (walls and crates; ditches are transparent). {@link traceShot} follows a would-be bullet as a
 * thin ray that reflects off walls up to the chassis bounce limit, and reports the first tank its
 * path touches: an enemy, an ally or the shooter itself. It is an aiming aid, not physics: the real
 * bullet has a radius and bounces axis by axis, so near corners the two can differ.
 *
 * @packageDocumentation
 */

import { blocksBullet, tileAt } from './grid.ts';
import type { Point, TileCode } from './level.ts';
import { cos, length, sin } from './math.ts';
import { MUZZLE_OFFSET } from './projectiles.ts';
import { BULLET_RADIUS, TANK_RADIUS, TILE_SIZE } from './specs.ts';
import type { Tank, World } from './types.ts';

/** Where a ray stopped. */
export interface RayHit {
  /** Distance travelled (at most the requested maximum). */
  readonly distance: number;
  /** `true` if a blocking tile stopped the ray before the maximum distance. */
  readonly hit: boolean;
  /** Axis of the tile face that was hit: `x` (vertical face), `y` (horizontal face) or `null`. */
  readonly axis: 'x' | 'y' | null;
}

/**
 * Cast a ray through the grid until a blocking tile or the maximum distance.
 *
 * @param world - The world.
 * @param x - Start X.
 * @param y - Start Y.
 * @param dirX - Direction X (unit vector).
 * @param dirY - Direction Y (unit vector).
 * @param maxDistance - Distance after which the ray gives up.
 * @param blocks - Which tiles stop the ray (default: those that stop bullets and sight; pass
 *   `blocksTank` to also stop at ditches).
 * @returns Distance, whether a tile was hit, and which face.
 */
export function castRay(
  world: World,
  x: number,
  y: number,
  dirX: number,
  dirY: number,
  maxDistance: number,
  blocks: (code: TileCode) => boolean = blocksBullet,
): RayHit {
  let col = Math.floor(x / TILE_SIZE);
  let row = Math.floor(y / TILE_SIZE);
  if (blocks(tileAt(world, col, row))) {
    return { distance: 0, hit: true, axis: null };
  }
  const stepCol = dirX > 0 ? 1 : -1;
  const stepRow = dirY > 0 ? 1 : -1;
  const deltaX = dirX === 0 ? Infinity : TILE_SIZE / Math.abs(dirX);
  const deltaY = dirY === 0 ? Infinity : TILE_SIZE / Math.abs(dirY);
  let nextX =
    dirX === 0
      ? Infinity
      : (dirX > 0 ? (col + 1) * TILE_SIZE - x : x - col * TILE_SIZE) / Math.abs(dirX);
  let nextY =
    dirY === 0
      ? Infinity
      : (dirY > 0 ? (row + 1) * TILE_SIZE - y : y - row * TILE_SIZE) / Math.abs(dirY);
  for (;;) {
    let distance: number;
    let axis: 'x' | 'y';
    if (nextX < nextY) {
      distance = nextX;
      nextX += deltaX;
      col += stepCol;
      axis = 'x';
    } else {
      distance = nextY;
      nextY += deltaY;
      row += stepRow;
      axis = 'y';
    }
    if (distance > maxDistance) {
      return { distance: maxDistance, hit: false, axis: null };
    }
    if (blocks(tileAt(world, col, row))) {
      return { distance, hit: true, axis };
    }
  }
}

/**
 * Whether nothing that blocks bullets lies between two points.
 *
 * @param world - The world.
 * @param from - Start point.
 * @param to - End point.
 * @returns `true` if the straight segment crosses no wall or crate.
 */
export function lineOfSight(world: World, from: Point, to: Point): boolean {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dist = length(dx, dy);
  if (dist === 0) {
    return !castRay(world, from.x, from.y, 1, 0, 0).hit;
  }
  return !castRay(world, from.x, from.y, dx / dist, dy / dist, dist).hit;
}

/** What a traced shot would hit first. */
export type ShotTarget = 'enemy' | 'ally' | 'self' | 'none';

/** Result of {@link traceShot}. */
export interface ShotTrace {
  /** Kind of the first tank on the path, or `none`. */
  readonly target: ShotTarget;
  /** Id of that tank, or `null`. */
  readonly tankId: number | null;
  /** Muzzle, then every bounce point, then the end point. */
  readonly points: readonly Point[];
}

/** Options of {@link traceShot}. */
export interface TraceOptions {
  /** Direction of the shot (default: the tank's turret). */
  readonly angle?: number;
  /** Bounces to follow (default: the chassis limit). */
  readonly maxBounces?: number;
  /** Total path length (default 1600 units). */
  readonly maxDistance?: number;
  /**
   * Let the path pass through every tank of other teams, as if the shot missed them all: the
   * result then says where a miss would end (an ally, the shooter, or nothing).
   */
  readonly throughOpponents?: boolean;
}

/** Default path length of a traced shot. */
const TRACE_DISTANCE = 1600;

/**
 * Nearest living tank whose contact circle a segment enters.
 *
 * @param world - The world.
 * @param px - Segment start X.
 * @param py - Segment start Y.
 * @param dx - Unit direction X.
 * @param dy - Unit direction Y.
 * @param segment - Segment length.
 * @param onlyTeam - Consider only tanks of this team, or every tank with `null`.
 * @returns The tank and the distance along the segment, or `null`.
 */
function firstTankOnSegment(
  world: World,
  px: number,
  py: number,
  dx: number,
  dy: number,
  segment: number,
  onlyTeam: number | null,
): { tank: Tank; at: number } | null {
  const radius = TANK_RADIUS + BULLET_RADIUS;
  let best: { tank: Tank; at: number } | null = null;
  for (const tank of world.tanks) {
    if (!tank.alive || (onlyTeam !== null && tank.team !== onlyTeam)) {
      continue;
    }
    const fx = tank.x - px;
    const fy = tank.y - py;
    const along = fx * dx + fy * dy;
    const perpSq = fx * fx + fy * fy - along * along;
    if (along < 0 || perpSq >= radius * radius) {
      continue;
    }
    const at = Math.max(0, along - Math.sqrt(radius * radius - perpSq));
    if (at <= segment && (best === null || at < best.at)) {
      best = { tank, at };
    }
  }
  return best;
}

/**
 * Follow the path a bullet fired now would take, and report the first tank on it.
 *
 * @param world - The world.
 * @param shooter - The tank that would fire.
 * @param options - Angle, bounces and length overrides; `throughOpponents` to trace a miss.
 * @returns The first tank hit (enemy, ally or the shooter itself) and the path's points.
 */
export function traceShot(world: World, shooter: Tank, options: TraceOptions = {}): ShotTrace {
  const angle = options.angle ?? shooter.turret;
  const maxBounces = options.maxBounces ?? shooter.spec.maxBounces;
  let remaining = options.maxDistance ?? TRACE_DISTANCE;
  let dirX = cos(angle);
  let dirY = sin(angle);
  let x = shooter.x + dirX * MUZZLE_OFFSET;
  let y = shooter.y + dirY * MUZZLE_OFFSET;
  const points: Point[] = [{ x, y }];
  for (let bounce = 0; bounce <= maxBounces; bounce++) {
    const ray = castRay(world, x, y, dirX, dirY, remaining);
    const segment = ray.hit ? Math.max(0, ray.distance - BULLET_RADIUS) : ray.distance;
    const found = firstTankOnSegment(
      world,
      x,
      y,
      dirX,
      dirY,
      segment,
      options.throughOpponents === true ? shooter.team : null,
    );
    if (found !== null) {
      points.push({ x: x + dirX * found.at, y: y + dirY * found.at });
      const { tank } = found;
      const target: ShotTarget =
        tank.id === shooter.id ? 'self' : tank.team === shooter.team ? 'ally' : 'enemy';
      return { target, tankId: tank.id, points };
    }
    x += dirX * segment;
    y += dirY * segment;
    points.push({ x, y });
    if (!ray.hit || ray.axis === null) {
      break;
    }
    remaining -= segment;
    if (ray.axis === 'x') {
      dirX = -dirX;
    } else {
      dirY = -dirY;
    }
  }
  return { target: 'none', tankId: null, points };
}
