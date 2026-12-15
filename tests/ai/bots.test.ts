import { describe, expect, it } from 'vitest';

import { findBankShot } from '../../src/ai/aim.ts';
import {
  brainForKind,
  BRAINS,
  createBot,
  PROFILES,
  RULE_BRAINS,
  RuleBot,
} from '../../src/ai/bots.ts';
import type { BrainName, BrainProfile } from '../../src/ai/bots.ts';
import { parseLevel } from '../../src/engine/level.ts';
import { runMatch } from '../../src/engine/match.ts';
import { atan2 } from '../../src/engine/math.ts';
import { MINE_COOLDOWN_TICKS } from '../../src/engine/specs.ts';
import type { TankKind } from '../../src/engine/specs.ts';
import { IDLE } from '../../src/engine/types.ts';
import type { Bullet, Tank, World } from '../../src/engine/types.ts';
import { createWorld, step } from '../../src/engine/world.ts';
import { makeWorld, OPEN, place, tank } from '../engine/fixtures.ts';

/** A pillar hides the enemy from the player's spawn; bank shots go round it. */
const PILLAR = ['############', '#..........#', '#.P...#..E.#', '#..........#', '############'];

/** The enemy sealed in a box: no shot or path reaches it. */
const SEALED = [
  '############',
  '#..........#',
  '#.P.....####',
  '#.......#E.#',
  '#.......####',
  '#..........#',
  '############',
];

/** Point-symmetric arena: (c, r) ↔ (15 − c, 9 − r); neither side has an advantage. */
const MIRROR = [
  '################',
  '#..............#',
  '#.P....##......#',
  '#......##...x..#',
  '#..##..........#',
  '#..........##..#',
  '#..x...##......#',
  '#......##....E.#',
  '#..............#',
  '################',
];

/**
 * The warden profile with overrides, for focused behaviour tests.
 *
 * @param fields - Fields to change.
 * @returns The profile.
 */
function profile(fields: Partial<BrainProfile>): BrainProfile {
  return { ...PROFILES.warden, reaction: 0, aimNoise: 0, dodge: 0, ...fields };
}

/**
 * Add a bullet flying in a straight line.
 *
 * @param world - The world.
 * @param x - X.
 * @param y - Y.
 * @param vx - Velocity X per tick.
 * @param vy - Velocity Y per tick.
 * @param owner - Id of the shooter.
 * @returns The bullet.
 */
function bullet(world: World, x: number, y: number, vx: number, vy: number, owner = 1): Bullet {
  const made: Bullet = {
    id: world.nextId++,
    owner,
    team: 1,
    x,
    y,
    prevX: x,
    prevY: y,
    vx,
    vy,
    bounces: 0,
    maxBounces: 1,
    alive: true,
  };
  world.bullets.push(made);
  return made;
}

/**
 * Aim a tank's turret exactly at another tank.
 *
 * @param from - The shooter.
 * @param to - The target.
 */
function aimAt(from: Tank, to: Tank): void {
  from.turret = atan2(to.y - from.y, to.x - from.x);
}

/**
 * Play a series of 1v1 matches on the mirrored arena.
 *
 * @param a - Brain of tank 0.
 * @param b - Brain of tank 1.
 * @param seeds - Number of matches (seeds 1…n).
 * @returns Wins of each side and draws.
 */
function series(
  a: BrainName,
  b: BrainName,
  seeds: number,
): { a: number; b: number; draws: number } {
  const chassis = (brain: BrainName): TankKind =>
    brain === 'idle' || brain === 'random' ? 'warden' : brain;
  const level = parseLevel({ id: 'mirror', name: 'Mirror', tiles: MIRROR, enemies: ['warden'] });
  const tally = { a: 0, b: 0, draws: 0 };
  for (let seed = 1; seed <= seeds; seed++) {
    const world = createWorld(level, { seed, playerKind: chassis(a), enemyKind: chassis(b) });
    const result = runMatch(world, [createBot(a, seed * 2), createBot(b, seed * 2 + 1)], {
      maxTicks: 3600,
    });
    if (result.winner === 0) {
      tally.a++;
    } else if (result.winner === 1) {
      tally.b++;
    } else {
      tally.draws++;
    }
  }
  return tally;
}

