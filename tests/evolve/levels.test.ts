import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

import { distanceAt, flowField, tileOf, UNREACHABLE } from '../../src/ai/navigation.ts';
import { createWorld } from '../../src/engine/world.ts';
import { isTeamLevel, loadLevels, SPLITS } from '../../src/evolve/levels.ts';

/** Scratch folder for broken level sets (data stays on the repo drive). */
const SCRATCH = join('.cache', 'tests');
mkdirSync(SCRATCH, { recursive: true });
const temp = mkdtempSync(join(SCRATCH, 'levels-'));

afterAll(() => {
  rmSync(temp, { recursive: true, force: true });
});

describe('loadLevels', () => {
  it('loads the three splits in file order, with no level in two of them', () => {
    const sets = SPLITS.map((split) => loadLevels('.', split));
    expect(sets.map((levels) => levels.length)).toEqual([24, 8, 9]);
    const ids = sets.flat().map((level) => level.id);
    expect(new Set(ids).size).toBe(ids.length);
    sets.forEach((levels, k) => {
      expect(levels.every((level) => level.id.startsWith(`${SPLITS[k] as string}-`))).toBe(true);
      const sorted = [...levels].map((level) => level.id).sort();
      expect(levels.map((level) => level.id)).toEqual(sorted);
      // Every split has duels and team levels.
      expect(levels.some(isTeamLevel)).toBe(true);
      expect(levels.some((level) => !isTeamLevel(level))).toBe(true);
    });
  });

  it('gives every arena reachable spawns and point-symmetric obstacles', () => {
    for (const split of SPLITS) {
      for (const level of loadLevels('.', split)) {
        const world = createWorld(level, { seed: 1, enemyKind: 'neuro' });
        const goal = tileOf(level.playerSpawn);
        const field = flowField(world, goal.col, goal.row);
        for (const spawn of level.enemySpawns) {
          const at = tileOf(spawn);
          expect(distanceAt(field, at.col, at.row), level.id).not.toBe(UNREACHABLE);
        }
        const raw = JSON.parse(readFileSync(join('levels', split, `${level.id}.json`), 'utf8')) as {
          tiles: string[];
        };
        const plain = raw.tiles.map((row) => row.replace(/[PE]/g, '.'));
        const flipped = [...plain].reverse().map((row) => Array.from(row).reverse().join(''));
        expect(flipped, level.id).toEqual(plain);
      }
    }
  });

  it('names the broken file, and refuses an empty folder', () => {
    const empty = join(temp, 'empty');
    mkdirSync(join(empty, 'levels', 'train'), { recursive: true });
    writeFileSync(join(empty, 'levels', 'train', 'notes.txt'), 'not a level');
    expect(() => loadLevels(empty, 'train')).toThrow(/no levels/);

    const broken = join(temp, 'broken');
    mkdirSync(join(broken, 'levels', 'test'), { recursive: true });
    writeFileSync(join(broken, 'levels', 'test', 'bad.json'), '{"id": "x"}');
    expect(() => loadLevels(broken, 'test')).toThrow(/bad\.json/);
    writeFileSync(join(broken, 'levels', 'test', 'bad.json'), '{oops');
    expect(() => loadLevels(broken, 'test')).toThrow(/bad\.json/);
  });
});
