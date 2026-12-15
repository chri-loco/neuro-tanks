import { describe, expect, it } from 'vitest';

import { CAMPAIGN } from '../../src/game/campaign.ts';
import { drawMenu, INITIAL_MENU, MENU_ENTRIES, updateMenu } from '../../src/game/menu.ts';
import { fakeContext } from './fake-canvas.ts';

describe('updateMenu', () => {
  it('moves the highlight up and down, wrapping around', () => {
    expect(MENU_ENTRIES).toEqual(['campaign', 'level']);
    const down = updateMenu(INITIAL_MENU, 'down', 12);
    expect(down).toEqual({ state: { selected: 1, level: 0 }, start: null });
    expect(updateMenu(down.state, 'down', 12).state.selected).toBe(0);
    expect(updateMenu(INITIAL_MENU, 'up', 12).state.selected).toBe(1);
  });

  it('changes the level only on the level entry, wrapping around', () => {
    expect(updateMenu(INITIAL_MENU, 'right', 12).state).toBe(INITIAL_MENU);
    const onLevel = { selected: 1, level: 0 };
    expect(updateMenu(onLevel, 'left', 12).state.level).toBe(11);
    expect(updateMenu({ selected: 1, level: 11 }, 'right', 12).state.level).toBe(0);
  });

  it('starts the campaign at level 1, or at the chosen level', () => {
    expect(updateMenu({ selected: 0, level: 5 }, 'confirm', 12).start).toBe(0);
    expect(updateMenu({ selected: 1, level: 5 }, 'confirm', 12).start).toBe(5);
  });

  it('ignores pause and quit', () => {
    expect(updateMenu(INITIAL_MENU, 'pause', 12)).toEqual({ state: INITIAL_MENU, start: null });
    expect(updateMenu(INITIAL_MENU, 'quit', 12)).toEqual({ state: INITIAL_MENU, start: null });
  });
});

describe('drawMenu', () => {
  it('shows the title, the entries with the highlight, and the controls', () => {
    const first = fakeContext();
    drawMenu(first.ctx, INITIAL_MENU, CAMPAIGN);
    const texts = first.texts();
    expect(texts[0]).toBe('NEURO TANKS');
    expect(texts).toContain('▶  Start campaign');
    expect(texts).toContain('Level 1: Boot Sequence');
    const second = fakeContext();
    drawMenu(second.ctx, { selected: 1, level: 2 }, CAMPAIGN);
    expect(second.texts()).toContain('Start campaign');
    expect(second.texts()).toContain('◀  Level 3: Patrol Route  ▶');
  });
});
