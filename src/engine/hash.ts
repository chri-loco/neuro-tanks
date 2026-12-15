/**
 * Hash of the whole simulation state, to prove two runs are bit-identical.
 *
 * @remarks
 * Every number is fed as its 8 IEEE-754 bytes (little-endian) into two FNV-1a-style lanes with
 * different multipliers, giving 64 bits as 16 hex characters. Equal hashes mean equal states for
 * every practical purpose; a single bit of drift in any position, angle, cooldown or RNG word
 * changes the hash.
 *
 * @packageDocumentation
 */

import type { World } from './types.ts';

/** Scratch buffer to read a float's bytes. */
const view = new DataView(new ArrayBuffer(8));

/** Two-lane FNV-1a hasher over bytes. */
export class StateHasher {
  /** First lane (FNV-1a 32-bit). */
  private lane1 = 0x811c9dc5;
  /** Second lane (FNV-1a with a different multiplier and offset). */
  private lane2 = 0x050c5d1f;

  /**
   * Feed one byte.
   *
   * @param byte - Value in [0, 255].
   */
  private byte(byte: number): void {
    this.lane1 = Math.imul(this.lane1 ^ byte, 0x01000193) >>> 0;
    this.lane2 = Math.imul(this.lane2 ^ byte, 0x5bd1e995) >>> 0;
  }

  /**
   * Feed a number as its 8 IEEE-754 bytes.
   *
   * @param value - Any number.
   * @returns This hasher, for chaining.
   */
  number(value: number): this {
    view.setFloat64(0, value, true);
    for (let i = 0; i < 8; i++) {
      this.byte(view.getUint8(i));
    }
    return this;
  }

  /**
   * Feed a string as its UTF-16 code units.
   *
   * @param value - Any string.
   * @returns This hasher, for chaining.
   */
  text(value: string): this {
    this.number(value.length);
    for (let i = 0; i < value.length; i++) {
      this.number(value.charCodeAt(i));
    }
    return this;
  }

  /**
   * Final value.
   *
   * @returns 16 lowercase hex characters.
   */
  digest(): string {
    return this.lane1.toString(16).padStart(8, '0') + this.lane2.toString(16).padStart(8, '0');
  }
}

/**
 * Hash every field of a world that can change during a match.
 *
 * @param world - The world.
 * @returns 16 hex characters.
 */
export function hashWorld(world: World): string {
  const h = new StateHasher();
  h.text(world.level.id).number(world.tick).number(world.nextId);
  for (const word of world.rng.state()) {
    h.number(word);
  }
  for (const tile of world.tiles) {
    h.number(tile);
  }
  for (const t of world.tanks) {
    h.number(t.id).number(t.team).text(t.kind);
    h.number(t.x).number(t.y).number(t.hull).number(t.turret);
    h.number(Number(t.alive)).number(t.fireCooldown).number(t.mineCooldown);
    const s = t.stats;
    h.number(s.shots).number(s.minesPlaced).number(s.kills).number(s.friendlyKills);
    h.number(s.selfKills)
      .number(s.diedAt ?? -1)
      .number(s.killedBy ?? -1);
  }
  h.number(world.bullets.length);
  for (const b of world.bullets) {
    h.number(b.id).number(b.owner).number(b.x).number(b.y).number(b.vx).number(b.vy);
    h.number(b.bounces).number(Number(b.alive));
  }
  h.number(world.mines.length);
  for (const m of world.mines) {
    h.number(m.id).number(m.owner).number(m.x).number(m.y).number(m.age).number(Number(m.alive));
  }
  return h.digest();
}