describe('brain lists', () => {
  it('names the rule tiers weakest first, plus the baselines', () => {
    expect(RULE_BRAINS).toEqual(['sentry', 'rover', 'lancer', 'warden']);
    expect(BRAINS).toEqual(['idle', 'random', 'sentry', 'rover', 'lancer', 'warden']);
  });

  it('maps every chassis to its default tier', () => {
    expect(brainForKind('sentry')).toBe('sentry');
    expect(brainForKind('rover')).toBe('rover');
    expect(brainForKind('lancer')).toBe('lancer');
    expect(brainForKind('warden')).toBe('warden');
    expect(brainForKind('player')).toBe('warden');
    expect(brainForKind('neuro')).toBe('warden');
  });

  it('makes the tiers progressively sharper', () => {
    const tiers = RULE_BRAINS.map((name) => PROFILES[name]);
    for (let i = 1; i < tiers.length; i++) {
      const [weaker, stronger] = [tiers[i - 1] as BrainProfile, tiers[i] as BrainProfile];
      expect(stronger.reaction).toBeLessThan(weaker.reaction);
      expect(stronger.aimNoise).toBeLessThan(weaker.aimNoise);
      expect(stronger.dodge).toBeGreaterThanOrEqual(weaker.dodge);
    }
  });
});

describe('baseline bots', () => {
  it('idle never acts', () => {
    const world = makeWorld();
    expect(createBot('idle', 1)(world, tank(world, 0))).toBe(IDLE);
  });

  it('random holds a seeded random action for a while, then draws another', () => {
    const world = makeWorld();
    const me = tank(world, 0);
    const bot = createBot('random', 7);
    const first = bot(world, me);
    world.tick = 14;
    expect(bot(world, me)).toBe(first);
    world.tick = 46;
    const later = bot(world, me);
    expect(later).not.toBe(first);
    for (const action of [first, later]) {
      expect(Math.abs(action.moveX)).toBeLessThanOrEqual(1);
      expect(Math.abs(action.turret)).toBeLessThanOrEqual(1);
    }
    world.tick = 0;
    expect(createBot('random', 7)(world, me)).toEqual(first);
  });
});

