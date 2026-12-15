/**
 * The curriculum: which stand-in the networks face, from a target that never moves to the Warden.
 *
 * @remarks
 * A random first generation cannot beat the Warden even by luck, so fitness would be flat and
 * selection blind. The curriculum starts against an idle stand-in (find it and shoot it), then
 * walks up the rule-bot tiers. The last stage adds the team levels, where two or three copies of
 * the same network share the field and friendly fire hurts. The population moves to the next stage
 * when its elites win at least {@link ADVANCE_AT} of their matches.
 *
 * Every generation all individuals play the **same** scenarios (common random numbers), drawn
 * from the stage's levels with fresh seeds, so fitness differences come from the networks and not
 * from easier draws.
 *
 * Ablations: without a curriculum the run starts at the last stage; without team stages the team
 * levels are never used and the last stage is the Warden duel.
 *
 * @packageDocumentation
 */

import type { BrainName } from '../ai/bots.ts';
import type { Level } from '../engine/level.ts';
import type { Rng } from '../engine/rng.ts';
import type { ScenarioSpec } from './harness.ts';
import { isTeamLevel } from './levels.ts';

/** One stage of the curriculum. */
export interface Stage {
  /** Name for logs. */
  readonly name: string;
  /** Stand-in brain. */
  readonly opponent: BrainName;
  /** Whether team levels are in the pool. */
  readonly teams: boolean;
}

/** The full curriculum, in order. */
export const STAGES: readonly Stage[] = [
  { name: 'idle', opponent: 'idle', teams: false },
  { name: 'sentry', opponent: 'sentry', teams: false },
  { name: 'rover', opponent: 'rover', teams: false },
  { name: 'lancer', opponent: 'lancer', teams: false },
  { name: 'warden', opponent: 'warden', teams: false },
  { name: 'warden-teams', opponent: 'warden', teams: true },
];

/** Mean win rate of the elites that moves the population to the next stage. */
export const ADVANCE_AT = 0.7;

/** Which parts of the curriculum a run uses. */
export interface CurriculumOptions {
  /** Walk the stages in order (`false`: only the last one). */
  readonly curriculum: boolean;
  /** Use team levels (`false`: drop the team stage). */
  readonly teams: boolean;
}

/**
 * The stages a run goes through.
 *
 * @param options - Ablation switches.
 * @returns The stages, in order (at least one).
 */
export function stagesFor(options: CurriculumOptions): Stage[] {
  const stages = STAGES.filter((stage) => options.teams || !stage.teams);
  return options.curriculum ? stages : stages.slice(-1);
}

/**
 * The levels a stage plays on.
 *
 * @param stage - The stage.
 * @param levels - The training levels.
 * @returns Every level for a team stage, the duel levels otherwise.
 * @throws Error if no level fits the stage.
 */
export function stageLevels(stage: Stage, levels: readonly Level[]): Level[] {
  const pool = stage.teams ? [...levels] : levels.filter((level) => !isTeamLevel(level));
  if (pool.length === 0) {
    throw new Error(`no level for stage "${stage.name}"`);
  }
  return pool;
}

/**
 * Draw one generation's scenarios.
 *
 * @param stage - Current stage.
 * @param levels - The training levels.
 * @param count - Matches per individual.
 * @param maxTicks - Tick limit per match.
 * @param rng - Generator (two draws per scenario).
 * @returns The scenarios every individual of the generation plays.
 */
export function drawScenarios(
  stage: Stage,
  levels: readonly Level[],
  count: number,
  maxTicks: number,
  rng: Rng,
): ScenarioSpec[] {
  const pool = stageLevels(stage, levels);
  return Array.from({ length: count }, () => ({
    levelId: (pool[rng.nextInt(pool.length)] as Level).id,
    opponent: stage.opponent,
    seed: rng.nextUint32(),
    maxTicks,
  }));
}

/**
 * Whether the population is ready for the next stage.
 *
 * @param eliteWinRates - Win rate of each elite in this generation's matches.
 * @param threshold - Mean win rate needed.
 * @returns `true` when the mean reaches the threshold.
 */
export function readyToAdvance(eliteWinRates: readonly number[], threshold = ADVANCE_AT): boolean {
  const mean = eliteWinRates.reduce((sum, rate) => sum + rate, 0) / eliteWinRates.length;
  return mean >= threshold;
}
