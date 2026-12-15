import { describe, expect, it } from 'vitest';

import {
  BULLET_RADIUS,
  DT,
  isTankKind,
  MINE_ARM_TICKS,
  MINE_FUSE_TICKS,
  TANK_KINDS,
  TANK_RADIUS,
  TANK_SPECS,
  TICK_RATE,
  TILE_SIZE,
} from '../../src/engine/specs.ts';

describe('specs', () => {
  it('defines a fixed 60 Hz step', () => {
    expect(TICK_RATE).toBe(60);
    expect(DT).toBe(1 / 60);
  });

  it('keeps every chassis inside the physics assumptions', () => {
    for (const kind of TANK_KINDS) {
      const spec = TANK_SPECS[kind];
      // A bullet moves less than a tank radius per tick: no tunnelling through tanks or walls.
      expect(spec.bulletSpeed * DT).toBeLessThan(TANK_RADIUS);
      expect(spec.speed * DT).toBeLessThan(BULLET_RADIUS);
      expect(spec.maxBullets).toBeGreaterThanOrEqual(1);
      expect(spec.fireCooldown).toBeGreaterThan(0);
    }
    expect(TANK_RADIUS * 2).toBeLessThan(TILE_SIZE);
    expect(MINE_ARM_TICKS).toBeLessThan(MINE_FUSE_TICKS);
  });

  it('gives the player and the evolved chassis mines, and the sentry no wheels', () => {
    expect(TANK_SPECS.player.maxMines).toBeGreaterThan(0);
    expect(TANK_SPECS.neuro.maxMines).toBeGreaterThan(0);
    expect(TANK_SPECS.sentry.speed).toBe(0);
  });

  it('recognises chassis names', () => {
    expect(isTankKind('warden')).toBe(true);
    expect(isTankKind('tank')).toBe(false);
    expect(isTankKind(3)).toBe(false);
  });
});
