import { describe, expect, it } from 'vitest';

import { LevelError, parseLevel, Tile, tileCenter } from '../../src/engine/level.ts';
import { MIXED, OPEN } from './fixtures.ts';

/** A valid level object to break one field at a time. */
const VALID = { id: 'ok', name: 'Open', tiles: OPEN, enemies: ['rover'] };

describe('parseLevel', () => {
  it('builds the grid and the spawns', () => {
    const level = parseLevel(VALID);
    expect([level.id, level.name, level.width, level.height]).toEqual(['ok', 'Open', 12, 8]);
    expect(level.playerSpawn).toEqual({ x: 100, y: 100 });
    expect(level.enemySpawns).toEqual([{ x: 380, y: 100, kind: 'rover' }]);
    expect(level.tiles[0]).toBe(Tile.Wall);
    expect(level.tiles[2 * 12 + 2]).toBe(Tile.Floor);
  });

  it('reads ditches and crates, enemies in reading order', () => {
    const level = parseLevel({
      id: 'm',
      name: 'Mixed',
      tiles: MIXED,
      enemies: ['lancer', 'warden'],
    });
    expect(level.tiles[5 * 16 + 1]).toBe(Tile.Ditch);
    expect(level.tiles[3 * 16 + 3]).toBe(Tile.Crate);
    expect(level.enemySpawns.map((s) => s.kind)).toEqual(['lancer', 'warden']);
    expect(level.enemySpawns[0]).toMatchObject({ x: 460, y: 100 });
  });

  it.each([
    ['not an object', null, 'not an object'],
    ['a number', 3, 'not an object'],
    ['missing id', { ...VALID, id: '' }, '"id"'],
    ['missing name', { ...VALID, name: '' }, '"name"'],
    ['tiles not strings', { ...VALID, tiles: [1, 2, 3] }, '"tiles"'],
    ['tiles not an array', { ...VALID, tiles: 'x' }, '"tiles"'],
    ['enemies not an array', { ...VALID, enemies: 'rover' }, '"enemies"'],
    ['unknown enemy', { ...VALID, enemies: ['tank'] }, '"enemies"'],
    ['player as enemy', { ...VALID, enemies: ['player'] }, '"enemies"'],
    ['empty grid', { ...VALID, tiles: [] }, 'tiles per side'],
    ['grid too small', { ...VALID, tiles: ['###', '###'] }, 'tiles per side'],
    [
      'grid too large',
      { ...VALID, tiles: Array.from({ length: 4 }, () => '#'.repeat(65)) },
      'tiles per side',
    ],
    [
      'ragged rows',
      { ...VALID, tiles: [...OPEN.slice(0, 3), '#..#', ...OPEN.slice(4)] },
      'row 3 has 4',
    ],
    [
      'unknown tile',
      { ...VALID, tiles: OPEN.map((r, i) => (i === 3 ? '#....?.....#' : r)) },
      'unknown tile "?"',
    ],
    [
      'open border',
      { ...VALID, tiles: OPEN.map((r, i) => (i === 3 ? '...........#' : r)) },
      'must be a wall',
    ],
    ['no player', { ...VALID, tiles: OPEN.map((r) => r.replace('P', '.')) }, 'exactly one P'],
    [
      'two players',
      { ...VALID, tiles: OPEN.map((r, i) => (i === 4 ? '#.P........#' : r)) },
      'found 2',
    ],
    ['E count mismatch', { ...VALID, enemies: ['rover', 'rover'] }, '1 E spawns'],
    [
      'no enemies',
      { ...VALID, tiles: OPEN.map((r) => r.replace('E', '.')), enemies: [] },
      'at least one',
    ],
  ])('rejects %s', (_name, data, message) => {
    expect(() => parseLevel(data)).toThrow(LevelError);
    expect(() => parseLevel(data)).toThrow(message);
  });

  it('names the level in errors when the id is known', () => {
    expect(() => parseLevel({ ...VALID, name: 7 })).toThrow('level ok: ');
  });
});

describe('tileCenter', () => {
  it('returns the centre of a tile in world units', () => {
    expect(tileCenter(0, 0)).toEqual({ x: 20, y: 20 });
    expect(tileCenter(3, 2)).toEqual({ x: 140, y: 100 });
  });
});
