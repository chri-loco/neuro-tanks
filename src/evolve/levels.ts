/**
 * Loading the training, validation and test arenas from `levels/<split>/*.json`.
 *
 * @remarks
 * The three splits are separate folders so a level can never be in two of them: networks train
 * on `train`, the champion is picked on `validation`, and win rates are measured only on `test`.
 * Files load in name order, so a run sees the same list on every machine. Each file goes through
 * the engine's `parseLevel`; a malformed one stops the run with the file name in the message.
 *
 * @packageDocumentation
 */

import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { parseLevel } from '../engine/level.ts';
import type { Level } from '../engine/level.ts';

/** The three level sets. */
export const SPLITS = ['train', 'validation', 'test'] as const;

/** One of {@link SPLITS}. */
export type Split = (typeof SPLITS)[number];

/**
 * Load every level of a split.
 *
 * @param root - Repository root (the folder holding `levels/`).
 * @param split - Which set.
 * @returns The levels, in file-name order.
 * @throws Error naming the file if one is not valid JSON or not a valid level, or if the folder
 * holds no level.
 */
export function loadLevels(root: string, split: Split): Level[] {
  const dir = join(root, 'levels', split);
  const files = readdirSync(dir)
    .filter((name) => name.endsWith('.json'))
    .sort();
  if (files.length === 0) {
    throw new Error(`no levels in ${dir}`);
  }
  return files.map((name) => {
    const path = join(dir, name);
    try {
      return parseLevel(JSON.parse(readFileSync(path, 'utf8')));
    } catch (error) {
      throw new Error(`${path}: ${(error as Error).message}`, { cause: error });
    }
  });
}

/**
 * Whether a level puts more than one network on the field.
 *
 * @param level - The level.
 * @returns `true` with two or more enemy spawns.
 */
export function isTeamLevel(level: Level): boolean {
  return level.enemySpawns.length > 1;
}
