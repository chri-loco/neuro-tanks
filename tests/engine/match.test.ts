import { describe, expect, it } from 'vitest';

import {
  collectActions,
  idleController,
  matchStatus,
  runMatch,
  teamsAlive,
} from '../../src/engine/match.ts';
import type { Controller } from '../../src/engine/match.ts';
import { IDLE } from '../../src/engine/types.ts';
import { act, makeWorld, tank } from './fixtures.ts';

/** P and E side by side: one mine under the player reaches both. */
const CLOSE = ['######', '#PE..#', '#....#', '######'];

/**
 * A controller that always fires.
 *
 * @returns Fire.
 */
const shooter: Controller = () => act({ fire: true });

describe('status', () => {
  it('lists the teams still alive and decides the winner', () => {
    const world = makeWorld();
    expect(teamsAlive(world)).toEqual([0, 1]);
    expect(matchStatus(world)).toEqual({ over: false, winner: null });
    tank(world, 1).alive = false;
    expect(matchStatus(world)).toEqual({ over: true, winner: 0 });
    tank(world, 0).alive = false;
    expect(matchStatus(world)).toEqual({ over: true, winner: null });
  });

  it('collects actions from controllers, idling the dead and the missing', () => {
    const world = makeWorld();
    expect(idleController(world, tank(world, 0))).toBe(IDLE);
    expect(collectActions(world, [shooter])).toEqual([act({ fire: true }), IDLE]);
    tank(world, 0).alive = false;
    expect(collectActions(world, [shooter, shooter])).toEqual([IDLE, act({ fire: true })]);
  });
});

describe('runMatch', () => {
  it('ends in a timeout when nobody acts', () => {
    const result = runMatch(makeWorld(), [], { maxTicks: 30 });
    expect(result).toMatchObject({ winner: null, end: 'timeout', ticks: 30, actions: null });
    expect(result.hash).toMatch(/^[0-9a-f]{16}$/);
  });

  it('ends by elimination when one side is destroyed, and records actions on request', () => {
    const result = runMatch(makeWorld(), [shooter], { maxTicks: 600, record: true });
    expect(result.winner).toBe(0);
    expect(result.end).toBe('elimination');
    expect(result.actions).toHaveLength(result.ticks);
  });

  it('ends in an annihilation when one blast destroys everyone', () => {
    const minelayer: Controller = (_world, t) => act({ mine: t.mineCooldown === 0 });
    const result = runMatch(makeWorld(CLOSE), [minelayer], { maxTicks: 600 });
    expect(result).toMatchObject({ winner: null, end: 'annihilation' });
    expect(result.ticks).toBeLessThan(120);
  });
});