describe('rule bot: aiming and the trigger', () => {
  it('waits for its reaction time, then fires when aimed', () => {
    const world = makeWorld();
    const me = tank(world, 0);
    const enemy = tank(world, 1);
    aimAt(me, enemy);
    const bot = new RuleBot(profile({ reaction: 5 }), 1);
    expect(bot.act(world, me).fire).toBe(false);
    world.tick = 4;
    expect(bot.act(world, me).fire).toBe(false);
    world.tick = 5;
    const action = bot.act(world, me);
    expect(action.fire).toBe(true);
    expect(action.turret).toBeCloseTo(0, 6);
  });

  it('turns toward the target and holds fire while the aim is off', () => {
    const world = makeWorld();
    const me = place(world, 0, 100, 100, 1);
    const action = new RuleBot(profile({}), 1).act(world, me);
    expect(action.turret).toBe(-1);
    expect(action.fire).toBe(false);
  });

  it('holds fire while reloading or with every bullet in flight', () => {
    const world = makeWorld();
    const me = tank(world, 0);
    aimAt(me, tank(world, 1));
    const bot = new RuleBot(profile({}), 1);
    me.fireCooldown = 3;
    expect(bot.act(world, me).fire).toBe(false);
    me.fireCooldown = 0;
    for (let i = 0; i < me.spec.maxBullets; i++) {
      bullet(world, 100, 300, 0, 0, me.id);
    }
    expect(bot.act(world, me).fire).toBe(false);
  });

  it('never fires when an ally is first on the shot path (friendly fire is on)', () => {
    const world = makeWorld(OPEN, { seed: 1 }, ['rover']);
    const shooter = place(world, 1, 380, 100);
    const target = place(world, 0, 100, 100);
    aimAt(shooter, target);
    const bot = new RuleBot(profile({}), 1);
    expect(bot.act(world, shooter).fire).toBe(true);
    // An ally parked between them: same aim, no shot.
    const crowded = makeWorld(
      ['############', '#..........#', '#.P...E..E.#', '#..........#', '############'],
      { seed: 1 },
      ['rover', 'rover'],
    );
    const blocker = tank(crowded, 1);
    const gunner = place(crowded, 2, 380, 100);
    place(crowded, 0, 100, 100);
    aimAt(gunner, tank(crowded, 0));
    expect(blocker.team).toBe(gunner.team);
    expect(new RuleBot(profile({}), 1).act(crowded, gunner).fire).toBe(false);
  });

  it('holds fire when a bullet would clip a corner the line of sight misses', () => {
    const world = makeWorld(PILLAR);
    const me = place(world, 0, 100, 77);
    const enemy = place(world, 1, 380, 77);
    aimAt(me, enemy);
    expect(new RuleBot(profile({ moves: false }), 1).act(world, me).fire).toBe(false);
  });

  it('leads a moving target when its tier does', () => {
    const world = makeWorld();
    const me = tank(world, 0);
    const enemy = place(world, 1, 380, 100);
    aimAt(me, enemy);
    const leading = new RuleBot(profile({ lead: true }), 1);
    const direct = new RuleBot(profile({ lead: false }), 1);
    leading.act(world, me);
    direct.act(world, me);
    world.tick = 1;
    place(world, 1, 380, 101);
    aimAt(me, enemy);
    expect(leading.act(world, me).turret).toBeGreaterThan(0.5);
    expect(direct.act(world, me).turret).toBeCloseTo(0, 6);
  });

  it('sweeps its turret when it is a sentry with nothing in sight', () => {
    const world = makeWorld(SEALED);
    const action = new RuleBot(PROFILES.sentry, 1).act(world, tank(world, 0));
    expect(action).toEqual({ moveX: 0, moveY: 0, turret: 0.35, fire: false, mine: false });
  });
});

describe('rule bot: memory and bank shots', () => {
  it('banks a shot at the remembered position of an opponent behind a pillar', () => {
    const world = makeWorld(PILLAR);
    const me = tank(world, 0);
    // Seen above the pillar, at first.
    const enemy = place(world, 1, 380, 50);
    const bot = new RuleBot(profile({ moves: false }), 1);
    bot.act(world, me);
    // The enemy slips behind the pillar.
    world.tick = 1;
    place(world, 1, 380, 100);
    const first = bot.act(world, me);
    expect(first.fire).toBe(false);
    const angle = findBankShot(world, me, { x: 380, y: 50 });
    expect(angle).not.toBeNull();
    me.turret = angle ?? 0;
    world.tick = 2;
    expect(bot.act(world, me).fire).toBe(true);
    expect(enemy.alive).toBe(true);
  });

  it('only turns toward the remembered position when it cannot bank', () => {
    const world = makeWorld(PILLAR);
    const me = tank(world, 0);
    place(world, 1, 380, 50);
    const bot = new RuleBot(profile({ moves: false, bankShots: false }), 1);
    bot.act(world, me);
    world.tick = 1;
    place(world, 1, 380, 100);
    me.turret = 0;
    const action = bot.act(world, me);
    expect(action.fire).toBe(false);
    expect(action.turret).toBeLessThan(0);
  });

  it('gives up firing when no bank shot exists', () => {
    const world = makeWorld(SEALED);
    const me = tank(world, 0);
    const enemy = place(world, 1, 300, 100);
    const bot = new RuleBot(profile({ moves: false }), 1);
    bot.act(world, me);
    world.tick = 1;
    place(world, 1, 380, 140);
    expect(enemy.alive).toBe(true);
    expect(bot.act(world, me).fire).toBe(false);
  });
});

