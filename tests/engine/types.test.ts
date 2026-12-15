import { describe, expect, it } from 'vitest';

import { ENEMY_TEAM, IDLE, PLAYER_TEAM } from '../../src/engine/types.ts';

describe('types', () => {
  it('has two distinct teams', () => {
    expect(PLAYER_TEAM).not.toBe(ENEMY_TEAM);
  });

  it('defines a frozen idle action', () => {
    expect(IDLE).toEqual({ moveX: 0, moveY: 0, turret: 0, fire: false, mine: false });
    expect(Object.isFrozen(IDLE)).toBe(true);
  });
});
