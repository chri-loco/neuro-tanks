import { describe, expect, it } from 'vitest';

import { drawHud, drawOverlay } from '../../src/game/hud.ts';
import { PALETTE } from '../../src/game/theme.ts';
import { makeWorld, MIXED, tank } from '../engine/fixtures.ts';
import { fakeContext } from './fake-canvas.ts';

describe('drawHud', () => {
  it('shows the level, the enemies left, the lives, the mines and the gun', () => {
    const world = makeWorld(MIXED);
    tank(world, 1).alive = false;
    const rec = fakeContext();
    drawHud(rec.ctx, world, { level: 3, levels: 12, name: 'Patrol Route', lives: 2 });
    const texts = rec.texts();
    expect(texts).toContain('LEVEL 3/12 · Patrol Route');
    expect(texts).toContain('ENEMIES 1/2');
    expect(rec.values('fillStyle')).toContain(PALETTE.danger);
    // Two panels, two life squares, one gun bar.
    expect(rec.count('fillRect')).toBe(5);
    // Two mines in hand, both lit; the gun is loaded.
    expect(rec.values('fillStyle').filter((c) => c === PALETTE.mineLight)).toHaveLength(2);
    expect(rec.values('fillStyle')).toContain(PALETTE.accent);
  });

  it('greys out spent mines and a reloading gun, and turns the counter green when clear', () => {
    const world = makeWorld(MIXED);
    for (const enemy of world.tanks.slice(1)) {
      enemy.alive = false;
    }
    const player = tank(world, 0);
    player.fireCooldown = player.spec.fireCooldown / 2;
    world.mines.push({ id: 1, owner: 0, team: 0, x: 60, y: 60, age: 0, alive: true });
    const rec = fakeContext();
    drawHud(rec.ctx, world, { level: 1, levels: 1, name: 'X', lives: 1 });
    expect(rec.texts()).toContain('ENEMIES 0/2');
    const fills = rec.values('fillStyle');
    expect(fills.filter((c) => c === PALETTE.mineLight)).toHaveLength(1);
    expect(fills.filter((c) => c === PALETTE.grid)).toHaveLength(2);
    const bar = rec.calls.filter((c) => c.name === 'fillRect').at(-1);
    expect(bar?.args[2]).toBe(40);
  });

  it('offers M to mute, or to switch the sound back on', () => {
    const world = makeWorld(MIXED);
    const on = fakeContext();
    drawHud(on.ctx, world, { level: 1, levels: 1, name: 'X', lives: 1 });
    expect(on.texts().at(-1)).toBe(
      'WASD move · mouse aim · click fire · space mine · P pause · M mute',
    );
    const off = fakeContext();
    drawHud(off.ctx, world, { level: 1, levels: 1, name: 'X', lives: 1, muted: true });
    expect(off.texts().at(-1)?.endsWith('M sound on')).toBe(true);
  });

  it('replaces the controls hint with a demo notice when a rule bot drives', () => {
    const world = makeWorld(MIXED);
    const rec = fakeContext();
    drawHud(rec.ctx, world, { level: 1, levels: 1, name: 'X', lives: 1, demo: true });
    const texts = rec.texts();
    expect(texts).toContain('DEMO · a rule bot drives your tank · Q menu, then play');
    expect(texts.some((t) => t.startsWith('WASD'))).toBe(false);
  });
});

describe('drawOverlay', () => {
  it('draws a framed panel with the title and each line', () => {
    const rec = fakeContext();
    drawOverlay(rec.ctx, 'PAUSED', PALETTE.text, [
      { text: 'one' },
      { text: 'two', color: PALETTE.accent },
    ]);
    expect(rec.texts()).toEqual(['PAUSED', 'one', 'two']);
    expect(rec.values('fillStyle')).toEqual([
      PALETTE.panel,
      PALETTE.text,
      PALETTE.muted,
      PALETTE.accent,
    ]);
    expect(rec.count('strokeRect')).toBe(1);
  });
});
