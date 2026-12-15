/**
 * State and input types of the simulation.
 *
 * @remarks
 * Everything here is plain data: a world can be hashed, copied and replayed. Ids are assigned in
 * creation order from one counter, and every array is kept in id order, so iteration order (and
 * therefore the result of a tick) never depends on anything but the state.
 *
 * @packageDocumentation
 */

import type { Level } from './level.ts';
import type { Rng } from './rng.ts';
import type { TankKind, TankSpec } from './specs.ts';

/** Team of the human player (and of the rule bot that stands in for it in training). */
export const PLAYER_TEAM = 0;
/** Team of the enemies. */
export const ENEMY_TEAM = 1;

/** What a tank's driver asks for in one tick. Values outside the ranges are clamped. */
export interface Action {
  /** Desired movement, world X; the vector (moveX, moveY) is clamped to length 1. */
  readonly moveX: number;
  /** Desired movement, world Y. */
  readonly moveY: number;
  /** Turret rotation as a fraction of the chassis turret speed, in [-1, 1] (positive = clockwise on screen). */
  readonly turret: number;
  /** Fire a bullet if the gun is ready. */
  readonly fire: boolean;
  /** Drop a mine if one is available. */
  readonly mine: boolean;
}

/** The action that does nothing. */
export const IDLE: Action = Object.freeze({
  moveX: 0,
  moveY: 0,
  turret: 0,
  fire: false,
  mine: false,
});

/** Per-tank counters, used by fitness functions and match summaries. */
export interface TankStats {
  /** Bullets fired. */
  shots: number;
  /** Mines placed. */
  minesPlaced: number;
  /** Enemies destroyed. */
  kills: number;
  /** Allies destroyed (friendly fire). */
  friendlyKills: number;
  /** 1 if the tank destroyed itself, else 0. */
  selfKills: number;
  /** Tick of death, or `null` while alive. */
  diedAt: number | null;
  /** Id of the tank whose bullet or mine destroyed this one, or `null`. */
  killedBy: number | null;
}

/** A tank. */
export interface Tank {
  /** Id, also the index in `World.tanks`. */
  readonly id: number;
  /** Team: {@link PLAYER_TEAM} or {@link ENEMY_TEAM}. */
  readonly team: number;
  /** Chassis name. */
  readonly kind: TankKind;
  /** Chassis performance. */
  readonly spec: TankSpec;
  /** Centre X. */
  x: number;
  /** Centre Y. */
  y: number;
  /** Hull angle in radians (follows the movement direction). */
  hull: number;
  /** Turret angle in radians (where bullets go). */
  turret: number;
  /** `false` once destroyed. */
  alive: boolean;
  /** Ticks until the gun can fire again. */
  fireCooldown: number;
  /** Ticks until another mine can be placed. */
  mineCooldown: number;
  /** Counters. */
  readonly stats: TankStats;
}

/** A bullet in flight. */
export interface Bullet {
  /** Unique id. */
  readonly id: number;
  /** Id of the tank that fired it. */
  readonly owner: number;
  /** Team of that tank. */
  readonly team: number;
  /** Centre X. */
  x: number;
  /** Centre Y. */
  y: number;
  /** Centre X at the start of the current tick (for swept collisions). */
  prevX: number;
  /** Centre Y at the start of the current tick. */
  prevY: number;
  /** Velocity X in units per tick. */
  vx: number;
  /** Velocity Y in units per tick. */
  vy: number;
  /** Bounces so far. */
  bounces: number;
  /** Bounces allowed; one more and the bullet is gone. */
  readonly maxBounces: number;
  /** `false` once it hit something or expired. */
  alive: boolean;
}

/** A mine on the field. */
export interface Mine {
  /** Unique id. */
  readonly id: number;
  /** Id of the tank that placed it. */
  readonly owner: number;
  /** Team of that tank. */
  readonly team: number;
  /** Centre X. */
  readonly x: number;
  /** Centre Y. */
  readonly y: number;
  /** Ticks since placement. */
  age: number;
  /** `false` once exploded. */
  alive: boolean;
}

/** How a tank was destroyed. */
export type DeathCause = 'bullet' | 'mine';

/** Something that happened during a tick, for the renderer, sounds and statistics. */
export type GameEvent =
  | {
      readonly type: 'fire';
      readonly tank: number;
      readonly bullet: number;
      readonly x: number;
      readonly y: number;
    }
  | { readonly type: 'bounce'; readonly bullet: number; readonly x: number; readonly y: number }
  | {
      readonly type: 'bullet-expired';
      readonly bullet: number;
      readonly x: number;
      readonly y: number;
    }
  | {
      readonly type: 'bullet-clash';
      readonly a: number;
      readonly b: number;
      readonly x: number;
      readonly y: number;
    }
  | {
      readonly type: 'mine-placed';
      readonly tank: number;
      readonly mine: number;
      readonly x: number;
      readonly y: number;
    }
  | {
      readonly type: 'mine-exploded';
      readonly mine: number;
      readonly x: number;
      readonly y: number;
    }
  | { readonly type: 'crate-destroyed'; readonly col: number; readonly row: number }
  | {
      readonly type: 'kill';
      readonly killer: number;
      readonly victim: number;
      readonly cause: DeathCause;
      readonly friendly: boolean;
      readonly self: boolean;
      readonly x: number;
      readonly y: number;
    };

/** The whole simulation state. */
export interface World {
  /** The level being played (never mutated). */
  readonly level: Level;
  /** Current tiles: a copy of the level's, crates turn to floor when blown up. */
  readonly tiles: Uint8Array;
  /** Ticks simulated so far. */
  tick: number;
  /** Seeded generator; part of the state. */
  readonly rng: Rng;
  /** Every tank, alive or not, indexed by id. */
  readonly tanks: Tank[];
  /** Bullets in flight, in id order. */
  bullets: Bullet[];
  /** Mines on the field, in id order. */
  mines: Mine[];
  /** Events of the last tick. */
  events: GameEvent[];
  /** Next id for a bullet or mine. */
  nextId: number;
}
