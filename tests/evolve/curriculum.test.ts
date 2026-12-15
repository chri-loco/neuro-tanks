import { describe, expect, it } from 'vitest';

import { Rng } from '../../src/engine/rng.ts';
import {
  ADVANCE_AT,
  drawScenarios,
  readyToAdvance,
  stageLevels,
  STAGES,
  stagesFor,
} from '../../src/evolve/curriculum.ts';
import { makeLevel, MIXED, OPEN } from '../engine/fixtures.ts';

const DUEL = makeLevel(OPEN, ['neuro'], 'duel');
const TEAM = makeLevel(MIXED, ['neuro', 'neuro'], 'team');

describe('stages', () => {
  it('walk from an idle target to the Warden, teams last', () => {
    expect(STAGES.map((stage) => stage.opponent)).toEqual([
      'idle',
      'sentry',
      'rover',
      'lancer',
      'warden',
      'warden',
    ]);
    expect(STAGES.at(-1)?.teams).toBe(true);
  });

  it('follow the ablation switches', () => {
    expect(stagesFor({ curriculum: true, teams: true })).toEqual(STAGES);
    expect(stagesFor({ curriculum: true, teams: false }).map((s) => s.name)).toEqual([
      'idle',
      'sentry',
      'rover',
      'lancer',
      'warden',
    ]);
    expect(stagesFor({ curriculum: false, teams: true }).map((s) => s.name)).toEqual([
      'warden-teams',
    ]);
    expect(stagesFor({ curriculum: false, teams: false }).map((s) => s.name)).toEqual(['warden']);
  });

  it('pick duel levels, or every level for a team stage', () => {
    const duelStage = STAGES[0];
    const teamStage = STAGES.at(-1);
    if (duelStage === undefined || teamStage === undefined) {
      throw new Error('no stages');
    }
    expect(stageLevels(duelStage, [DUEL, TEAM])).toEqual([DUEL]);
    expect(stageLevels(teamStage, [DUEL, TEAM])).toEqual([DUEL, TEAM]);
    expect(() => stageLevels(duelStage, [TEAM])).toThrow(/no level for stage "idle"/);
  });
});

describe('drawScenarios', () => {
  it('draws the stage opponent on its levels with fresh seeds, reproducibly', () => {
    const stage = STAGES.at(-1);
    if (stage === undefined) {
      throw new Error('no stages');
    }
    const specs = drawScenarios(stage, [DUEL, TEAM], 40, 900, new Rng(1));
    expect(specs).toHaveLength(40);
    expect(new Set(specs.map((s) => s.levelId))).toEqual(new Set(['duel', 'team']));
    expect(specs.every((s) => s.opponent === 'warden' && s.maxTicks === 900)).toBe(true);
    expect(new Set(specs.map((s) => s.seed)).size).toBe(40);
    expect(drawScenarios(stage, [DUEL, TEAM], 40, 900, new Rng(1))).toEqual(specs);
  });
});

describe('readyToAdvance', () => {
  it('needs the elites mean win rate to reach the threshold', () => {
    expect(ADVANCE_AT).toBe(0.7);
    expect(readyToAdvance([1, 0.5])).toBe(true);
    expect(readyToAdvance([0.7, 0.6])).toBe(false);
    expect(readyToAdvance([0.5], 0.5)).toBe(true);
  });
});
