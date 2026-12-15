import { describe, expect, it } from 'vitest';

import { DEMO_ENEMIES, DEMO_PILOT, parseDemo } from '../../src/game/demo.ts';

describe('parseDemo', () => {
  it('is off without a demo parameter', () => {
    expect(parseDemo('', 12)).toBeNull();
    expect(parseDemo('?enemies=easy&capture', 12)).toBeNull();
  });

  it('defaults to level 1 against the Hard networks, real time', () => {
    expect(parseDemo('?demo', 12)).toEqual({ level: 0, opponents: 'hard', capture: false });
    expect([DEMO_PILOT, DEMO_ENEMIES]).toEqual(['warden', 'hard']);
  });

  it('reads the level, the enemies and the capture flag', () => {
    expect(parseDemo('?demo=7&enemies=easy&capture', 12)).toEqual({
      level: 6,
      opponents: 'easy',
      capture: true,
    });
    expect(parseDemo('?demo=12&enemies=rules', 12)?.opponents).toBe('rules');
    expect(parseDemo('?demo=12', 12)?.level).toBe(11);
  });

  it('falls back to the defaults on bad values', () => {
    for (const level of ['0', '13', '2.5', 'abc', '-1']) {
      expect(parseDemo(`?demo=${level}&enemies=godlike`, 12)).toEqual({
        level: 0,
        opponents: 'hard',
        capture: false,
      });
    }
  });
});
