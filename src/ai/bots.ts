/**
 * Rule bots: the hand-written enemies of the game, the stand-ins for the human in training, and the
 * baselines of the evaluation.
 *
 * @remarks
 * Four tiers share one rule engine and differ by a {@link BrainProfile}:
 *
 * - **Sentry**: does not move; turns its turret toward what it sees and fires slowly, with a long
 *   reaction time and a wide aim error.
 * - **Rover**: patrols random waypoints, closes in on what it sees or last saw, fires direct shots.
 * - **Lancer**: dodges incoming bullets, keeps its distance while strafing, leads moving targets.
 * - **Warden**: everything above, plus bank shots at a remembered position and mines dropped when
 *   an opponent comes close.
 *
 * Plus two baselines: `idle` (never acts) and `random` (holds a random action for a while).
 *
 * Every tier obeys the same honesty and team rules: it knows an opponent only through line of
 * sight and a fading memory ({@link TargetMemory}), and it never fires when the traced shot would
 * hit an ally or itself (friendly fire is on). Each bot draws from its own seeded {@link Rng}, never
 * from the world's, so adding or removing a bot does not change the rest of the match.
 *
 * @packageDocumentation
 */

import type { Point } from '../engine/level.ts';
import type { Controller } from '../engine/match.ts';
import { angleDelta, distSq, length } from '../engine/math.ts';
import { minesOnField } from '../engine/mines.ts';
import { bulletsInFlight } from '../engine/projectiles.ts';
import { Rng } from '../engine/rng.ts';
import { MINE_BLAST_RADIUS } from '../engine/specs.ts';
import type { TankKind } from '../engine/specs.ts';
import { traceShot } from '../engine/trace.ts';
import { IDLE } from '../engine/types.ts';
import type { Action, Tank, World } from '../engine/types.ts';
import {
  angleTo,
  BANK_HIT_RADIUS,
  findBankShot,
  isSafeShot,
  leadPoint,
  pathPassesNear,
  turretCommand,
} from './aim.ts';
import {
  dodgeDirection,
  escapeDirection,
  incomingThreat,
  isOpen,
  mineAvoidance,
} from './danger.ts';
import { flowField, randomWaypoint, steer, tileOf } from './navigation.ts';
import type { FlowField } from './navigation.ts';
import { alliesOf, clearShot, nearestVisibleEnemy, TargetMemory } from './perception.ts';
import type { Sighting } from './perception.ts';

/** Names of the rule tiers. */
export const RULE_BRAINS = ['sentry', 'rover', 'lancer', 'warden'] as const;
/** A rule tier. */
export type RuleBrain = (typeof RULE_BRAINS)[number];
/** Every bot brain: the rule tiers and the two baselines. */
export const BRAINS = ['idle', 'random', ...RULE_BRAINS] as const;
/** A bot brain. */
export type BrainName = (typeof BRAINS)[number];

/** What distinguishes one rule tier from another. */
export interface BrainProfile {
  /** Ticks an opponent must stay visible before the first shot at it. */
  readonly reaction: number;
  /** Largest aim error in radians, drawn again after every shot. */
  readonly aimNoise: number;
  /** Fire when the turret is within this angle of the (noisy) aim. */
  readonly aimTolerance: number;
  /** Aim ahead of a moving target. */
  readonly lead: boolean;
  /** Drive at all (a sentry is a fixed turret). */
  readonly moves: boolean;
  /** Chance of noticing, and sidestepping, each bullet on course to hit it (0 = never dodges). */
  readonly dodge: number;
  /** Search bounce shots at a remembered position when nothing is visible. */
  readonly bankShots: boolean;
  /** Drop mines when an opponent comes close. */
  readonly mines: boolean;
  /** Preferred distance band to a visible opponent: closer backs off, farther closes in. */
  readonly range: readonly [number, number];
  /** Move sideways while inside the preferred band. */
  readonly strafe: boolean;
  /** Ticks a sighting is remembered. */
  readonly memory: number;
}

