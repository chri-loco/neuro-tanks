import { describe, expect, it } from 'vitest';

import { rulePolicy } from '../../src/ai/policy.ts';
import {
  crossPlay,
  DIFFICULTIES,
  DIFFICULTY_TARGETS,
  pickDifficulties,
} from '../../src/evolve/difficulty.ts';
import { makeLevel, OPEN } from '../engine/fixtures.ts';

/**
 * A scored candidate.
 *
 * @param generation - Generation.
 * @param score - Validation win rate.
 * @param run - Run name.
 * @returns The candidate.
 */
function candidate(generation: number, score: number, run = 'main-s1') {
  return { run, generation, score };
}

describe('pickDifficulties', () => {
  it('takes the best as Hard and the closest to 40% and 70% of it as Easy and Medium', () => {
    expect(DIFFICULTIES).toEqual(['easy', 'medium', 'hard']);
    expect(DIFFICULTY_TARGETS).toEqual({ easy: 0.4, medium: 0.7, hard: 1 });
    const pool = [
      candidate(10, 0.1),
      candidate(20, 0.21),
      candidate(30, 0.33),
      candidate(40, 0.36),
      candidate(50, 0.5),
      candidate(60, 0.29),
    ];
    const picked = pickDifficulties(pool);
    expect(picked.hard.generation).toBe(50);
    expect(picked.medium.generation).toBe(40); // target 0.35
    expect(picked.easy.generation).toBe(20); // target 0.20
  });

  it('breaks ties by earlier generation and never picks one network twice', () => {
    const picked = pickDifficulties([
      candidate(30, 0.5, 'main-s2'),
      candidate(20, 0.5, 'main-s1'),
      candidate(40, 0.35),
      candidate(10, 0.35),
    ]);
    expect(picked.hard.generation).toBe(20);
    expect(picked.medium.generation).toBe(10);
    expect(picked.easy.generation).toBe(40);
    const same = pickDifficulties([candidate(1, 0.2), candidate(2, 0.2), candidate(3, 0.2)]);
    expect(new Set([same.easy, same.medium, same.hard]).size).toBe(3);
  });

  it('needs three candidates', () => {
    expect(() => pickDifficulties([candidate(1, 0.1), candidate(2, 0.2)])).toThrow(RangeError);
  });
});

describe('crossPlay', () => {
  it('fills both cells of every pair with complementary shares, sides swapped', () => {
    const level = makeLevel(OPEN, ['neuro'], 'duel');
    const result = crossPlay(
      [rulePolicy('idle'), rulePolicy('warden'), rulePolicy('lancer')],
      [level],
      2,
      1,
      1500,
    );
    expect(result.matchesPerPair).toBe(4);
    expect(result.wins[1]?.[0]).toBe(1);
    expect(result.wins[0]?.[1]).toBe(0);
    expect(result.wins[0]?.[0]).toBe(0);
    for (const [i, j] of [
      [0, 1],
      [0, 2],
      [1, 2],
    ] as const) {
      const total =
        (result.wins[i]?.[j] ?? 0) + (result.wins[j]?.[i] ?? 0) + (result.draws[i]?.[j] ?? 0);
      expect(total).toBeCloseTo(1, 12);
      expect(result.draws[i]?.[j]).toBe(result.draws[j]?.[i]);
    }
  });
});
