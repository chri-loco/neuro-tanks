import { describe, expect, it } from 'vitest';

import type { GameEvent } from '../../src/engine/types.ts';
import { Effects } from '../../src/game/effects.ts';
import { makeWorld } from '../engine/fixtures.ts';

/** One event of every type. */
const EVENTS: GameEvent[] = [
  { type: 'fire', tank: 0, bullet: 1, x: 10, y: 10 },
  { type: 'bounce', bullet: 1, x: 20, y: 20 },
  { type: 'bullet-expired', bullet: 1, x: 30, y: 30 },
  { type: 'bullet-clash', a: 1, b: 2, x: 40, y: 40 },
  { type: 'mine-placed', tank: 0, mine: 3, x: 50, y: 50 },
  { type: 'mine-exploded', mine: 3, x: 60, y: 60 },
  { type: 'crate-destroyed', col: 2, row: 3 },
  {
    type: 'kill',
    killer: 1,
    victim: 0,
    cause: 'bullet',
    friendly: false,
    self: false,
    x: 70,
    y: 70,
  },
];

describe('Effects', () => {
  it('turns every kind of event into the right decoration', () => {
    const effects = new Effects(4);
    effects.ingest(makeWorld(), EVENTS);
    // Rings: fire, clash, blast, kill. Scorches: blast, kill.
    expect(effects.rings).toHaveLength(4);
    expect(effects.scorches.map((s) => [s.x, s.y])).toEqual([
      [60, 60],
      [70, 70],
    ]);
    // Particles: bounce 3, expired 4, clash 8, blast 24, crate 10, kill 18.
    expect(effects.particles).toHaveLength(67);
    expect(effects.particles.some((p) => p.x === 100 && p.y === 140)).toBe(true);
  });

  it('ages and expires particles and rings, but keeps scorch marks', () => {
    const effects = new Effects();
    effects.ingest(makeWorld(), EVENTS);
    const before = effects.particles[0];
    effects.update();
    expect(effects.particles[0]?.life).toBe((before?.maxLife ?? 0) - 1);
    for (let i = 0; i < 40; i++) {
      effects.update();
    }
    expect(effects.particles).toEqual([]);
    expect(effects.rings).toEqual([]);
    expect(effects.scorches).toHaveLength(2);
    effects.clear();
    expect(effects.scorches).toEqual([]);
  });

  it('looks the same for the same seed', () => {
    const a = new Effects(9);
    const b = new Effects(9);
    a.ingest(makeWorld(), EVENTS);
    b.ingest(makeWorld(), EVENTS);
    expect(a.particles).toEqual(b.particles);
  });
});