/** The four rule tiers, weakest first. */
export const PROFILES: Readonly<Record<RuleBrain, BrainProfile>> = {
  sentry: {
    reaction: 40,
    aimNoise: 0.12,
    aimTolerance: 0.06,
    lead: false,
    moves: false,
    dodge: 0,
    bankShots: false,
    mines: false,
    range: [0, Infinity],
    strafe: false,
    memory: 90,
  },
  rover: {
    reaction: 24,
    aimNoise: 0.08,
    aimTolerance: 0.06,
    lead: false,
    moves: true,
    dodge: 0,
    bankShots: false,
    mines: false,
    range: [120, 260],
    strafe: false,
    memory: 180,
  },
  lancer: {
    reaction: 12,
    aimNoise: 0.03,
    aimTolerance: 0.04,
    lead: true,
    moves: true,
    dodge: 0.55,
    bankShots: false,
    mines: false,
    range: [180, 340],
    strafe: true,
    memory: 240,
  },
  warden: {
    reaction: 6,
    aimNoise: 0.02,
    aimTolerance: 0.04,
    lead: true,
    moves: true,
    dodge: 0.75,
    bankShots: true,
    mines: true,
    range: [120, 280],
    strafe: true,
    memory: 300,
  },
};

/** Look-ahead, in ticks, for bullets worth dodging. */
const DODGE_HORIZON = 40;
/** Ticks between two bank-shot searches. */
const BANK_INTERVAL = 10;
/** Ticks after which a path field is rebuilt even if the goal did not change (crates vanish). */
const FIELD_TTL = 60;
/** Ticks between two "am I stuck?" checks. */
const STUCK_INTERVAL = 30;
/** Moving less than this between two checks while trying to move means stuck. */
const STUCK_DISTANCE = 4;
/** Reaching a waypoint or a last-seen spot within this distance counts as arrived. */
const ARRIVED = 24;
/** Minimum path length of a patrol waypoint, in tiles. */
const PATROL_MIN_STEPS = 6;
/** A warden drops a mine when a visible opponent is this close (squared distance). */
const MINE_TRIGGER_DIST_SQ = 150 * 150;
/** No mine is dropped this close to another mine (squared distance). */
const MINE_SPACING_SQ = 60 * 60;
/** No mine is dropped this close to an ally (squared distance). */
const MINE_ALLY_CLEARANCE_SQ = (MINE_BLAST_RADIUS + 24) * (MINE_BLAST_RADIUS + 24);
/** Bullets remembered by the dodge decision before the forgotten ones are pruned. */
const NOTICED_LIMIT = 32;
/** Weight of mine avoidance against the other movement goals. */
const MINE_AVOID_WEIGHT = 2;
/** Shortest and longest strafe in one direction, in ticks. */
const STRAFE_TICKS: readonly [number, number] = [40, 100];
/** Turret sweep of a sentry that sees nothing, as a fraction of its turret speed. */
const SENTRY_SWEEP = 0.35;

/**
 * Unit vector of (x, y), or the zero vector when it is too short to have a direction.
 *
 * @param x - X component.
 * @param y - Y component.
 * @returns The normalised vector.
 */
function unit(x: number, y: number): Point {
  const len = length(x, y);
  return len < 1e-9 ? { x: 0, y: 0 } : { x: x / len, y: y / len };
}

/** The state and decision rules of one rule-bot driver. */
export class RuleBot {
  /** The tier. */
  private readonly profile: BrainProfile;
  /** The bot's own generator. */
  private readonly rng: Rng;
  /** Last sighting of an opponent. */
  private readonly memory: TargetMemory;
  /** Tick since which the current opponent has been continuously visible. */
  private sightedSince: number | null = null;
  /** Aim error of the next shot. */
  private noise = 0;
  /** Path field in use and its build tick. */
  private field: { readonly flow: FlowField; readonly built: number } | null = null;
  /** Current patrol waypoint. */
  private waypoint: Point | null = null;
  /** +1 or -1: side of the current strafe, and the tick it changes. */
  private strafeSign = 1;
  private strafeUntil = 0;
  /** Cached bank-shot angle and the tick of the next search. */
  private bankAngle: number | null = null;
  private nextBankSearch = 0;
  /** Bullets already judged: `true` if the bot noticed it and will dodge it. */
  private readonly noticed = new Map<number, boolean>();
  /** Position at the last stuck check. */
  private lastCheck: { readonly x: number; readonly y: number; readonly tick: number } | null =
    null;

