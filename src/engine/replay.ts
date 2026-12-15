/**
 * Replays: a match stored as level, seed and every tank's actions, re-simulated bit for bit.
 *
 * @remarks
 * Because the engine is deterministic, the actions are all a replay needs: the drivers (human,
 * bot or network) are not stored and not re-run. Each tick is a flat list of four numbers per tank:
 * moveX, moveY, turret and a flag word (bit 0 fire, bit 1 mine). The final state hash is stored too,
 * so {@link verifyReplay} can prove the re-simulation matches the original run.
 *
 * @packageDocumentation
 */

import type { Level } from './level.ts';
import { runMatch } from './match.ts';
import type { Controller, MatchResult } from './match.ts';
import type { TankKind } from './specs.ts';
import { IDLE } from './types.ts';
import type { Action } from './types.ts';
import { createWorld } from './world.ts';
import type { WorldOptions } from './world.ts';

/** Format tag written in every replay. */
export const REPLAY_FORMAT = 'neuro-tanks-replay/1';

/** Numbers per tank per tick in {@link Replay.ticks}. */
const FIELDS = 4;

/** A stored match. */
export interface Replay {
  /** Always {@link REPLAY_FORMAT}. */
  readonly format: typeof REPLAY_FORMAT;
  /** Id of the level played. */
  readonly levelId: string;
  /** World seed. */
  readonly seed: number;
  /** Chassis of the `P` spawn. */
  readonly playerKind: TankKind;
  /** Chassis override of the `E` spawns, or `null` for the level's own. */
  readonly enemyKind: TankKind | null;
  /** Tick limit of the original match. */
  readonly maxTicks: number;
  /** Per tick, {@link FIELDS} numbers per tank. */
  readonly ticks: readonly (readonly number[])[];
  /** Final state hash of the original run. */
  readonly hash: string;
}

/**
 * Flatten one tick of actions.
 *
 * @param actions - Actions indexed by tank id.
 * @returns moveX, moveY, turret, flags for each tank in turn.
 */
export function encodeTick(actions: readonly Action[]): number[] {
  return actions.flatMap((a) => [a.moveX, a.moveY, a.turret, (a.fire ? 1 : 0) | (a.mine ? 2 : 0)]);
}

/**
 * Rebuild one tick of actions.
 *
 * @param flat - Output of {@link encodeTick}.
 * @returns Actions indexed by tank id.
 * @throws Error if the length is not a multiple of four.
 */
export function decodeTick(flat: readonly number[]): Action[] {
  if (flat.length % FIELDS !== 0) {
    throw new Error(`replay tick has ${flat.length} numbers, not a multiple of ${FIELDS}`);
  }
  const actions: Action[] = [];
  for (let i = 0; i < flat.length; i += FIELDS) {
    const [moveX, moveY, turret, flags] = flat.slice(i, i + FIELDS) as [
      number,
      number,
      number,
      number,
    ];
    actions.push({ moveX, moveY, turret, fire: (flags & 1) !== 0, mine: (flags & 2) !== 0 });
  }
  return actions;
}

/**
 * Store a recorded match.
 *
 * @param level - Level played.
 * @param options - World options of the match.
 * @param maxTicks - Tick limit of the match.
 * @param result - Result of `runMatch` with `record: true`.
 * @returns The replay.
 * @throws Error if the result has no recorded actions.
 */
export function createReplay(
  level: Level,
  options: WorldOptions,
  maxTicks: number,
  result: MatchResult,
): Replay {
  if (result.actions === null) {
    throw new Error('the match was not recorded: run it with record: true');
  }
  return {
    format: REPLAY_FORMAT,
    levelId: level.id,
    seed: options.seed,
    playerKind: options.playerKind ?? 'player',
    enemyKind: options.enemyKind ?? null,
    maxTicks,
    ticks: result.actions.map(encodeTick),
    hash: result.hash,
  };
}

/**
 * Re-simulate a replay from its seed and actions.
 *
 * @param level - The level the replay was recorded on.
 * @param replay - The replay.
 * @returns The result of the re-simulated match.
 * @throws Error if the level id does not match or a tick is malformed.
 */
export function playReplay(level: Level, replay: Replay): MatchResult {
  if (level.id !== replay.levelId) {
    throw new Error(`replay is for level ${replay.levelId}, not ${level.id}`);
  }
  const options: WorldOptions =
    replay.enemyKind === null
      ? { seed: replay.seed, playerKind: replay.playerKind }
      : { seed: replay.seed, playerKind: replay.playerKind, enemyKind: replay.enemyKind };
  const world = createWorld(level, options);
  const decoded = replay.ticks.map(decodeTick);
  /**
   * Read a tank's stored action for the current tick.
   *
   * @param w - The world being re-simulated.
   * @param tank - The tank.
   * @returns The recorded action, or idle past the end of the recording.
   */
  const fromReplay: Controller = (w, tank) => decoded[w.tick]?.[tank.id] ?? IDLE;
  return runMatch(
    world,
    world.tanks.map(() => fromReplay),
    { maxTicks: replay.maxTicks },
  );
}

/**
 * Whether re-simulating a replay reaches the stored final state.
 *
 * @param level - The level the replay was recorded on.
 * @param replay - The replay.
 * @returns `true` if the final hashes are equal.
 */
export function verifyReplay(level: Level, replay: Replay): boolean {
  return playReplay(level, replay).hash === replay.hash;
}
