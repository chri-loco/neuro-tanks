import { describe, expect, it } from 'vitest';

import { CAMPAIGN } from '../../src/game/campaign.ts';
import { drawMenu, INITIAL_MENU, MENU_ENTRIES, updateMenu } from '../../src/game/menu.ts';
import { fakeContext } from './fake-canvas.ts';

describe('updateMenu', () => {
  it('moves the highlight up and down, wrapping around', () => {
    expect(MENU_ENTRIES).toEqual(['campaign', 'level', 'enemies']);
    const down = updateMenu(INITIAL_MENU, 'down', 12);
    expect(down).toEqual({ state: { selected: 1, level: 0, opponents: 0 }, start: null });
    expect(updateMenu({ ...INITIAL_MENU, selected: 2 }, 'down', 12).state.selected).toBe(0);
    expect(updateMenu(INITIAL_MENU, 'up', 12).state.selected).toBe(2);
  });

  it('changes the level only on the level entry, wrapping around', () => {
    expect(updateMenu(INITIAL_MENU, 'right', 12).state).toBe(INITIAL_MENU);
    const onLevel = { ...INITIAL_MENU, selected: 1 };
    expect(updateMenu(onLevel, 'left', 12).state.level).toBe(11);
    expect(updateMenu({ ...onLevel, level: 11 }, 'right', 12).state.level).toBe(0);
    expect(updateMenu(onLevel, 'right', 12).state.opponents).toBe(0);
  });

  it('cycles the enemy mode on the enemies entry, wrapping around', () => {
    const onEnemies = { ...INITIAL_MENU, selected: 2 };
    expect(updateMenu(onEnemies, 'right', 12).state).toEqual({ ...onEnemies, opponents: 1 });
    expect(updateMenu(onEnemies, 'left', 12).state.opponents).toBe(3);
    expect(updateMenu({ ...onEnemies, opponents: 3 }, 'right', 12).state.opponents).toBe(0);
  });

  it('starts the campaign at level 1, or at the chosen level', () => {
    expect(updateMenu({ ...INITIAL_MENU, level: 5 }, 'confirm', 12).start).toBe(0);
    expect(updateMenu({ ...INITIAL_MENU, selected: 1, level: 5 }, 'confirm', 12).start).toBe(5);
    expect(updateMenu({ ...INITIAL_MENU, selected: 2, level: 5 }, 'confirm', 12).start).toBe(0);
  });

  it('ignores pause, quit and mute', () => {
    expect(updateMenu(INITIAL_MENU, 'mute', 12)).toEqual({ state: INITIAL_MENU, start: null });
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
    expect(texts).toContain('Enemies: Rule bots');
    const second = fakeContext();
    drawMenu(second.ctx, { selected: 1, level: 2, opponents: 0 }, CAMPAIGN);
    expect(second.texts()).toContain('Start campaign');
    expect(second.texts()).toContain('◀  Level 3: Patrol Route  ▶');
    const third = fakeContext();
    drawMenu(third.ctx, { selected: 2, level: 0, opponents: 3 }, CAMPAIGN);
    expect(third.texts()).toContain('◀  Enemies: Neural · Hard  ▶');
  });
});
