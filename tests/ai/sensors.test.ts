import { describe, expect, it } from 'vitest';

import { canSee } from '../../src/ai/perception.ts';
import {
  groupOffset,
  MEMORY_TICKS,
  POSITION_SCALE,
  RAY_COUNT,
  SENSOR_COUNT,
  SENSOR_GROUPS,
  SENSORS,
  Senses,
} from '../../src/ai/sensors.ts';
import type { SensorGroup } from '../../src/ai/sensors.ts';
import { PI, TAU } from '../../src/engine/math.ts';
import { traceShot } from '../../src/engine/trace.ts';
import type { Bullet, Tank, World } from '../../src/engine/types.ts';
import { makeWorld, OPEN, place, tank } from '../engine/fixtures.ts';

/** A wall at column 5, rows 2–3: the enemy at (340, 100) is hidden from (100, 100). */
const HIDE = ['############', '#..........#', '#.P..#..E..#', '#....#.....#', '############'];

/** Three enemies in a row, for the ally sensors. */
const TRIO = ['############', '#..........#', '#.P....E.E.#', '#.......E..#', '############'];

/**
 * Read a tank's inputs once.
 *
 * @param world - The world.
 * @param id - Tank id.
 * @param senses - Senses to use (default: fresh ones).
 * @returns The input vector.
 */
function read(world: World, id: number, senses = new Senses()): Float64Array {
  const out = new Float64Array(SENSOR_COUNT);
  senses.read(world, tank(world, id), out);
  return out;
}

/**
 * The value of a named input.
 *
 * @param inputs - The input vector.
 * @param name - Sensor name.
 * @returns Its value.
 */
function value(inputs: Float64Array, name: string): number {
  const index = SENSORS.findIndex((spec) => spec.name === name);
  if (index < 0) {
    throw new Error(`no sensor ${name}`);
  }
  return inputs[index] as number;
}

/**
 * The slice of one group.
 *
 * @param inputs - The input vector.
 * @param group - The group.
 * @returns Its values.
 */
function slice(inputs: Float64Array, group: SensorGroup): number[] {
  const start = groupOffset(group);
  const size = SENSORS.filter((spec) => spec.group === group).length;
  return Array.from(inputs.subarray(start, start + size));
}

/**
 * Turn a tank's turret until its shot trace hits a given kind of target.
 *
 * @param world - The world.
 * @param shooter - The tank.
 * @param target - Wanted trace target.
 * @returns The angle found.
 */
function aimUntil(world: World, shooter: Tank, target: 'enemy' | 'ally' | 'self'): number {
  for (let k = 0; k < 1440; k++) {
    shooter.turret = (k * TAU) / 1440;
    if (traceShot(world, shooter).target === target) {
      return shooter.turret;
    }
  }
  throw new Error(`no angle reaches ${target}`);
}

describe('sensor schema', () => {
  it('names every input once and keeps each group contiguous, in group order', () => {
    expect(SENSOR_COUNT).toBe(33);
    expect(new Set(SENSORS.map((spec) => spec.name)).size).toBe(SENSOR_COUNT);
    const order = SENSORS.map((spec) => spec.group).filter((g, i, all) => all[i - 1] !== g);
    expect(order).toEqual([...SENSOR_GROUPS]);
    expect(groupOffset('rays')).toBe(0);
    expect(groupOffset('self')).toBe(RAY_COUNT);
    expect(SENSORS[0]?.name).toBe('ray0');
    expect(SENSORS[2]?.name).toBe('ray90');
  });
});

