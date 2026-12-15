import { describe, expect, it } from 'vitest';

import { TANK_KINDS } from '../../src/engine/specs.ts';
import {
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  font,
  KIND_COLORS,
  KIND_LABELS,
  PALETTE,
} from '../../src/game/theme.ts';

describe('theme', () => {
  it('fits a 24 × 16 tile arena exactly', () => {
    expect([CANVAS_WIDTH / 40, CANVAS_HEIGHT / 40]).toEqual([24, 16]);
  });

  it('gives every chassis its own colour and label', () => {
    const colors = TANK_KINDS.map((kind) => KIND_COLORS[kind]);
    expect(new Set(colors).size).toBe(TANK_KINDS.length);
    for (const color of colors) {
      expect(color).toMatch(/^#[0-9a-f]{6}$/);
    }
    expect(TANK_KINDS.map((kind) => KIND_LABELS[kind])).toContain('Warden');
  });

  it('keeps the player amber and the walls cyan', () => {
    expect(KIND_COLORS.player).toBe('#ffb347');
    expect(PALETTE.wall).toBe('#2ee6d6');
  });

  it('builds font strings', () => {
    expect(font(16)).toBe('16px system-ui, sans-serif');
    expect(font(20, true)).toBe('bold 20px system-ui, sans-serif');
  });
});