  /**
   * Create a driver.
   *
   * @param profile - Its tier.
   * @param seed - Seed of its generator.
   */
  constructor(profile: BrainProfile, seed: number) {
    this.profile = profile;
    this.rng = new Rng(seed);
    this.memory = new TargetMemory(profile.memory);
    this.noise = this.rng.nextRange(-profile.aimNoise, profile.aimNoise);
  }

  /**
   * Decide this tick's action.
   *
   * @param world - The world.
   * @param tank - The tank this bot drives.
   * @returns The action.
   */
  act(world: World, tank: Tank): Action {
    const visible = nearestVisibleEnemy(world, tank);
    let sighting: Sighting | null;
    if (visible === null) {
      this.sightedSince = null;
      sighting = this.memory.recall(world.tick);
    } else {
      sighting = this.memory.see(visible, world.tick);
      this.sightedSince ??= world.tick;
    }
    const { turret, fire } = this.aim(world, tank, visible, sighting);
    const move = this.profile.moves ? this.move(world, tank, visible, sighting) : { x: 0, y: 0 };
    return { moveX: move.x, moveY: move.y, turret, fire, mine: this.mine(world, tank, visible) };
  }

  /**
   * Turret and trigger.
   *
   * @param world - The world.
   * @param tank - The tank.
   * @param visible - Nearest visible opponent, or `null`.
   * @param sighting - Fresh memory of an opponent, or `null`.
   * @returns Turret command and whether to fire.
   */
  private aim(
    world: World,
    tank: Tank,
    visible: Tank | null,
    sighting: Sighting | null,
  ): { turret: number; fire: boolean } {
    let desired: number | null = null;
    let bankTarget: Sighting | null = null;
    if (visible !== null) {
      // A visible opponent was just recorded, so the sighting is its own.
      const { vx, vy } = sighting as Sighting;
      const target = this.profile.lead ? leadPoint(tank, visible, vx, vy) : visible;
      desired = angleTo(tank, target) + this.noise;
      this.bankAngle = null;
    } else if (sighting !== null) {
      if (this.profile.bankShots && world.tick >= this.nextBankSearch) {
        this.bankAngle = findBankShot(world, tank, sighting);
        this.nextBankSearch = world.tick + BANK_INTERVAL;
      }
      bankTarget = this.bankAngle === null ? null : sighting;
      desired = this.bankAngle ?? angleTo(tank, sighting);
    }
    if (desired === null) {
      // Nothing to aim at: a sentry sweeps, a mover looks where it drives.
      return {
        turret: this.profile.moves ? turretCommand(tank, tank.hull) : SENTRY_SWEEP,
        fire: false,
      };
    }
    const turret = turretCommand(tank, desired);
    const fire = this.shouldFire(world, tank, desired, visible, bankTarget);
    if (fire) {
      this.noise = this.rng.nextRange(-this.profile.aimNoise, this.profile.aimNoise);
    }
    return { turret, fire };
  }

  /**
   * The trigger rule: gun ready, reaction time over, aim close enough, shot safe for the team.
   *
   * @param world - The world.
   * @param tank - The tank.
   * @param desired - Angle the bot is aiming at.
   * @param visible - Nearest visible opponent, or `null`.
   * @param bankTarget - Remembered position a bank shot is aimed at, or `null`.
   * @returns Whether to fire this tick.
   */
  private shouldFire(
    world: World,
    tank: Tank,
    desired: number,
    visible: Tank | null,
    bankTarget: Sighting | null,
  ): boolean {
    if (tank.fireCooldown > 0 || bulletsInFlight(world, tank.id) >= tank.spec.maxBullets) {
      return false;
    }
    if (visible !== null) {
      // `act` sets sightedSince whenever an opponent is visible.
      const reacted = world.tick - (this.sightedSince as number) >= this.profile.reaction;
      const aimed = Math.abs(angleDelta(tank.turret, desired)) <= this.profile.aimTolerance;
      return (
        reacted && aimed && clearShot(world, tank, visible) && isSafeShot(traceShot(world, tank))
      );
    }
    if (bankTarget === null) {
      return false;
    }
    const trace = traceShot(world, tank);
    return isSafeShot(trace) && pathPassesNear(trace.points, bankTarget, BANK_HIT_RADIUS);
  }