describe('Senses', () => {
  it('sees a visible opponent: position, aim error and a shot that would hit', () => {
    const world = makeWorld(OPEN);
    place(world, 0, 100, 100, 0);
    place(world, 1, 340, 100);
    const inputs = read(world, 0);
    expect(value(inputs, 'opponentVisible')).toBe(1);
    expect(value(inputs, 'opponentFresh')).toBe(1);
    expect(value(inputs, 'opponentDx')).toBeCloseTo(240 / POSITION_SCALE, 6);
    expect(value(inputs, 'opponentDy')).toBeCloseTo(0, 6);
    expect(value(inputs, 'aimErrorSin')).toBeCloseTo(0, 6);
    expect(value(inputs, 'aimErrorCos')).toBeCloseTo(1, 6);
    expect(value(inputs, 'traceOpponent')).toBe(1);
    expect(value(inputs, 'traceAlly')).toBe(0);
    expect(value(inputs, 'allyPresent')).toBe(0);
    for (const ray of slice(inputs, 'rays')) {
      expect(ray).toBeGreaterThanOrEqual(0);
      expect(ray).toBeLessThanOrEqual(1);
    }
  });

  it('measures walls with the rays: close on the left, nothing within range far away', () => {
    const world = makeWorld(['##########', '#P......E#', '##########']);
    place(world, 0, 60, 60);
    const inputs = read(world, 0);
    // The left wall face is 20 units away, the right one 300.
    expect(value(inputs, 'ray180')).toBeCloseTo(1 - 20 / 320, 6);
    expect(value(inputs, 'ray0')).toBeGreaterThan(0);
    expect(value(inputs, 'ray0')).toBeLessThan(value(inputs, 'ray180'));
  });

  it('leaks nothing through walls: a hidden opponent anywhere gives the same inputs', () => {
    const readings = [
      [340, 100],
      [420, 140],
      [380, 140],
    ].map(([x, y]) => {
      const world = makeWorld(HIDE);
      place(world, 0, 100, 100, 0);
      place(world, 1, x as number, y as number);
      expect(canSee(world, tank(world, 0), tank(world, 1))).toBe(false);
      return Array.from(read(world, 0));
    });
    expect(readings[1]).toEqual(readings[0]);
    expect(readings[2]).toEqual(readings[0]);
    expect(readings[0]?.slice(groupOffset('opponent'), groupOffset('opponent') + 6)).toEqual([
      0, 0, 0, 0, 0, 0,
    ]);
  });

  it('remembers the last sighting, fading, then forgets it', () => {
    const world = makeWorld(HIDE);
    const senses = new Senses();
    place(world, 0, 100, 60, 0);
    place(world, 1, 300, 60);
    expect(value(read(world, 0, senses), 'opponentVisible')).toBe(1);

    place(world, 0, 100, 100, 0);
    place(world, 1, 340, 140);
    world.tick += 30;
    const later = read(world, 0, senses);
    expect(value(later, 'opponentVisible')).toBe(0);
    expect(value(later, 'opponentFresh')).toBeCloseTo(1 - 30 / MEMORY_TICKS, 6);
    // The remembered spot, not the real one.
    expect(value(later, 'opponentDx')).toBeCloseTo(200 / POSITION_SCALE, 6);
    expect(value(later, 'opponentDy')).toBeCloseTo(-40 / POSITION_SCALE, 6);

    world.tick += MEMORY_TICKS;
    expect(slice(read(world, 0, senses), 'opponent')).toEqual([0, 0, 0, 0, 0, 0]);
  });

  it('reports a bank shot at a hidden opponent only when it was seen there', () => {
    const world = makeWorld(HIDE);
    const shooter = place(world, 0, 100, 100, 0);
    place(world, 1, 340, 100);
    expect(canSee(world, shooter, tank(world, 1))).toBe(false);
    const angle = aimUntil(world, shooter, 'enemy');
    expect(value(read(world, 0), 'traceOpponent')).toBe(0);

    // Seen from elsewhere first: the memory makes the bank shot known.
    const senses = new Senses();
    place(world, 0, 300, 60, 0);
    expect(value(read(world, 0, senses), 'opponentVisible')).toBe(1);
    place(world, 0, 100, 100, angle);
    world.tick += 1;
    expect(value(read(world, 0, senses), 'traceOpponent')).toBe(1);
  });

  it('flags shots that would hit an ally or the shooter', () => {
    const world = makeWorld(TRIO);
    place(world, 0, 60, 60);
    const shooter = tank(world, 1);
    aimUntil(world, shooter, 'ally');
    const allyShot = read(world, 1);
    expect(value(allyShot, 'traceAlly')).toBe(1);
    expect(value(allyShot, 'traceSelf')).toBe(0);
    expect(value(allyShot, 'traceMiss')).toBe(1);

    const lone = makeWorld(OPEN);
    const self = place(lone, 0, 60, 60, PI);
    place(lone, 1, 420, 260);
    aimUntil(lone, self, 'self');
    expect(value(read(lone, 0), 'traceSelf')).toBe(1);
  });

  it('flags a shot at the opponent that would end on an ally if it missed', () => {
    const world = makeWorld(['############', '#..........#', '#P...E...E.#', '############']);
    place(world, 1, 100, 100);
    place(world, 0, 220, 100);
    place(world, 2, 380, 100, PI);
    const inputs = read(world, 2);
    expect(value(inputs, 'traceOpponent')).toBe(1);
    expect(value(inputs, 'traceAlly')).toBe(0);
    expect(value(inputs, 'traceMiss')).toBe(1);

    // Turned toward the open floor: the opponent is not on the path, nothing to miss.
    place(world, 2, 380, 100, PI / 2);
    expect(value(read(world, 2), 'traceMiss')).toBe(
      Number(traceShot(world, tank(world, 2)).target !== 'none'),
    );
  });

  it('points at the nearest ally', () => {
    const world = makeWorld(TRIO);
    const me = tank(world, 1);
    const near = tank(world, 3);
    const inputs = read(world, 1);
    expect(value(inputs, 'allyPresent')).toBe(1);
    expect(value(inputs, 'allyDx')).toBeCloseTo((near.x - me.x) / POSITION_SCALE, 6);
    expect(value(inputs, 'allyDy')).toBeCloseTo((near.y - me.y) / POSITION_SCALE, 6);

    // The nearer ally listed first.
    place(world, 2, me.x + 40, me.y);
    place(world, 3, me.x + 200, me.y);
    expect(value(read(world, 1), 'allyDx')).toBeCloseTo(40 / POSITION_SCALE, 6);
  });

  it('reports the gun and the mines in hand', () => {
    const world = makeWorld(OPEN, { seed: 1, enemyKind: 'sentry' });
    const me = tank(world, 0);
    expect(value(read(world, 0), 'gunReady')).toBe(1);
    expect(value(read(world, 0), 'minesInHand')).toBe(1);
    me.fireCooldown = 5;
    expect(value(read(world, 0), 'gunReady')).toBe(0);
    expect(value(read(world, 1), 'minesInHand')).toBe(0);
    expect(value(read(world, 0), 'turretCos')).toBeCloseTo(Math.cos(me.turret), 6);
  });

  it('warns of an incoming bullet', () => {
    const world = makeWorld(OPEN);
    place(world, 0, 100, 100);
    place(world, 1, 420, 260);
    const bullet: Bullet = {
      id: world.nextId++,
      owner: 1,
      team: 1,
      x: 200,
      y: 100,
      prevX: 200,
      prevY: 100,
      vx: -4,
      vy: 0,
      bounces: 0,
      maxBounces: 1,
      alive: true,
    };
    world.bullets.push(bullet);
    const inputs = read(world, 0);
    expect(value(inputs, 'threatUrgency')).toBeGreaterThan(0);
    expect(value(inputs, 'threatDx')).toBeCloseTo(100 / 200, 6);
    expect(value(inputs, 'threatDirX')).toBeCloseTo(-1, 6);
    expect(value(inputs, 'threatDirY')).toBeCloseTo(0, 6);
  });

  it('pushes away from mines and tells whether one nearby is armed', () => {
    const world = makeWorld(OPEN);
    place(world, 0, 200, 140);
    const mine = { id: world.nextId++, owner: 1, team: 1, x: 240, y: 140, age: 0, alive: true };
    world.mines.push(mine);
    const fresh = read(world, 0);
    expect(value(fresh, 'minePushX')).toBeLessThan(0);
    expect(value(fresh, 'mineArmedNear')).toBe(0);
    mine.age = 600;
    expect(value(read(world, 0), 'mineArmedNear')).toBe(1);
    mine.alive = false;
    expect(slice(read(world, 0), 'mine')).toEqual([0, 0, 0]);
  });

  it('zeroes disabled groups and leaves the others alone', () => {
    const world = makeWorld(OPEN);
    place(world, 0, 100, 100, 0);
    const full = read(world, 0);
    const cut = read(world, 0, new Senses(['rays', 'opponent']));
    for (const group of SENSOR_GROUPS) {
      const expected =
        group === 'rays' || group === 'opponent'
          ? slice(full, group).map(() => 0)
          : slice(full, group);
      expect(slice(cut, group)).toEqual(expected);
    }
  });
});