describe('rule bot: movement', () => {
  it('patrols waypoints when nothing is known, and keeps going', () => {
    const level = parseLevel({ id: 'sealed', name: 'S', tiles: SEALED, enemies: ['sentry'] });
    const world = createWorld(level, { seed: 3, playerKind: 'rover' });
    const bot = createBot('rover', 5);
    const start = { x: tank(world, 0).x, y: tank(world, 0).y };
    let travelled = 0;
    for (let t = 0; t < 900; t++) {
      const me = tank(world, 0);
      const before = { x: me.x, y: me.y };
      step(world, [bot(world, me)]);
      travelled += Math.abs(me.x - before.x) + Math.abs(me.y - before.y);
    }
    expect(travelled).toBeGreaterThan(600);
    expect(tank(world, 0).x).not.toBe(start.x);
  });

  it('flips its plans when it has not moved for a while', () => {
    const world = makeWorld(SEALED);
    const me = tank(world, 0);
    const bot = new RuleBot(PROFILES.rover, 1);
    const first = bot.act(world, me);
    // The world never steps: the tank cannot move, so the bot sees itself stuck.
    for (let t = 1; t <= 31; t++) {
      world.tick = t;
      bot.act(world, me);
    }
    expect(Math.hypot(first.moveX, first.moveY)).toBeCloseTo(1, 6);
  });

  it('chases the last sighting, then forgets it on arrival', () => {
    const world = makeWorld(PILLAR);
    const me = place(world, 0, 100, 60);
    place(world, 1, 380, 60);
    const bot = new RuleBot(profile({ bankShots: false, range: [0, 9999] }), 1);
    bot.act(world, me);
    world.tick = 1;
    place(world, 1, 380, 100);
    const chase = bot.act(world, me);
    expect(chase.moveX).toBeGreaterThan(0.9);
    // Standing on the remembered spot (the enemy is gone): the memory is dropped, patrol resumes.
    world.tick = 2;
    tank(world, 1).alive = false;
    place(world, 0, 380, 60);
    expect(bot.act(world, me)).toMatchObject({ moveX: 0, moveY: 0 });
    world.tick = 3;
    const patrol = bot.act(world, me);
    expect(Math.hypot(patrol.moveX, patrol.moveY)).toBeCloseTo(1, 6);
  });

  it('closes in from afar, backs off when too close, holds or strafes in between', () => {
    const world = makeWorld();
    const me = place(world, 0, 100, 140);
    place(world, 1, 420, 140);
    const holder = new RuleBot(profile({ range: [100, 200], strafe: false }), 1);
    expect(holder.act(world, me).moveX).toBeGreaterThan(0.9);
    place(world, 1, 160, 140);
    expect(holder.act(world, me).moveX).toBeLessThan(-0.9);
    place(world, 1, 250, 140);
    expect(holder.act(world, me)).toMatchObject({ moveX: 0, moveY: 0 });
    const strafer = new RuleBot(profile({ range: [100, 200], strafe: true }), 1);
    const side = strafer.act(world, me);
    expect(Math.abs(side.moveY)).toBeCloseTo(1, 6);
    // The strafe keeps its side until its time runs out.
    world.tick = 1;
    expect(strafer.act(world, me).moveY).toBe(side.moveY);
    // Later the side changes (the tank moved meanwhile, so it is not "stuck").
    world.tick = 200;
    place(world, 0, 100, 150);
    expect(Math.sign(strafer.act(world, me).moveY)).toBe(-Math.sign(side.moveY));
  });

  it('strafes the other way when a wall is on its side, and backs off only into open floor', () => {
    const world = makeWorld();
    // Against the top wall, with the enemy straight below and too close.
    const me = place(world, 0, 200, 60);
    place(world, 1, 200, 140);
    const bot = new RuleBot(profile({ range: [100, 200], strafe: true }), 1);
    const action = bot.act(world, me);
    // Backing off (up) is blocked, so it strafes sideways.
    expect(Math.abs(action.moveX)).toBeCloseTo(1, 6);
    place(world, 0, 60, 140);
    place(world, 1, 160, 140);
    world.tick = 1;
    // Backing off (left) is blocked too; the strafe side (up or down) is open.
    expect(Math.abs(bot.act(world, me).moveY)).toBeCloseTo(1, 6);
  });

  it('stays put when what it wants to reach is cut off by a ditch', () => {
    const moat = makeWorld([
      '############',
      '#......~~~.#',
      '#.P....~E~.#',
      '#......~~~.#',
      '############',
    ]);
    const action = new RuleBot(profile({ range: [0, 100] }), 1).act(moat, tank(moat, 0));
    expect(action).toMatchObject({ moveX: 0, moveY: 0 });
  });

  it('repositions when the line of fire is not clear', () => {
    const world = makeWorld(PILLAR);
    const me = place(world, 0, 100, 77);
    place(world, 1, 380, 77);
    const action = new RuleBot(profile({ range: [0, 9999] }), 1).act(world, me);
    expect(Math.hypot(action.moveX, action.moveY)).toBeCloseTo(1, 6);
  });

  it('dodges the bullets it notices, once per bullet', () => {
    const world = makeWorld();
    const me = place(world, 0, 200, 140);
    place(world, 1, 420, 140);
    const dodger = new RuleBot(profile({ dodge: 1, range: [0, 9999], strafe: false }), 1);
    bullet(world, 200, 260, 0, -4);
    expect(Math.abs(dodger.act(world, me).moveX)).toBeCloseTo(1, 6);
    world.tick = 1;
    expect(Math.abs(dodger.act(world, me).moveX)).toBeCloseTo(1, 6);
    const blind = new RuleBot(profile({ dodge: 0, range: [0, 9999], strafe: false }), 1);
    expect(blind.act(world, me)).toMatchObject({ moveX: 0, moveY: 0 });
  });

  it('forgets judged bullets once it has judged many', () => {
    const world = makeWorld();
    const me = place(world, 0, 200, 140);
    place(world, 1, 420, 140);
    const dodger = new RuleBot(profile({ dodge: 0.5, range: [0, 9999], strafe: false }), 1);
    // One bullet stays in flight the whole time; the others vanish after being judged.
    const keeper = bullet(world, 200, 270, 0, -4);
    dodger.act(world, me);
    for (let i = 1; i < 40; i++) {
      world.bullets = [keeper];
      bullet(world, 200, 200, 0, -4);
      world.tick = i;
      dodger.act(world, me);
    }
    expect(world.bullets).toHaveLength(2);
  });

  it('gets clear of mines before anything else but a bullet', () => {
    const world = makeWorld();
    const me = place(world, 0, 200, 140);
    place(world, 1, 420, 140);
    world.mines.push({ id: 99, owner: 1, team: 1, x: 240, y: 140, age: 0, alive: true });
    const bot = new RuleBot(profile({ range: [0, 9999] }), 1);
    expect(bot.act(world, me).moveX).toBeLessThan(-0.9);
    // A bullet on course still wins, with the mine's push mixed in.
    const dodger = new RuleBot(profile({ dodge: 1, range: [0, 9999] }), 1);
    bullet(world, 200, 260, 0, -4);
    const action = dodger.act(world, me);
    expect(Math.hypot(action.moveX, action.moveY)).toBeCloseTo(1, 6);
  });
});

