/**
 * Running a whole match: controllers decide, the world steps, the match ends.
 *
 * @remarks
 * A {@link Controller} is anything that turns the world into an action for one tank: the human's
 * input, a rule bot, an evolved network, a recorded replay. The engine only defines the shape; the
 * `ai` and `game` layers provide them. A match ends when at most one team has living tanks
 * (elimination; no team left is an annihilation, a draw) or at `maxTicks` (timeout, a draw).
 *
 * @packageDocumentation
 */

import { hashWorld } from './hash.ts';
import { IDLE } from './types.ts';
import type { Action, Tank, World } from './types.ts';
import { step } from './world.ts';

/**
 * Decides one tank's action for the current tick.
 *
 * @param world - The world, read-only by convention.
 * @param tank - The tank to drive.
 * @returns Its action for this tick.
 */
export type Controller = (world: World, tank: Tank) => Action;

/**
 * A controller that never does anything.
 *
 * @returns The idle action.
 */
export const idleController: Controller = () => IDLE;

/** How a match ended. */
export type MatchEnd = 'elimination' | 'annihilation' | 'timeout';

/** Whether the match is over and who won. */
export interface MatchStatus {
  /** `true` when at most one team has living tanks. */
  readonly over: boolean;
  /** The only team left, or `null` (still running, or no team left). */
  readonly winner: number | null;
}

/** Options of {@link runMatch}. */
export interface MatchOptions {
  /** Ticks after which the match is a draw. */
  readonly maxTicks: number;
  /** Keep every tick's actions (for replays). */
  readonly record?: boolean;
}

/** Outcome of a match. */
export interface MatchResult {
  /** Winning team, or `null` for a draw. */
  readonly winner: number | null;
  /** Why it ended. */
  readonly end: MatchEnd;
  /** Ticks played. */
  readonly ticks: number;
  /** {@link hashWorld} of the final state. */
  readonly hash: string;
  /** Actions of every tank at every tick, if recorded; otherwise `null`. */
  readonly actions: Action[][] | null;
}

/**
 * Teams that still have a living tank.
 *
 * @param world - The world.
 * @returns Team numbers in ascending order.
 */
export function teamsAlive(world: World): number[] {
  const teams = new Set<number>();
  for (const tank of world.tanks) {
    if (tank.alive) {
      teams.add(tank.team);
    }
  }
  return [...teams].sort((a, b) => a - b);
}

/**
 * Current status of a match.
 *
 * @param world - The world.
 * @returns Whether it is over and the winner.
 */
export function matchStatus(world: World): MatchStatus {
  const teams = teamsAlive(world);
  return { over: teams.length <= 1, winner: teams.length === 1 ? (teams[0] as number) : null };
}

/**
 * Collect every living tank's action for the current tick.
 *
 * @param world - The world.
 * @param controllers - One controller per tank id; missing ones idle.
 * @returns Actions indexed by tank id ({@link IDLE} for dead tanks).
 */
export function collectActions(world: World, controllers: readonly Controller[]): Action[] {
  return world.tanks.map((tank) =>
    tank.alive ? (controllers[tank.id] ?? idleController)(world, tank) : IDLE,
  );
}

/**
 * Play a match to its end.
 *
 * @param world - A world, usually fresh from `createWorld`; it is advanced in place.
 * @param controllers - One controller per tank id; missing ones idle.
 * @param options - Tick limit and recording.
 * @returns Winner, end reason, ticks, final hash and (if asked) the recorded actions.
 */
export function runMatch(
  world: World,
  controllers: readonly Controller[],
  options: MatchOptions,
): MatchResult {
  const actions: Action[][] | null = options.record === true ? [] : null;
  let status = matchStatus(world);
  while (!status.over && world.tick < options.maxTicks) {
    const tickActions = collectActions(world, controllers);
    actions?.push(tickActions);
    step(world, tickActions);
    status = matchStatus(world);
  }
  const end: MatchEnd = !status.over
    ? 'timeout'
    : status.winner === null
      ? 'annihilation'
      : 'elimination';
  return { winner: status.winner, end, ticks: world.tick, hash: hashWorld(world), actions };
}
