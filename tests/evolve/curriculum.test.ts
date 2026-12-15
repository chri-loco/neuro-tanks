import { describe, expect, it } from 'vitest';

import { Rng } from '../../src/engine/rng.ts';
import {
  ADVANCE_AT,
  drawScenarios,
  readyToAdvance,
  REHEARSAL_SHARE,
  RULE_TIERS,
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
    const specs = drawScenarios(stage, [DUEL, TEAM], 40, 900, new Rng(1), false);
    expect(specs).toHaveLength(40);
    expect(new Set(specs.map((s) => s.levelId))).toEqual(new Set(['duel', 'team']));
    expect(specs.every((s) => s.opponent === 'warden' && s.maxTicks === 900)).toBe(true);
    expect(new Set(specs.map((s) => s.seed)).size).toBe(40);
    expect(drawScenarios(stage, [DUEL, TEAM], 40, 900, new Rng(1), false)).toEqual(specs);
  });

  it('rehearses the earlier bots in about half of the matches', () => {
    const last = STAGES.at(-1);
    const first = STAGES[0];
    if (last === undefined || first === undefined) {
      throw new Error('no stages');
    }
    const specs = drawScenarios(last, [DUEL, TEAM], 400, 900, new Rng(2));
    const count = (name: string): number => specs.filter((s) => s.opponent === name).length;
    expect(count('warden')).toBeGreaterThan(160);
    expect(count('warden')).toBeLessThan(240);
    for (const earlier of last.rehearse) {
      expect(count(earlier)).toBeGreaterThan(30);
    }
    expect(drawScenarios(last, [DUEL, TEAM], 400, 900, new Rng(2))).toEqual(specs);
    // Nothing to rehearse before the first stages.
    expect(first.rehearse).toEqual([]);
    expect(
      drawScenarios(first, [DUEL], 20, 900, new Rng(3)).every((s) => s.opponent === 'idle'),
    ).toBe(true);
  });

  it('lists the rule-bot tiers of validation and test, weakest first', () => {
    expect(RULE_TIERS).toEqual(['sentry', 'rover', 'lancer', 'warden']);
    expect(REHEARSAL_SHARE).toBe(0.5);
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