describe('rule bot: mines', () => {
  /**
   * A warden close to an enemy in the open arena.
   *
   * @returns World, the warden's tank and its bot.
   */
  function closeQuarters(): { world: World; me: Tank; bot: RuleBot } {
    const world = makeWorld(OPEN, { seed: 1, playerKind: 'warden' });
    const me = place(world, 0, 200, 140);
    place(world, 1, 300, 140);
    return { world, me, bot: new RuleBot(profile({}), 1) };
  }

  it('drops a mine when an opponent comes close and the way back is open', () => {
    const { world, me, bot } = closeQuarters();
    expect(bot.act(world, me).mine).toBe(true);
  });

  it('keeps its mines when the opponent is far, unseen, or it has none to drop', () => {
    const far = closeQuarters();
    place(far.world, 1, 420, 140);
    expect(far.bot.act(far.world, far.me).mine).toBe(false);
    const cooling = closeQuarters();
    cooling.me.mineCooldown = MINE_COOLDOWN_TICKS;
    expect(cooling.bot.act(cooling.world, cooling.me).mine).toBe(false);
    const empty = closeQuarters();
    for (let i = 0; i < empty.me.spec.maxMines; i++) {
      empty.world.mines.push({ id: 90 + i, owner: 0, team: 0, x: 60, y: 60, age: 0, alive: true });
    }
    expect(empty.bot.act(empty.world, empty.me).mine).toBe(false);
    const hidden = makeWorld(PILLAR, { seed: 1, playerKind: 'warden' });
    expect(new RuleBot(profile({}), 1).act(hidden, tank(hidden, 0)).mine).toBe(false);
    const unarmed = closeQuarters();
    expect(new RuleBot(PROFILES.lancer, 1).act(unarmed.world, unarmed.me).mine).toBe(false);
  });

  it('does not mine next to an ally, another mine, or with its back to a wall', () => {
    const allied = makeWorld(
      [
        '############',
        '#..........#',
        '#..........#',
        '#.....E..E.#',
        '#.P........#',
        '############',
      ],
      { seed: 1, playerKind: 'warden' },
      ['warden', 'warden'],
    );
    const gunner = place(allied, 2, 300, 140);
    place(allied, 1, 330, 180);
    place(allied, 0, 200, 140);
    expect(new RuleBot(profile({}), 1).act(allied, gunner).mine).toBe(false);
    const mined = closeQuarters();
    mined.world.mines.push({ id: 99, owner: 1, team: 1, x: 150, y: 140, age: 0, alive: false });
    expect(mined.bot.act(mined.world, mined.me).mine).toBe(true);
    const crowded = closeQuarters();
    crowded.world.mines.push({ id: 99, owner: 1, team: 1, x: 160, y: 140, age: 0, alive: true });
    expect(crowded.bot.act(crowded.world, crowded.me).mine).toBe(false);
    const cornered = closeQuarters();
    place(cornered.world, 0, 60, 140);
    place(cornered.world, 1, 160, 140);
    expect(cornered.bot.act(cornered.world, cornered.me).mine).toBe(false);
  });
});

