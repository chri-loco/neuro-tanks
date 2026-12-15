import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { distanceAt, flowField, tileOf, UNREACHABLE } from '../../src/ai/navigation.ts';
import { createWorld } from '../../src/engine/world.ts';
import { CAMPAIGN, CAMPAIGN_DATA } from '../../src/game/campaign.ts';

const DIR = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'levels', 'campaign');

describe('campaign', () => {
  it('bundles every file of levels/campaign, in file-name order', () => {
    const files = readdirSync(DIR)
      .filter((name) => name.endsWith('.json'))
      .sort();
    expect(files.length).toBeGreaterThanOrEqual(10);
    expect(CAMPAIGN_DATA).toEqual(
      files.map((name) => JSON.parse(readFileSync(join(DIR, name), 'utf8')) as unknown),
    );
  });

  it('numbers the levels in order with unique names', () => {
    expect(CAMPAIGN.map((level) => level.id)).toEqual(
      CAMPAIGN.map((_, i) => `campaign-${String(i + 1).padStart(2, '0')}`),
    );
    expect(new Set(CAMPAIGN.map((level) => level.name)).size).toBe(CAMPAIGN.length);
  });

  it('fills the canvas: every level is 24 × 16 tiles', () => {
    for (const level of CAMPAIGN) {
      expect([level.width, level.height]).toEqual([24, 16]);
    }
  });

  it('lets the player drive to every enemy spawn', () => {
    for (const level of CAMPAIGN) {
      const world = createWorld(level, { seed: 1 });
      const { col, row } = tileOf(level.playerSpawn);
      const field = flowField(world, col, row);
      for (const spawn of level.enemySpawns) {
        const tile = tileOf(spawn);
        expect(distanceAt(field, tile.col, tile.row), `${level.id} enemy`).not.toBe(UNREACHABLE);
      }
    }
  });

  it('opens gently and ends with the largest, strongest squads', () => {
    const first = CAMPAIGN[0];
    const last = CAMPAIGN[CAMPAIGN.length - 1];
    expect(first?.enemySpawns.map((spawn) => spawn.kind)).toEqual(['sentry']);
    const sizes = CAMPAIGN.map((level) => level.enemySpawns.length);
    expect(last?.enemySpawns.length).toBe(Math.max(...sizes));
    expect(last?.enemySpawns.filter((spawn) => spawn.kind === 'warden').length).toBeGreaterThan(1);
  });
});
