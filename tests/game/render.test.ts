import { describe, expect, it } from 'vitest';

import { MINE_ARM_TICKS, MINE_FUSE_TICKS } from '../../src/engine/specs.ts';
import type { Mine } from '../../src/engine/types.ts';
import { Effects } from '../../src/game/effects.ts';
import { drawTank, drawWorld, shade } from '../../src/game/render.ts';
import { KIND_COLORS, PALETTE } from '../../src/game/theme.ts';
import { makeWorld, MIXED, tank } from '../engine/fixtures.ts';
import { fakeContext } from './fake-canvas.ts';

/**
 * A mine of tank 0 at a given age.
 *
 * @param id - Mine id.
 * @param age - Ticks since placement.
 * @returns The mine.
 */
function mine(id: number, age: number): Mine {
  return { id, owner: 0, team: 0, x: 100, y: 100, age, alive: true };
}

describe('shade', () => {
  it('scales each channel', () => {
    expect(shade('#ff8000', 0.5)).toBe('rgb(128, 64, 0)');
    expect(shade('#ffffff', 1)).toBe('rgb(255, 255, 255)');
  });
});

describe('drawTank', () => {
  it('draws the hull and the turret in their own rotations', () => {
    const world = makeWorld();
    const player = tank(world, 0);
    player.hull = 0.5;
    player.turret = -1;
    const rec = fakeContext();
    drawTank(rec.ctx, player);
    expect(rec.calls.filter((c) => c.name === 'rotate').map((c) => c.args[0])).toEqual([0.5, -1]);
    expect(rec.values('fillStyle')).toContain(KIND_COLORS.player);
  });
});

describe('drawWorld', () => {
  it('draws every tile type, living tanks, bullets, mines and effects', () => {
    const world = makeWorld(MIXED);
    tank(world, 2).alive = false;
    world.bullets.push({
      id: 50,
      owner: 1,
      team: 1,
      x: 200,
      y: 200,
      prevX: 196,
      prevY: 200,
      vx: 4,
      vy: 0,
      bounces: 0,
      maxBounces: 1,
      alive: true,
    });
    const effects = new Effects();
    effects.ingest(world, [
      { type: 'mine-exploded', mine: 1, x: 300, y: 200 },
      { type: 'bullet-clash', a: 1, b: 2, x: 100, y: 100 },
    ]);
    const rec = fakeContext();
    drawWorld(rec.ctx, world, effects);
    const fills = rec.values('fillStyle');
    expect(fills[0]).toBe(PALETTE.floor);
    for (const color of [PALETTE.wallFill, PALETTE.ditch, PALETTE.crate, PALETTE.scorch]) {
      expect(fills).toContain(color);
    }
    expect(rec.values('strokeStyle')).toContain(PALETTE.wall);
    // Two living tanks, two rotations each.
    expect(rec.count('rotate')).toBe(4);
    expect(rec.values('strokeStyle')).toContain(KIND_COLORS[tank(world, 1).kind]);
    expect(rec.values('globalAlpha').at(-1)).toBe(1);
  });

  it('blinks a mine: steady while arming, red when armed, faster near the end of the fuse', () => {
    const world = makeWorld();
    const lights = (age: number): unknown[] => {
      world.mines = [mine(1, age)];
      const rec = fakeContext();
      drawWorld(rec.ctx, world, new Effects());
      return rec.values('fillStyle').filter((c) => c === PALETTE.mineLight || c === PALETTE.muted);
    };
    expect(lights(0)).toEqual([PALETTE.muted]);
    expect(lights(MINE_ARM_TICKS)).toEqual([PALETTE.mineLight]);
    expect(lights(MINE_ARM_TICKS + 15)).toEqual([]);
    // Last two seconds: an 8-tick period, on for 4 ticks, off for 4.
    expect(lights(MINE_FUSE_TICKS - 96)).toEqual([PALETTE.mineLight]);
    expect(lights(MINE_FUSE_TICKS - 100)).toEqual([]);
  });
});