describe('rule bots in matches', () => {
  it('plays the same match twice from the same seeds', () => {
    const play = (): string => {
      const world = createWorld(
        parseLevel({ id: 'mirror', name: 'M', tiles: MIRROR, enemies: ['lancer'] }),
        { seed: 9, playerKind: 'warden' },
      );
      return runMatch(world, [createBot('warden', 1), createBot('lancer', 2)], { maxTicks: 2000 })
        .hash;
    };
    expect(play()).toBe(play());
  });

  it('rank stronger tiers above weaker ones, playing both sides', () => {
    const beats = (strong: BrainName, weak: BrainName): number => {
      const one = series(strong, weak, 8);
      const other = series(weak, strong, 8);
      return (one.a + other.b) / 16;
    };
    expect(beats('rover', 'sentry')).toBeGreaterThanOrEqual(0.75);
    expect(beats('lancer', 'rover')).toBeGreaterThanOrEqual(0.75);
    expect(beats('warden', 'sentry')).toBeGreaterThanOrEqual(0.75);
    expect(beats('warden', 'lancer')).toBeGreaterThan(0.5);
  });

  it('never lose to a tank that does nothing', () => {
    for (const brain of RULE_BRAINS) {
      expect(series('idle', brain, 6).a).toBe(0);
    }
  });

  it('give neither side of a mirrored arena an edge', () => {
    for (const brain of ['warden', 'lancer'] as const) {
      const { a, b } = series(brain, brain, 16);
      const share = a / (a + b);
      expect(share).toBeGreaterThanOrEqual(1 / 3);
      expect(share).toBeLessThanOrEqual(2 / 3);
    }
  });
});
