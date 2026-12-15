import { describe, expect, it } from 'vitest';

import { hashWorld, StateHasher } from '../../src/engine/hash.ts';
import { step } from '../../src/engine/world.ts';
import { act, MIXED, makeWorld, place } from './fixtures.ts';

describe('StateHasher', () => {
  it('is deterministic and gives 16 hex characters', () => {
    const a = new StateHasher().number(1.5).text('neuro').digest();
    const b = new StateHasher().number(1.5).text('neuro').digest();
    expect(a).toBe(b);
    expect(a).toMatch(/^[0-9a-f]{16}$/);
  });

  it('separates values that differ in a single bit or in order', () => {
    const base = new StateHasher().number(0.1).digest();
    expect(new StateHasher().number(0.1 + Number.EPSILON / 8).digest()).not.toBe(base);
    expect(new StateHasher().number(1).number(2).digest()).not.toBe(
      new StateHasher().number(2).number(1).digest(),
    );
    expect(new StateHasher().text('ab').digest()).not.toBe(new StateHasher().text('ba').digest());
  });

  it('pins the empty digest', () => {
    expect(new StateHasher().digest()).toBe('811c9dc5050c5d1f');
  });
});

describe('hashWorld', () => {
  it('is equal for equal worlds and changes with any state change', () => {
    const a = makeWorld(MIXED, { seed: 4 });
    const b = makeWorld(MIXED, { seed: 4 });
    expect(hashWorld(a)).toBe(hashWorld(b));
    const moved = makeWorld(MIXED, { seed: 4 });
    place(
      moved,
      0,
      (moved.tanks[0]?.x ?? 0) + 1e-9,
      moved.tanks[0]?.y ?? 0,
      moved.tanks[0]?.turret,
    );
    expect(hashWorld(moved)).not.toBe(hashWorld(a));
  });

  it('covers bullets, mines, deaths and tiles', () => {
    const world = makeWorld(MIXED, { seed: 4 });
    const seen = new Set([hashWorld(world)]);
    step(world, [act({ fire: true, mine: true })]);
    seen.add(hashWorld(world));
    world.tiles[1 * 16 + 1] = 3;
    seen.add(hashWorld(world));
    const t = world.tanks[1];
    if (t !== undefined) {
      t.alive = false;
      t.stats.diedAt = 1;
      t.stats.killedBy = 0;
    }
    seen.add(hashWorld(world));
    expect(seen.size).toBe(4);
  });
});