  /**
   * Movement: dodge, engage, chase the last sighting, or patrol; then keep away from mines.
   *
   * @param world - The world.
   * @param tank - The tank.
   * @param visible - Nearest visible opponent, or `null`.
   * @param sighting - Fresh memory of an opponent, or `null`.
   * @returns The movement vector.
   */
  private move(world: World, tank: Tank, visible: Tank | null, sighting: Sighting | null): Point {
    this.checkStuck(world, tank);
    const threat = incomingThreat(world, tank, DODGE_HORIZON);
    const avoid = mineAvoidance(world, tank);
    let move: Point;
    if (threat !== null && this.notices(world, threat.bullet)) {
      const dodge = dodgeDirection(world, tank, threat);
      move = { x: dodge.x + avoid.x * MINE_AVOID_WEIGHT, y: dodge.y + avoid.y * MINE_AVOID_WEIGHT };
    } else if (avoid.x !== 0 || avoid.y !== 0) {
      // Too close to a mine: getting clear comes before anything else but a bullet.
      move = escapeDirection(world, tank, unit(avoid.x, avoid.y));
    } else if (visible !== null) {
      move = this.engage(world, tank, visible);
    } else if (sighting !== null) {
      if (distSq(tank.x, tank.y, sighting.x, sighting.y) < ARRIVED * ARRIVED) {
        this.memory.forget();
      }
      move = this.pathTo(world, tank, sighting);
    } else {
      move = this.patrol(world, tank);
    }
    return unit(move.x, move.y);
  }

  /**
   * Whether the bot notices a bullet on course to hit it; decided once per bullet, by the tier's
   * dodge chance.
   *
   * @param world - The world (to forget bullets that are gone).
   * @param bullet - Bullet id.
   * @returns `true` if the bot dodges it.
   */
  private notices(world: World, bullet: number): boolean {
    let noticed = this.noticed.get(bullet);
    if (noticed === undefined) {
      if (this.noticed.size >= NOTICED_LIMIT) {
        const live = new Set(world.bullets.map((b) => b.id));
        for (const id of this.noticed.keys()) {
          if (!live.has(id)) {
            this.noticed.delete(id);
          }
        }
      }
      noticed = this.rng.nextFloat() < this.profile.dodge;
      this.noticed.set(bullet, noticed);
    }
    return noticed;
  }

  /**
   * Movement against a visible opponent: close in, back off or strafe to stay in range.
   *
   * @param world - The world.
   * @param tank - The tank.
   * @param enemy - The opponent.
   * @returns The movement vector.
   */
  private engage(world: World, tank: Tank, enemy: Tank): Point {
    const [near, far] = this.profile.range;
    const away = unit(tank.x - enemy.x, tank.y - enemy.y);
    const dist = length(tank.x - enemy.x, tank.y - enemy.y);
    if (dist > far || !clearShot(world, tank, enemy)) {
      return this.pathTo(world, tank, enemy);
    }
    if (dist < near && isOpen(world, tank, away)) {
      return away;
    }
    if (!this.profile.strafe) {
      return { x: 0, y: 0 };
    }
    let side = { x: -away.y * this.strafeSign, y: away.x * this.strafeSign };
    if (world.tick >= this.strafeUntil || !isOpen(world, tank, side)) {
      this.strafeSign = -this.strafeSign;
      this.strafeUntil =
        world.tick + this.rng.nextInt(STRAFE_TICKS[1] - STRAFE_TICKS[0]) + STRAFE_TICKS[0];
      side = { x: -side.x, y: -side.y };
    }
    return side;
  }

  /**
   * Movement toward a point along a path field, rebuilt when the goal tile changes or it is stale.
   *
   * @param world - The world.
   * @param tank - The tank.
   * @param goal - Where to go.
   * @returns The movement vector (zero once there or when unreachable).
   */
  private pathTo(world: World, tank: Tank, goal: Point): Point {
    const { col, row } = tileOf(goal);
    const current = this.field;
    let flow: FlowField;
    if (
      current?.flow.goalCol === col &&
      current.flow.goalRow === row &&
      world.tick - current.built <= FIELD_TTL
    ) {
      flow = current.flow;
    } else {
      flow = flowField(world, col, row);
      this.field = { flow, built: world.tick };
    }
    return steer(flow, tank) ?? { x: 0, y: 0 };
  }

