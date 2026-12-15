/**
 * Playing evaluation matches: networks on the enemy side, a rule bot standing in for the human.
 *
 * @remarks
 * A {@link Scenario} is one match: a level, the stand-in's brain, a seed and a tick limit. The
 * stand-in drives tank 0 on the `player` chassis, exactly the chassis the human gets in the game.
 * The policy under test drives **every** enemy spawn on the `neuro` chassis, so team levels put
 * copies of the same network side by side: friendly fire then hurts them, and they must learn to
 * avoid it. {@link playScenario} records what fitness and reports need.
 *
 * Scenarios travel between threads as {@link ScenarioSpec}s, which name their level by id;
 * {@link evaluateWeights} resolves them against the levels a thread holds and plays them all.
 *
 * @packageDocumentation
 */

import type { BrainName } from '../ai/bots.ts';
import { neuralPolicy, rulePolicy } from '../ai/policy.ts';
import type { MlpShape } from '../ai/mlp.ts';
import type { SensorGroup } from '../ai/sensors.ts';
import type { Policy } from '../ai/policy.ts';
import type { Level } from '../engine/level.ts';
import { collectActions, matchStatus } from '../engine/match.ts';
import type { Controller } from '../engine/match.ts';
import { length } from '../engine/math.ts';
import { ENEMY_TEAM, PLAYER_TEAM } from '../engine/types.ts';
import type { Tank } from '../engine/types.ts';
import { createWorld, step } from '../engine/world.ts';

/** One evaluation match. */
export interface Scenario {
  /** The arena. */
  readonly level: Level;
  /** Brain of the stand-in for the human. */
  readonly opponent: BrainName;
  /** World seed (the stand-in's own seed is derived from it). */
  readonly seed: number;
  /** Ticks after which the match is a draw. */
  readonly maxTicks: number;
}

/** A scenario that can be sent to a worker: the level is named by id. */
export interface ScenarioSpec {
  /** Id of the level. */
  readonly levelId: string;
  /** Brain of the stand-in for the human. */
  readonly opponent: BrainName;
  /** World seed. */
  readonly seed: number;
  /** Ticks after which the match is a draw. */
  readonly maxTicks: number;
}

/** Levels by id. */
export type LevelIndex = ReadonlyMap<string, Level>;

/**
 * Index levels by id.
 *
 * @param levels - The levels.
 * @returns A map from id to level.
 */
export function indexLevels(levels: readonly Level[]): LevelIndex {
  return new Map(levels.map((level) => [level.id, level]));
}

/**
 * Turn a spec into a playable scenario.
 *
 * @param spec - The spec.
 * @param levels - Levels known to this thread.
 * @returns The scenario.
 * @throws Error if the level id is unknown.
 */
export function resolveScenario(spec: ScenarioSpec, levels: LevelIndex): Scenario {
  const level = levels.get(spec.levelId);
  if (level === undefined) {
    throw new Error(`unknown level "${spec.levelId}"`);
  }
  return { level, opponent: spec.opponent, seed: spec.seed, maxTicks: spec.maxTicks };
}

/**
 * Play a network, given as flat weights, through a list of scenarios.
 *
 * @param shape - Network shape.
 * @param weights - Network weights.
 * @param specs - Scenarios to play.
 * @param levels - Levels the specs refer to.
 * @param disabled - Sensor groups forced to zero.
 * @returns One {@link MatchStats} per spec, in order.
 */
export function evaluateWeights(
  shape: MlpShape,
  weights: Float64Array,
  specs: readonly ScenarioSpec[],
  levels: LevelIndex,
  disabled: readonly SensorGroup[] = [],
): MatchStats[] {
  const policy = neuralPolicy('candidate', { shape, weights }, disabled);
  return specs.map((spec) => playScenario(policy, resolveScenario(spec, levels)));
}

/** How a match went for the side under test. */
export type Outcome = 'win' | 'loss' | 'draw';

