/**
 * Creating a world from a level and advancing it by one fixed tick.
 *
 * @remarks
 * Order inside {@link step}: cooldowns and movement of every tank (id order), tank separation,
 * shots and mines, bullet flight, then contacts resolved simultaneously (bullet clashes, bullet
 * hits, mines aged and triggered, chained blasts), deaths applied, spent bullets and mines removed.
 * The world's RNG is drawn only in {@link createWorld} (spawn jitter and starting turret angles), so
 * a seed changes the opening of a match and nothing else.
 *
 * @packageDocumentation
 */

import { applyDeaths, resolveBulletHits } from './combat.ts';
import type { Deaths } from './combat.ts';
import type { Level, Point } from './level.ts';
import { atan2, PI } from './math.ts';
import { ageMines, detonate, tryPlaceMine } from './mines.ts';
import { moveBullet, tryFire } from './projectiles.ts';
import { Rng } from './rng.ts';
import { SPAWN_JITTER, TANK_SPECS } from './specs.ts';
import type { TankKind } from './specs.ts';
import { moveTank, separateTanks, tickCooldowns } from './tanks.ts';
import { ENEMY_TEAM, IDLE, PLAYER_TEAM } from './types.ts';
import type { Action, Tank, World } from './types.ts';

/** How to populate a world. */
export interface WorldOptions {
  /** Seed of the world's RNG. */
  readonly seed: number;
  /** Chassis for the `P` spawn (default `player`). */
  readonly playerKind?: TankKind;
  /** Chassis for every `E` spawn, overriding the level's list (e.g. `neuro` for evolved enemies). */
  readonly enemyKind?: TankKind;
}

/**
 * Build a tank at a jittered spawn point, its turret facing a target.
 *
 * @param rng - World RNG (two draws for the jitter).
 * @param id - Tank id.
 * @param team - Team.
 * @param kind - Chassis.
 * @param spawn - Spawn tile centre.
 * @param facing - Point the turret starts aimed at.
 * @returns The new tank.
 */
function spawnTank(
  rng: Rng,
  id: number,
  team: number,
  kind: TankKind,
  spawn: Point,
  facing: Point,
): Tank {
  const x = spawn.x + rng.nextRange(-SPAWN_JITTER, SPAWN_JITTER);
  const y = spawn.y + rng.nextRange(-SPAWN_JITTER, SPAWN_JITTER);
  const turret = atan2(facing.y - y, facing.x - x);
  return {
    id,
    team,
    kind,
    spec: TANK_SPECS[kind],
    x,
    y,
    hull: rng.nextFloat() < 0.5 ? 0 : PI / 2,
    turret,
    alive: true,
    fireCooldown: 0,
    mineCooldown: 0,
    stats: {
      shots: 0,
      minesPlaced: 0,
      kills: 0,
      friendlyKills: 0,
      selfKills: 0,
      diedAt: null,
      killedBy: null,
    },
  };
}

/**
 * Create the starting world of a level.
 *
 * @remarks
 * Tank 0 is the player's side (team {@link PLAYER_TEAM}) at `P`; tanks 1… are enemies (team
 * {@link ENEMY_TEAM}) at the `E` spawns in reading order. Every turret starts aimed at the
 * opposing side's first tank.
 *
 * @param level - A validated level.
 * @param options - Seed and optional chassis overrides.
 * @returns A fresh world at tick 0.
 */
export function createWorld(level: Level, options: WorldOptions): World {
  const rng = new Rng(options.seed);
  // parseLevel guarantees at least one enemy spawn.
  const firstEnemy = level.enemySpawns[0] as Point;
  const tanks: Tank[] = [
    spawnTank(rng, 0, PLAYER_TEAM, options.playerKind ?? 'player', level.playerSpawn, firstEnemy),
  ];
  level.enemySpawns.forEach((spawn, i) => {
    const kind = options.enemyKind ?? spawn.kind;
    tanks.push(spawnTank(rng, i + 1, ENEMY_TEAM, kind, spawn, level.playerSpawn));
  });
  return {
    level,
    tiles: Uint8Array.from(level.tiles),
    tick: 0,
    rng,
    tanks,
    bullets: [],
    mines: [],
    events: [],
    nextId: 0,
  };
}

/**
 * Advance the world by one tick.
 *
 * @param world - The world, mutated in place; `events` is replaced by this tick's events.
 * @param actions - One action per tank id; a missing entry means {@link IDLE}. Dead tanks ignore theirs.
 */
export function step(world: World, actions: readonly (Action | undefined)[]): void {
  world.events = [];
  for (const tank of world.tanks) {
    if (tank.alive) {
      tickCooldowns(tank);
      moveTank(world, tank, actions[tank.id] ?? IDLE);
    }
  }
  separateTanks(world);
  for (const tank of world.tanks) {
    const action = actions[tank.id] ?? IDLE;
    tryFire(world, tank, action.fire);
    tryPlaceMine(world, tank, action.mine);
  }
  for (const bullet of world.bullets) {
    moveBullet(world, bullet);
  }
  const deaths: Deaths = new Map();
  const triggered = new Set<number>();
  resolveBulletHits(world, deaths, triggered);
  ageMines(world, triggered);
  detonate(world, triggered, deaths);
  applyDeaths(world, deaths);
  world.bullets = world.bullets.filter((bullet) => bullet.alive);
  world.mines = world.mines.filter((mine) => mine.alive);
  world.tick += 1;
}