  /**
   * Movement when nothing is known: head for a random reachable waypoint, pick a new one on arrival.
   *
   * @param world - The world.
   * @param tank - The tank.
   * @returns The movement vector.
   */
  private patrol(world: World, tank: Tank): Point {
    if (
      this.waypoint === null ||
      distSq(tank.x, tank.y, this.waypoint.x, this.waypoint.y) < ARRIVED * ARRIVED
    ) {
      const { col, row } = tileOf(tank);
      this.waypoint = randomWaypoint(flowField(world, col, row), this.rng, PATROL_MIN_STEPS);
    }
    return this.pathTo(world, tank, this.waypoint);
  }

  /**
   * Every few ticks, drop the waypoint and flip the strafe if the tank has barely moved.
   *
   * @param world - The world.
   * @param tank - The tank.
   */
  private checkStuck(world: World, tank: Tank): void {
    const last = this.lastCheck;
    if (last !== null && world.tick - last.tick < STUCK_INTERVAL) {
      return;
    }
    if (last !== null && distSq(tank.x, tank.y, last.x, last.y) < STUCK_DISTANCE * STUCK_DISTANCE) {
      this.waypoint = null;
      this.strafeSign = -this.strafeSign;
    }
    this.lastCheck = { x: tank.x, y: tank.y, tick: world.tick };
  }

  /**
   * The mine rule: a close visible opponent, a mine available, a way out behind, no ally and no
   * other mine nearby.
   *
   * @param world - The world.
   * @param tank - The tank.
   * @param visible - Nearest visible opponent, or `null`.
   * @returns Whether to drop a mine this tick.
   */
  private mine(world: World, tank: Tank, visible: Tank | null): boolean {
    if (!this.profile.mines || visible === null || tank.mineCooldown > 0) {
      return false;
    }
    if (minesOnField(world, tank.id) >= tank.spec.maxMines) {
      return false;
    }
    const close = distSq(tank.x, tank.y, visible.x, visible.y) < MINE_TRIGGER_DIST_SQ;
    const canLeave = isOpen(world, tank, unit(tank.x - visible.x, tank.y - visible.y));
    const allyNear = alliesOf(world, tank).some(
      (ally) => distSq(tank.x, tank.y, ally.x, ally.y) < MINE_ALLY_CLEARANCE_SQ,
    );
    const mineNear = world.mines.some(
      (other) => other.alive && distSq(tank.x, tank.y, other.x, other.y) < MINE_SPACING_SQ,
    );
    return close && canLeave && !allyNear && !mineNear;
  }
}

/**
 * A driver that holds a random action for 15–45 ticks at a time; a baseline, not an opponent.
 *
 * @param seed - Seed of its generator.
 * @returns The controller.
 */
function randomController(seed: number): Controller {
  const rng = new Rng(seed);
  let current: Action = IDLE;
  let until = 0;
  return (world) => {
    if (world.tick >= until) {
      current = {
        moveX: rng.nextRange(-1, 1),
        moveY: rng.nextRange(-1, 1),
        turret: rng.nextRange(-1, 1),
        fire: rng.nextFloat() < 0.3,
        mine: rng.nextFloat() < 0.05,
      };
      until = world.tick + 15 + rng.nextInt(31);
    }
    return current;
  };
}

/**
 * Create a bot driver.
 *
 * @remarks
 * The returned controller keeps state (memory, waypoints, cooldown of its searches): use one per
 * tank and per match.
 *
 * @param brain - Which bot.
 * @param seed - Seed of the bot's own generator.
 * @returns A controller for one tank.
 */
export function createBot(brain: BrainName, seed: number): Controller {
  if (brain === 'idle') {
    return () => IDLE;
  }
  if (brain === 'random') {
    return randomController(seed);
  }
  const bot = new RuleBot(PROFILES[brain], seed);
  return (world, tank) => bot.act(world, tank);
}

/**
 * The rule tier that drives a chassis by default.
 *
 * @remarks
 * Each enemy chassis has its own tier. The `player` chassis (a stand-in for the human) and the
 * `neuro` chassis (when no network is loaded) fall back to the strongest tier, the warden.
 *
 * @param kind - Chassis.
 * @returns The tier.
 */
export function brainForKind(kind: TankKind): RuleBrain {
  return kind === 'player' || kind === 'neuro' ? 'warden' : kind;
}
