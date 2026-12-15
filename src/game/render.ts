/**
 * Drawing the arena, the tanks, the bullets, the mines and the effects on a Canvas 2D context.
 *
 * @remarks
 * Everything is procedural: rectangles, arcs and lines in the colours of {@link PALETTE}; there
 * are no image assets. Drawing happens in world units after {@link applyView}. The renderer reads
 * the world and never changes it.
 *
 * @packageDocumentation
 */

import { tileAt } from '../engine/grid.ts';
import { Tile } from '../engine/level.ts';
import {
  BULLET_RADIUS,
  MINE_ARM_TICKS,
  MINE_FUSE_TICKS,
  MINE_RADIUS,
  TILE_SIZE,
} from '../engine/specs.ts';
import type { Bullet, Mine, Tank, World } from '../engine/types.ts';
import type { Effects } from './effects.ts';
import { KIND_COLORS, PALETTE } from './theme.ts';

/** Full turn in radians, for arcs. */
const FULL = Math.PI * 2;

/**
 * Darken a `#rrggbb` colour.
 *
 * @param hex - Colour.
 * @param factor - Brightness kept, in [0, 1].
 * @returns The darker colour as `rgb(…)`.
 */
export function shade(hex: string, factor: number): string {
  const value = Number.parseInt(hex.slice(1), 16);
  const r = Math.round(((value >> 16) & 255) * factor);
  const g = Math.round(((value >> 8) & 255) * factor);
  const b = Math.round((value & 255) * factor);
  return `rgb(${r}, ${g}, ${b})`;
}

/**
 * Floor, trace grid and solder points.
 *
 * @param ctx - Context in world units.
 * @param world - The world.
 */
function drawFloor(ctx: CanvasRenderingContext2D, world: World): void {
  const { width, height } = world.level;
  ctx.fillStyle = PALETTE.floor;
  ctx.fillRect(0, 0, width * TILE_SIZE, height * TILE_SIZE);
  ctx.strokeStyle = PALETTE.grid;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let col = 1; col < width; col++) {
    ctx.moveTo(col * TILE_SIZE, 0);
    ctx.lineTo(col * TILE_SIZE, height * TILE_SIZE);
  }
  for (let row = 1; row < height; row++) {
    ctx.moveTo(0, row * TILE_SIZE);
    ctx.lineTo(width * TILE_SIZE, row * TILE_SIZE);
  }
  ctx.stroke();
  ctx.fillStyle = PALETTE.via;
  for (let row = 1; row < height; row++) {
    for (let col = 1; col < width; col++) {
      // A fixed sprinkle of solder points: the same pattern on every visit of the level.
      if ((col * 7 + row * 13) % 5 === 0) {
        ctx.beginPath();
        ctx.arc(col * TILE_SIZE, row * TILE_SIZE, 2.5, 0, FULL);
        ctx.fill();
      }
    }
  }
}

/**
 * Walls with outlined open faces, ditches with ripples, crates with bracing.
 *
 * @param ctx - Context in world units.
 * @param world - The world (current tiles).
 */
function drawTiles(ctx: CanvasRenderingContext2D, world: World): void {
  const { width, height } = world.level;
  for (let row = 0; row < height; row++) {
    for (let col = 0; col < width; col++) {
      const x = col * TILE_SIZE;
      const y = row * TILE_SIZE;
      const tile = tileAt(world, col, row);
      if (tile === Tile.Wall) {
        ctx.fillStyle = PALETTE.wallFill;
        ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
        drawWallFaces(ctx, world, col, row);
      } else if (tile === Tile.Ditch) {
        ctx.fillStyle = PALETTE.ditch;
        ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
        ctx.strokeStyle = PALETTE.ditchWave;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        for (const dy of [13, 27]) {
          ctx.moveTo(x + 6, y + dy);
          ctx.quadraticCurveTo(x + 13, y + dy - 4, x + 20, y + dy);
          ctx.quadraticCurveTo(x + 27, y + dy + 4, x + 34, y + dy);
        }
        ctx.stroke();
      } else if (tile === Tile.Crate) {
        ctx.fillStyle = PALETTE.crate;
        ctx.fillRect(x + 3, y + 3, TILE_SIZE - 6, TILE_SIZE - 6);
        ctx.strokeStyle = PALETTE.crateEdge;
        ctx.lineWidth = 3;
        ctx.strokeRect(x + 4.5, y + 4.5, TILE_SIZE - 9, TILE_SIZE - 9);
        ctx.beginPath();
        ctx.moveTo(x + 6, y + 6);
        ctx.lineTo(x + TILE_SIZE - 6, y + TILE_SIZE - 6);
        ctx.moveTo(x + TILE_SIZE - 6, y + 6);
        ctx.lineTo(x + 6, y + TILE_SIZE - 6);
        ctx.stroke();
      }
    }
  }
}

/**
 * Outline the faces of a wall tile that border something other than wall.
 *
 * @param ctx - Context in world units.
 * @param world - The world.
 * @param col - Column of the wall.
 * @param row - Row of the wall.
 */
