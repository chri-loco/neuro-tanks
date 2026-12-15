/**
 * Fixed constants of the simulation and the chassis of every tank kind.
 *
 * @remarks
 * Distances are in world units (1 unit = 1 canvas pixel, a tile is 40), speeds in units per
 * second, durations in ticks of a fixed 60 Hz step. A kind is a chassis (speed, gun, mines); who
 * drives it (the human, a rule bot or a network) is decided outside the engine.
 *
 * @packageDocumentation
 */

/** Simulation steps per second. */
export const TICK_RATE = 60;
/** Seconds per step. */
export const DT = 1 / TICK_RATE;
/** Side of a tile in world units. */
export const TILE_SIZE = 40;

/** Collision radius of a tank. */
export const TANK_RADIUS = 14;
/** Collision radius of a bullet. */
export const BULLET_RADIUS = 4;
/** Collision radius of a mine (bullets that touch it set it off). */
export const MINE_RADIUS = 8;
/** An armed mine goes off when a tank's centre comes this close. */
export const MINE_TRIGGER_RADIUS = 36;
/** Everything whose centre is within this distance of a blast is destroyed. */
export const MINE_BLAST_RADIUS = 72;
/** Ticks after placement before proximity can set a mine off (time for its owner to drive away). */
export const MINE_ARM_TICKS = 60;
/** Ticks after placement when a mine explodes on its own. */
export const MINE_FUSE_TICKS = 600;
/** Ticks between two mine placements by the same tank. */
export const MINE_COOLDOWN_TICKS = 30;
/** Random offset (± units) applied to every spawn point, seeded, so matches differ by seed. */
export const SPAWN_JITTER = 6;

/** Every tank chassis. `player` is the human's; the others are enemy chassis. */
export const TANK_KINDS = ['player', 'sentry', 'rover', 'lancer', 'warden', 'neuro'] as const;

/** Name of a tank chassis. */
export type TankKind = (typeof TANK_KINDS)[number];

/** Performance of a chassis. */
export interface TankSpec {
  /** Top speed in units per second (0 = a fixed turret). */
  readonly speed: number;
  /** Hull rotation speed toward the movement direction, in radians per second. */
  readonly hullTurnSpeed: number;
  /** Turret rotation speed, in radians per second. */
  readonly turretSpeed: number;
  /** Bullet speed in units per second. */
  readonly bulletSpeed: number;
  /** How many times a bullet may bounce off walls before it disappears. */
  readonly maxBounces: number;
  /** Bullets of this tank allowed in flight at once. */
  readonly maxBullets: number;
  /** Ticks between two shots. */
  readonly fireCooldown: number;
  /** Mines of this tank allowed on the field at once. */
  readonly maxMines: number;
}

/** Chassis table. `neuro` is the chassis every evolved network drives, in training and in the game. */
export const TANK_SPECS: Readonly<Record<TankKind, TankSpec>> = {
  player: {
    speed: 110,
    hullTurnSpeed: 9,
    turretSpeed: 7,
    bulletSpeed: 260,
    maxBounces: 1,
    maxBullets: 5,
    fireCooldown: 18,
    maxMines: 2,
  },
  sentry: {
    speed: 0,
    hullTurnSpeed: 0,
    turretSpeed: 1.6,
    bulletSpeed: 200,
    maxBounces: 1,
    maxBullets: 1,
    fireCooldown: 90,
    maxMines: 0,
  },
  rover: {
    speed: 70,
    hullTurnSpeed: 6,
    turretSpeed: 2.2,
    bulletSpeed: 200,
    maxBounces: 1,
    maxBullets: 1,
    fireCooldown: 72,
    maxMines: 0,
  },
  lancer: {
    speed: 85,
    hullTurnSpeed: 7,
    turretSpeed: 3,
    bulletSpeed: 340,
    maxBounces: 0,
    maxBullets: 2,
    fireCooldown: 48,
    maxMines: 0,
  },
  warden: {
    speed: 100,
    hullTurnSpeed: 8,
    turretSpeed: 3.5,
    bulletSpeed: 260,
    maxBounces: 2,
    maxBullets: 3,
    fireCooldown: 36,
    maxMines: 2,
  },
  neuro: {
    speed: 100,
    hullTurnSpeed: 8,
    turretSpeed: 3.5,
    bulletSpeed: 260,
    maxBounces: 1,
    maxBullets: 3,
    fireCooldown: 36,
    maxMines: 2,
  },
};

/**
 * Whether a string names a tank chassis.
 *
 * @param value - Candidate name.
 * @returns `true` if it is one of {@link TANK_KINDS}.
 */
export function isTankKind(value: unknown): value is TankKind {
  return typeof value === 'string' && (TANK_KINDS as readonly string[]).includes(value);
}
