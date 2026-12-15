/**
 * Replays and the determinism contract: same seed + same inputs → same final state hash, on
 * every OS and JS engine. The golden values below are checked on Windows (local) and Linux (CI).
 */
import { describe, expect, it } from 'vitest';

import { runMatch } from '../../src/engine/match.ts';
import type { Controller } from '../../src/engine/match.ts';
import {
  createReplay,
  decodeTick,
  encodeTick,
  playReplay,
  REPLAY_FORMAT,
  verifyReplay,
} from '../../src/engine/replay.ts';
import type { Replay } from '../../src/engine/replay.ts';
import { Rng } from '../../src/engine/rng.ts';
import { createWorld } from '../../src/engine/world.ts';
import type { WorldOptions } from '../../src/engine/world.ts';
import { act, MIXED, makeLevel } from './fixtures.ts';

const LEVEL = makeLevel(MIXED, ['warden', 'lancer'], 'mixed');
const MAX_TICKS = 1500;

/**
 * Random drivers: each tank holds a random action for 10–30 ticks, drawn from a test RNG.
 *
 * @param seed - Seed of the drivers.
 * @returns One controller per tank.
 */
function randomDrivers(seed: number): Controller[] {
  const rng = new Rng(seed);
  return [0, 1, 2].map(() => {
    let held = act({});
    let until = 0;
    return (world) => {
      if (world.tick >= until) {
        held = act({
          moveX: rng.nextRange(-1, 1),
          moveY: rng.nextRange(-1, 1),
          turret: rng.nextRange(-1, 1),
          fire: rng.nextFloat() < 0.5,
          mine: rng.nextFloat() < 0.05,
        });
        until = world.tick + 10 + rng.nextInt(21);
      }
      return held;
    };
  });
}

/**
 * Play a random match and store it.
 *
 * @param options - World options.
 * @param driverSeed - Seed of the random drivers.
 * @returns The replay.
 */
function recorded(options: WorldOptions, driverSeed: number): Replay {
  const result = runMatch(createWorld(LEVEL, options), randomDrivers(driverSeed), {
    maxTicks: MAX_TICKS,
    record: true,
  });
  return createReplay(LEVEL, options, MAX_TICKS, result);
}

describe('encodeTick / decodeTick', () => {
  it('round-trips actions with both flags', () => {
    const actions = [
      act({ moveX: 0.25, moveY: -1, turret: 0.5, fire: true, mine: true }),
      act({ mine: true }),
      act({}),
    ];
    expect(encodeTick(actions)).toEqual([0.25, -1, 0.5, 3, 0, 0, 0, 2, 0, 0, 0, 0]);
    expect(decodeTick(encodeTick(actions))).toEqual(actions);
  });

  it('rejects a tick whose length is not a multiple of four', () => {
    expect(() => decodeTick([1, 2, 3])).toThrow('not a multiple of 4');
  });
});

describe('determinism', () => {
  it('reaches the pinned final state from a seed and random inputs', () => {
    const replay = recorded({ seed: 2026 }, 15);
    expect({ hash: replay.hash, ticks: replay.ticks.length }).toMatchInlineSnapshot(`
      {
        "hash": "4ba76de4983c6438",
        "ticks": 453,
      }
    `);
  });

  it('gives the same hash twice and a different one for another seed', () => {
    expect(recorded({ seed: 5 }, 9).hash).toBe(recorded({ seed: 5 }, 9).hash);
    expect(recorded({ seed: 6 }, 9).hash).not.toBe(recorded({ seed: 5 }, 9).hash);
  });
});

describe('replays', () => {
  it('re-simulate to the same final state, also after a JSON round trip', () => {
    const replay = recorded({ seed: 11 }, 3);
    expect(replay.format).toBe(REPLAY_FORMAT);
    expect(replay.enemyKind).toBeNull();
    expect(verifyReplay(LEVEL, replay)).toBe(true);
    expect(verifyReplay(LEVEL, JSON.parse(JSON.stringify(replay)) as Replay)).toBe(true);
  });

  it('keep chassis overrides', () => {
    const replay = recorded({ seed: 12, playerKind: 'warden', enemyKind: 'neuro' }, 4);
    expect([replay.playerKind, replay.enemyKind]).toEqual(['warden', 'neuro']);
    expect(verifyReplay(LEVEL, replay)).toBe(true);
  });

  it('detect a tampered hash or tampered inputs', () => {
    const replay = recorded({ seed: 13 }, 5);
    expect(verifyReplay(LEVEL, { ...replay, hash: '0'.repeat(16) })).toBe(false);
    // Every action of tank 0 replaced: drive east, spin the turret, fire.
    const ticks = replay.ticks.map((tick) => [1, 0, 1, 1, ...tick.slice(4)]);
    expect(verifyReplay(LEVEL, { ...replay, ticks })).toBe(false);
  });

  it('idle past the end of the recording', () => {
    const replay: Replay = { ...recorded({ seed: 14 }, 6), ticks: [], maxTicks: 10 };
    expect(playReplay(LEVEL, replay)).toMatchObject({ end: 'timeout', ticks: 10 });
  });

  it('refuse an unrecorded match and a different level', () => {
    const result = runMatch(createWorld(LEVEL, { seed: 1 }), [], { maxTicks: 5 });
    expect(() => createReplay(LEVEL, { seed: 1 }, 5, result)).toThrow('record: true');
    const other = makeLevel(MIXED, ['warden', 'lancer'], 'other');
    expect(() => playReplay(other, recorded({ seed: 1 }, 1))).toThrow('for level mixed');
  });
});
