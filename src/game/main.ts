/**
 * Browser entry point. M0 placeholder: draws the title screen of the arena on the canvas.
 *
 * @remarks
 * `index.html` calls {@link boot} with the page's `document`; the module itself has no side
 * effects, so it can be imported by tests.
 *
 * @packageDocumentation
 */

/** Logical canvas width in pixels; CSS scales the canvas to the window. */
export const CANVAS_WIDTH = 960;
/** Logical canvas height in pixels. */
export const CANVAS_HEIGHT = 640;
/** Side of one arena tile in pixels (24 × 16 tiles). */
export const TILE = 40;

/** neuro-tanks' own palette: a dark circuit-board floor, cyan walls, an amber player. */
export const PALETTE = {
  floor: '#0b1324',
  grid: '#15274a',
  wall: '#2ee6d6',
  player: '#ffb347',
  text: '#e6f1ff',
  muted: '#7d8fb3',
} as const;

/**
 * Draw the placeholder title screen: floor, tile grid, a wall frame, title and subtitle.
 *
 * @param ctx - 2D context of a {@link CANVAS_WIDTH} × {@link CANVAS_HEIGHT} canvas.
 */
export function drawPlaceholder(ctx: CanvasRenderingContext2D): void {
  ctx.fillStyle = PALETTE.floor;
  ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

  ctx.strokeStyle = PALETTE.grid;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = TILE; x < CANVAS_WIDTH; x += TILE) {
    ctx.moveTo(x + 0.5, 0);
    ctx.lineTo(x + 0.5, CANVAS_HEIGHT);
  }
  for (let y = TILE; y < CANVAS_HEIGHT; y += TILE) {
    ctx.moveTo(0, y + 0.5);
    ctx.lineTo(CANVAS_WIDTH, y + 0.5);
  }
  ctx.stroke();

  ctx.strokeStyle = PALETTE.wall;
  ctx.lineWidth = 4;
  ctx.strokeRect(TILE / 2, TILE / 2, CANVAS_WIDTH - TILE, CANVAS_HEIGHT - TILE);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = PALETTE.player;
  ctx.font = 'bold 64px system-ui, sans-serif';
  ctx.fillText('NEURO TANKS', CANVAS_WIDTH / 2, CANVAS_HEIGHT / 2 - 24);
  ctx.fillStyle = PALETTE.muted;
  ctx.font = '20px system-ui, sans-serif';
  ctx.fillText(
    'Enemies evolved by a genetic algorithm. Arena under construction.',
    CANVAS_WIDTH / 2,
    CANVAS_HEIGHT / 2 + 36,
  );
}

/**
 * Find the game canvas, size it and draw the placeholder.
 *
 * @param doc - The page document.
 * @returns `true` if the screen was drawn; `false` if the canvas or its 2D context is missing.
 */
export function boot(doc: Document): boolean {
  const canvas = doc.querySelector<HTMLCanvasElement>('canvas#game');
  if (canvas === null) {
    return false;
  }
  canvas.width = CANVAS_WIDTH;
  canvas.height = CANVAS_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (ctx === null) {
    return false;
  }
  drawPlaceholder(ctx);
  return true;
}
