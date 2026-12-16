/**
 * Heads-up display and overlay panels, drawn in canvas pixels over the arena.
 *
 * @remarks
 * The HUD shows the level, the enemies left, the lives, the mines in hand and whether the gun is
 * loaded. Overlays are centred panels with a title and lines of text (briefing, pause, level
 * cleared, defeat, end of the game).
 *
 * @packageDocumentation
 */

import { minesOnField } from '../engine/mines.ts';
import { bulletsInFlight } from '../engine/projectiles.ts';
import { ENEMY_TEAM } from '../engine/types.ts';
import type { Tank, World } from '../engine/types.ts';
import { CANVAS_HEIGHT, CANVAS_WIDTH, font, KIND_COLORS, PALETTE } from './theme.ts';

/** What the HUD shows besides the world itself. */
export interface HudInfo {
  /** 1-based level number. */
  readonly level: number;
  /** Number of levels. */
  readonly levels: number;
  /** Level name. */
  readonly name: string;
  /** Lives left, the current one included. */
  readonly lives: number;
  /** Whether a rule bot drives the player's tank (the demo); the controls hint says so. */
  readonly demo?: boolean;
  /** Whether the sound is off; the controls hint offers M to switch it. */
  readonly muted?: boolean;
}

/** A line of overlay text and its colour. */
export interface OverlayLine {
  /** The text. */
  readonly text: string;
  /** Its colour (default: muted). */
  readonly color?: string;
}

/**
 * Draw the HUD strips at the top and bottom of the canvas.
 *
 * @param ctx - Context with the identity transform.
 * @param world - The world (tank 0 is the human).
 * @param info - Level and lives.
 */
export function drawHud(ctx: CanvasRenderingContext2D, world: World, info: HudInfo): void {
  const enemies = world.tanks.filter((tank) => tank.team === ENEMY_TEAM);
  const left = enemies.filter((tank) => tank.alive).length;
  ctx.fillStyle = PALETTE.panel;
  ctx.fillRect(0, 0, CANVAS_WIDTH, 28);
  ctx.fillRect(0, CANVAS_HEIGHT - 28, CANVAS_WIDTH, 28);
  ctx.textBaseline = 'middle';
  ctx.font = font(16, true);
  ctx.textAlign = 'left';
  ctx.fillStyle = PALETTE.text;
  ctx.fillText(`LEVEL ${info.level}/${info.levels} · ${info.name}`, 12, 14);
  ctx.textAlign = 'right';
  ctx.fillStyle = left > 0 ? PALETTE.danger : PALETTE.accent;
  ctx.fillText(`ENEMIES ${left}/${enemies.length}`, CANVAS_WIDTH - 12, 14);

  // Tank 0 is always the human's.
  const player = world.tanks[0] as Tank;
  const y = CANVAS_HEIGHT - 14;
  ctx.textAlign = 'left';
  ctx.font = font(14, true);
  ctx.fillStyle = PALETTE.muted;
  ctx.fillText('LIVES', 12, y);
  ctx.fillStyle = KIND_COLORS.player;
  for (let i = 0; i < info.lives; i++) {
    ctx.fillRect(66 + i * 18, y - 6, 12, 12);
  }
  const mines = player.spec.maxMines - minesOnField(world, player.id);
  ctx.fillStyle = PALETTE.muted;
  ctx.fillText('MINES', 180, y);
  for (let i = 0; i < player.spec.maxMines; i++) {
    ctx.fillStyle = i < mines ? PALETTE.mineLight : PALETTE.grid;
    ctx.beginPath();
    ctx.arc(240 + i * 18, y, 6, 0, Math.PI * 2);
    ctx.fill();
  }
  const ready =
    player.fireCooldown === 0 && bulletsInFlight(world, player.id) < player.spec.maxBullets;
  ctx.fillStyle = PALETTE.muted;
  ctx.fillText('GUN', 320, y);
  ctx.fillStyle = ready ? PALETTE.accent : PALETTE.grid;
  const loaded = 1 - player.fireCooldown / player.spec.fireCooldown;
  ctx.fillRect(360, y - 5, 80 * loaded, 10);
  ctx.textAlign = 'right';
  if (info.demo === true) {
    ctx.fillStyle = PALETTE.accent;
    ctx.fillText('DEMO · a rule bot drives your tank · Q menu, then play', CANVAS_WIDTH - 12, y);
  } else {
    ctx.fillStyle = PALETTE.muted;
    const sound = info.muted === true ? 'M sound on' : 'M mute';
    ctx.fillText(
      `WASD move · mouse aim · click fire · space mine · P pause · ${sound}`,
      CANVAS_WIDTH - 12,
      y,
    );
  }
}

/**
 * Draw a centred panel with a title and lines of text.
 *
 * @param ctx - Context with the identity transform.
 * @param title - Big text.
 * @param titleColor - Its colour.
 * @param lines - Lines under the title.
 */
export function drawOverlay(
  ctx: CanvasRenderingContext2D,
  title: string,
  titleColor: string,
  lines: readonly OverlayLine[],
): void {
  const height = 110 + lines.length * 28;
  const top = (CANVAS_HEIGHT - height) / 2;
  ctx.fillStyle = PALETTE.panel;
  ctx.fillRect(140, top, CANVAS_WIDTH - 280, height);
  ctx.strokeStyle = titleColor;
  ctx.lineWidth = 2;
  ctx.strokeRect(140, top, CANVAS_WIDTH - 280, height);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = titleColor;
  ctx.font = font(40, true);
  ctx.fillText(title, CANVAS_WIDTH / 2, top + 50);
  ctx.font = font(18);
  lines.forEach((line, i) => {
    ctx.fillStyle = line.color ?? PALETTE.muted;
    ctx.fillText(line.text, CANVAS_WIDTH / 2, top + 100 + i * 28);
  });
}
