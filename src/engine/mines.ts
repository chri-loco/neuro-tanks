/**
 * Mines: placement, arming, fuse, proximity trigger and chained blasts.
 *
 * @remarks
 * A mine is placed under the tank. After {@link MINE_ARM_TICKS} any tank whose centre comes within
 * {@link MINE_TRIGGER_RADIUS} sets it off, its owner included; after {@link MINE_FUSE_TICKS} it
 * goes off on its own; a bullet touching it sets it off at once. A blast destroys every tank,
 * bullet and crate within {@link MINE_BLAST_RADIUS} and sets off every other mine in that radius,
 * in the same tick.
 *
 * @packageDocumentation
 */

import { recordDeath } from './combat.ts';
import type { Deaths } from './combat.ts';
import { tileAt } from './grid.ts';
import { Tile } from './level.ts';
import { distSq } from './math.ts';
import {
  MINE_ARM_TICKS,
  MINE_BLAST_RADIUS,
  MINE_COOLDOWN_TICKS,
  MINE_FUSE_TICKS,
  MINE_TRIGGER_RADIUS,
  TILE_SIZE,
} from './specs.ts';
import type { Mine, Tank, World } from './types.ts';

/**
 * Mines of a tank still on the field.
 *
 * @param world - The world.
 * @param tankId - Owner id.
 * @returns How many of its mines are alive.
 */
export function minesOnField(world: World, tankId: number): number {
  let count = 0;
  for (const mine of world.mines) {
    if (mine.alive && mine.owner === tankId) {
      count++;
    }
  }
  return count;
}

/**
 * Place a mine under the tank if the driver asks, the chassis carries mines, one is available and
 * the cooldown is over.
 *
 * @param world - The world; the mine and a `mine-placed` event are appended.
 * @param tank - The tank.
 * @param place - Whether the driver asked for a mine.
 */
export function tryPlaceMine(world: World, tank: Tank, place: boolean): void {
  if (!place || !tank.alive || tank.mineCooldown > 0) {
    return;
  }
  if (minesOnField(world, tank.id) >= tank.spec.maxMines) {
    return;
  }
  tank.mineCooldown = MINE_COOLDOWN_TICKS;
  const mine: Mine = {
    id: world.nextId++,
    owner: tank.id,
    team: tank.team,
    x: tank.x,
    y: tank.y,
    age: 0,
    alive: true,
  };
  world.mines.push(mine);
  tank.stats.minesPlaced += 1;
  world.events.push({ type: 'mine-placed', tank: tank.id, mine: mine.id, x: mine.x, y: mine.y });
}

/**
 * Age every mine by one tick and collect the ones whose fuse ran out or whose trigger radius holds
 * a living tank.
 *
 * @param world - The world.
 * @param triggered - Ids of mines that go off this tick, filled in.
 */
export function ageMines(world: World, triggered: Set<number>): void {
  const trigger = MINE_TRIGGER_RADIUS * MINE_TRIGGER_RADIUS;
  for (const mine of world.mines) {
    if (!mine.alive) {
      continue;
    }
    mine.age += 1;
    if (mine.age >= MINE_FUSE_TICKS) {
      triggered.add(mine.id);
      continue;
    }
    if (mine.age < MINE_ARM_TICKS) {
      continue;
    }
    for (const tank of world.tanks) {
      if (tank.alive && distSq(tank.x, tank.y, mine.x, mine.y) < trigger) {
        triggered.add(mine.id);
        break;
      }
    }
  }
}

/**
 * Destroy the crates whose centre lies within a blast.
 *
 * @param world - The world; tiles change and `crate-destroyed` events are appended.
 * @param mine - The exploding mine.
 */
function blastCrates(world: World, mine: Mine): void {
  const reach = Math.ceil(MINE_BLAST_RADIUS / TILE_SIZE);
  const col0 = Math.floor(mine.x / TILE_SIZE);
  const row0 = Math.floor(mine.y / TILE_SIZE);
  const blast = MINE_BLAST_RADIUS * MINE_BLAST_RADIUS;
  for (let row = row0 - reach; row <= row0 + reach; row++) {
    for (let col = col0 - reach; col <= col0 + reach; col++) {
      if (tileAt(world, col, row) !== Tile.Crate) {
        continue;
      }
      const cx = (col + 0.5) * TILE_SIZE;
      const cy = (row + 0.5) * TILE_SIZE;
      if (distSq(cx, cy, mine.x, mine.y) < blast) {
        world.tiles[row * world.level.width + col] = Tile.Floor;
        world.events.push({ type: 'crate-destroyed', col, row });
      }
    }
  }
}

/**
 * Explode the triggered mines and every mine their blasts reach.
 *
 * @remarks
 * Mines explode in ascending id order of the starting set, then in the order blasts reach them.
 * Each blast records the deaths of tanks in range (killer = the mine's owner), destroys bullets and
 * crates in range, and queues the mines in range.
 *
 * @param world - The world; `mine-exploded` events are appended.
 * @param triggered - Ids of the mines set off this tick.
 * @param deaths - Deaths of the tick, filled in.
 */
export function detonate(world: World, triggered: Set<number>, deaths: Deaths): void {
  const blast = MINE_BLAST_RADIUS * MINE_BLAST_RADIUS;
  const byId = new Map(world.mines.map((mine) => [mine.id, mine]));
  const queue = [...triggered].sort((a, b) => a - b);
  // The queue grows while it is walked: for-of visits the appended ids too.
  for (const id of queue) {
    const mine = byId.get(id);
    if (!mine?.alive) {
      continue;
    }
    mine.alive = false;
    world.events.push({ type: 'mine-exploded', mine: mine.id, x: mine.x, y: mine.y });
    for (const tank of world.tanks) {
      if (tank.alive && distSq(tank.x, tank.y, mine.x, mine.y) < blast) {
        recordDeath(deaths, tank.id, { killer: mine.owner, cause: 'mine' });
      }
    }
    for (const bullet of world.bullets) {
      if (bullet.alive && distSq(bullet.x, bullet.y, mine.x, mine.y) < blast) {
        bullet.alive = false;
      }
    }
    blastCrates(world, mine);
    for (const other of world.mines) {
      if (other.alive && distSq(other.x, other.y, mine.x, mine.y) < blast) {
        queue.push(other.id);
      }
    }
  }
}