function drawWallFaces(
  ctx: CanvasRenderingContext2D,
  world: World,
  col: number,
  row: number,
): void {
  const x = col * TILE_SIZE;
  const y = row * TILE_SIZE;
  const faces: [number, number, number, number, number, number][] = [
    [0, -1, x, y + 1, x + TILE_SIZE, y + 1],
    [0, 1, x, y + TILE_SIZE - 1, x + TILE_SIZE, y + TILE_SIZE - 1],
    [-1, 0, x + 1, y, x + 1, y + TILE_SIZE],
    [1, 0, x + TILE_SIZE - 1, y, x + TILE_SIZE - 1, y + TILE_SIZE],
  ];
  ctx.strokeStyle = PALETTE.wall;
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (const [dc, dr, x1, y1, x2, y2] of faces) {
    if (tileAt(world, col + dc, row + dr) !== Tile.Wall) {
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
    }
  }
  ctx.stroke();
}

/**
 * A mine: dark casing, a ring in its owner's colour, a light that blinks faster as the fuse runs
 * out and turns red once armed.
 *
 * @param ctx - Context in world units.
 * @param world - The world (for the owner's colour).
 * @param mine - The mine.
 */
function drawMine(ctx: CanvasRenderingContext2D, world: World, mine: Mine): void {
  // Owners are tanks of the same world: ids are indices.
  const owner = world.tanks[mine.owner] as Tank;
  ctx.fillStyle = PALETTE.mine;
  ctx.strokeStyle = KIND_COLORS[owner.kind];
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(mine.x, mine.y, MINE_RADIUS, 0, FULL);
  ctx.fill();
  ctx.stroke();
  const armed = mine.age >= MINE_ARM_TICKS;
  const period = mine.age > MINE_FUSE_TICKS - 120 ? 8 : 30;
  if (!armed || Math.floor(mine.age / (period / 2)) % 2 === 0) {
    ctx.fillStyle = armed ? PALETTE.mineLight : PALETTE.muted;
    ctx.beginPath();
    ctx.arc(mine.x, mine.y, 3, 0, FULL);
    ctx.fill();
  }
}

/**
 * A bullet: a short trail in its shooter's colour and a bright core.
 *
 * @param ctx - Context in world units.
 * @param world - The world (for the shooter's colour).
 * @param bullet - The bullet.
 */
function drawBullet(ctx: CanvasRenderingContext2D, world: World, bullet: Bullet): void {
  const owner = world.tanks[bullet.owner] as Tank;
  ctx.strokeStyle = KIND_COLORS[owner.kind];
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(bullet.x - bullet.vx * 3, bullet.y - bullet.vy * 3);
  ctx.lineTo(bullet.x, bullet.y);
  ctx.stroke();
  ctx.fillStyle = PALETTE.bullet;
  ctx.beginPath();
  ctx.arc(bullet.x, bullet.y, BULLET_RADIUS, 0, FULL);
  ctx.fill();
}

/**
 * A tank: two treads and a body rotated with the hull, a dome and a barrel rotated with the turret.
 *
 * @param ctx - Context in world units.
 * @param tank - The tank (living ones only are drawn by {@link drawWorld}).
 */
export function drawTank(ctx: CanvasRenderingContext2D, tank: Tank): void {
  const color = KIND_COLORS[tank.kind];
  ctx.save();
  ctx.translate(tank.x, tank.y);
  ctx.rotate(tank.hull);
  ctx.fillStyle = shade(color, 0.35);
  ctx.fillRect(-15, -14, 30, 7);
  ctx.fillRect(-15, 7, 30, 7);
  ctx.fillStyle = shade(color, 0.8);
  ctx.fillRect(-12, -9, 24, 18);
  ctx.restore();
  ctx.save();
  ctx.translate(tank.x, tank.y);
  ctx.rotate(tank.turret);
  ctx.fillStyle = shade(color, 0.55);
  ctx.fillRect(0, -3, 21, 6);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(0, 0, 7.5, 0, FULL);
  ctx.fill();
  ctx.restore();
}

/**
 * The whole scene: floor, scorch marks, tiles, mines, tanks, bullets, then particles and rings.
 *
 * @param ctx - Context already transformed to world units.
 * @param world - The world.
 * @param effects - Live effects.
 */
export function drawWorld(ctx: CanvasRenderingContext2D, world: World, effects: Effects): void {
  drawFloor(ctx, world);
  ctx.fillStyle = PALETTE.scorch;
  for (const scorch of effects.scorches) {
    ctx.beginPath();
    ctx.arc(scorch.x, scorch.y, scorch.radius, 0, FULL);
    ctx.fill();
  }
  drawTiles(ctx, world);
  for (const mine of world.mines) {
    drawMine(ctx, world, mine);
  }
  for (const tank of world.tanks) {
    if (tank.alive) {
      drawTank(ctx, tank);
    }
  }
  for (const bullet of world.bullets) {
    drawBullet(ctx, world, bullet);
  }
  for (const ring of effects.rings) {
    const progress = 1 - ring.life / ring.maxLife;
    ctx.globalAlpha = 1 - progress;
    ctx.strokeStyle = ring.color;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(ring.x, ring.y, ring.radius * (0.3 + 0.7 * progress), 0, FULL);
    ctx.stroke();
  }
  for (const particle of effects.particles) {
    ctx.globalAlpha = particle.life / particle.maxLife;
    ctx.fillStyle = particle.color;
    ctx.fillRect(
      particle.x - particle.size / 2,
      particle.y - particle.size / 2,
      particle.size,
      particle.size,
    );
  }
  ctx.globalAlpha = 1;
}