/** What a match leaves for fitness and reports. */
export interface MatchStats {
  /** Result for the networks' side. */
  readonly outcome: Outcome;
  /** Ticks played. */
  readonly ticks: number;
  /** Tick limit of the scenario. */
  readonly maxTicks: number;
  /** Tanks on the networks' side. */
  readonly team: number;
  /** Of them, still alive at the end. */
  readonly survivors: number;
  /** Allies destroyed by the networks' bullets and mines. */
  readonly friendlyKills: number;
  /** Networks that destroyed themselves. */
  readonly selfKills: number;
  /** Bullets fired by the networks. */
  readonly shots: number;
  /** Closest any network came to the stand-in, in world units. */
  readonly closest: number;
}

/**
 * Play one scenario.
 *
 * @param policy - Drives every enemy-side tank.
 * @param scenario - The match.
 * @returns The match statistics.
 */
export function playScenario(policy: Policy, scenario: Scenario): MatchStats {
  const world = createWorld(scenario.level, { seed: scenario.seed, enemyKind: 'neuro' });
  const standIn = rulePolicy(scenario.opponent).create(scenario.seed * 7 + 1);
  const controllers: Controller[] = world.tanks.map((tank) =>
    tank.team === PLAYER_TEAM ? standIn : policy.create(scenario.seed * 7 + 2 + tank.id),
  );
  // createWorld always puts the player spawn at index 0.
  const player = world.tanks[0] as Tank;
  const nets = world.tanks.filter((tank) => tank.team === ENEMY_TEAM);
  let closest = Infinity;
  let status = matchStatus(world);
  while (!status.over && world.tick < scenario.maxTicks) {
    step(world, collectActions(world, controllers));
    for (const net of nets) {
      if (net.alive) {
        closest = Math.min(closest, length(net.x - player.x, net.y - player.y));
      }
    }
    status = matchStatus(world);
  }
  // Losing everyone at once (no winner) counts as a loss: it is never a goal.
  const outcome: Outcome = status.winner === ENEMY_TEAM ? 'win' : status.over ? 'loss' : 'draw';
  return {
    outcome,
    ticks: world.tick,
    maxTicks: scenario.maxTicks,
    team: nets.length,
    survivors: nets.filter((tank) => tank.alive).length,
    friendlyKills: nets.reduce((sum, tank) => sum + tank.stats.friendlyKills, 0),
    selfKills: nets.reduce((sum, tank) => sum + tank.stats.selfKills, 0),
    shots: nets.reduce((sum, tank) => sum + tank.stats.shots, 0),
    closest,
  };
}

/**
 * Play two policies against each other on a duel level, both on the `neuro` chassis.
 *
 * @remarks
 * Used for the cross-play matrix of the in-game difficulties: `first` drives the `P` spawn and
 * `second` the `E` spawn. On a point-symmetric level, playing every seed twice with the sides
 * swapped cancels any advantage of a spawn.
 *
 * @param first - Drives tank 0.
 * @param second - Drives the enemy spawn(s).
 * @param level - The arena.
 * @param seed - World seed.
 * @param maxTicks - Ticks after which the match is a draw.
 * @returns The outcome for `first`.
 */
export function playDuel(
  first: Policy,
  second: Policy,
  level: Level,
  seed: number,
  maxTicks: number,
): Outcome {
  const world = createWorld(level, { seed, playerKind: 'neuro', enemyKind: 'neuro' });
  const controllers: Controller[] = world.tanks.map((tank) =>
    tank.team === PLAYER_TEAM ? first.create(seed * 7 + 1) : second.create(seed * 7 + 2 + tank.id),
  );
  let status = matchStatus(world);
  while (!status.over && world.tick < maxTicks) {
    step(world, collectActions(world, controllers));
    status = matchStatus(world);
  }
  return status.winner === PLAYER_TEAM ? 'win' : status.over ? 'loss' : 'draw';
}
