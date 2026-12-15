import { describe, expect, it } from 'vitest';

import { atan2, PI } from '../../src/engine/math.ts';
import { SPAWN_JITTER } from '../../src/engine/specs.ts';
import { ENEMY_TEAM, PLAYER_TEAM } from '../../src/engine/types.ts';
import { createWorld, step } from '../../src/engine/world.ts';
import { act, MIXED, makeLevel, makeWorld, place, tank } from './fixtures.ts';

describe('createWorld', () => {
  it('puts the player side at P and the enemies at E, in reading order', () => {
    const world = makeWorld(MIXED, { seed: 3 }, ['lancer', 'warden']);
    expect(world.tanks.map((t) => [t.id, t.team, t.kind])).toEqual([
      [0, PLAYER_TEAM, 'player'],
      [1, ENEMY_TEAM, 'lancer'],
      [2, ENEMY_TEAM, 'warden'],
    ]);
    expect(world.tick).toBe(0);
    expect([world.bullets, world.mines, world.events, world.nextId]).toEqual([[], [], [], 0]);
  });

  it('overrides chassis on request', () => {
    const world = makeWorld(MIXED, { seed: 3, playerKind: 'warden', enemyKind: 'neuro' });
    expect(world.tanks.map((t) => t.kind)).toEqual(['warden', 'neuro', 'neuro']);
  });

  it('jitters spawns by seed, within bounds, with turrets aimed at the other side', () => {
    const level = makeLevel(MIXED);
    const a = createWorld(level, { seed: 1 });
    const b = createWorld(level, { seed: 2 });
    expect(a.tanks[0]?.x).not.toBe(b.tanks[0]?.x);
    for (const world of [a, b]) {
      for (const t of world.tanks) {
        const spawn = t.id === 0 ? level.playerSpawn : level.enemySpawns[t.id - 1];
        expect(Math.abs(t.x - (spawn?.x ?? 0))).toBeLessThanOrEqual(SPAWN_JITTER);
        expect(Math.abs(t.y - (spawn?.y ?? 0))).toBeLessThanOrEqual(SPAWN_JITTER);
        expect([0, PI / 2]).toContain(t.hull);
      }
      const player = tank(world, 0);
      const target = level.enemySpawns[0] ?? level.playerSpawn;
      expect(player.turret).toBe(atan2(target.y - player.y, target.x - player.x));
    }
  });

  it('copies the tiles so blasts never change the level', () => {
    const level = makeLevel(MIXED);
    const world = createWorld(level, { seed: 1 });
    world.tiles[0] = 0;
    expect(level.tiles[0]).toBe(1);
  });
});

describe('step', () => {
  it('advances the tick, replaces the events and treats missing actions as idle', () => {
    const world = makeWorld();
    place(world, 0, 200, 150, 0);
    step(world, [act({ fire: true })]);
    expect(world.tick).toBe(1);
    expect(world.events.map((e) => e.type)).toEqual(['fire']);
    step(world, []);
    expect(world.events).toEqual([]);
    expect(world.tick).toBe(2);
  });

  it('resolves a duel simultaneously: both tanks die on the same tick', () => {
    const world = makeWorld(undefined, { seed: 1, playerKind: 'neuro', enemyKind: 'neuro' });
    const a = place(world, 0, 150, 150, 0);
    const b = place(world, 1, 350, 160, PI);
    step(world, [act({ fire: true }), act({ fire: true })]);
    for (let i = 0; i < 60 && (a.alive || b.alive); i++) {
      step(world, []);
    }
    expect([a.alive, b.alive]).toEqual([false, false]);
    expect(a.stats.diedAt).toBe(b.stats.diedAt);
    expect([a.stats.kills, b.stats.kills]).toEqual([1, 1]);
    expect(world.bullets).toEqual([]);
  });

  it('drops spent mines from the field and ignores the actions of dead tanks', () => {
    const world = makeWorld();
    const a = place(world, 0, 150, 150);
    const b = place(world, 1, 400, 250);
    step(world, [act({ mine: true })]);
    expect(world.mines).toHaveLength(1);
    for (let i = 0; i < 70; i++) {
      step(world, []);
    }
    expect(world.mines).toEqual([]);
    expect(a.alive).toBe(false);
    expect(a.stats.selfKills).toBe(1);
    step(world, [act({ fire: true, moveX: 1 })]);
    expect([a.x, world.bullets.length, b.alive]).toEqual([150, 0, true]);
  });
});
