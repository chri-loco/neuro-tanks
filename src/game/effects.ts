/**
 * Visual effects driven by the engine's events: sparks, blast rings and scorch marks.
 *
 * @remarks
 * Effects are decoration only; they never feed back into the simulation. They draw from their own
 * seeded generator, so a replayed match also looks the same. Particles and rings live for a fixed
 * number of ticks; scorch marks stay until the level restarts.
 *
 * @packageDocumentation
 */

import { MINE_BLAST_RADIUS, TANK_RADIUS, TILE_SIZE } from '../engine/specs.ts';
import { Rng } from '../engine/rng.ts';
import type { GameEvent, Tank, World } from '../engine/types.ts';
import { KIND_COLORS, PALETTE } from './theme.ts';

/** A moving, fading dot. */
export interface Particle {
  /** X. */
  x: number;
  /** Y. */
  y: number;
  /** Velocity X per tick. */
  readonly vx: number;
  /** Velocity Y per tick. */
  readonly vy: number;
  /** Ticks left. */
  life: number;
  /** Ticks at birth. */
  readonly maxLife: number;
  /** Colour. */
  readonly color: string;
  /** Radius. */
  readonly size: number;
}

/** An expanding, fading circle. */
export interface Ring {
  /** Centre X. */
  readonly x: number;
  /** Centre Y. */
  readonly y: number;
  /** Final radius. */
  readonly radius: number;
  /** Ticks left. */
  life: number;
  /** Ticks at birth. */
  readonly maxLife: number;
  /** Colour. */
  readonly color: string;
}

/** A permanent dark mark on the floor. */
export interface Scorch {
  /** Centre X. */
  readonly x: number;
  /** Centre Y. */
  readonly y: number;
  /** Radius. */
  readonly radius: number;
}

/** Colour of the sparks of a bullet clash or a bounce. */
const SPARK = '#fff3b0';
/** Colour of the flame of a blast. */
const FLAME = '#ffb347';

/** Every live effect, updated once per tick. */
export class Effects {
  /** Live particles. */
  particles: Particle[] = [];
  /** Live rings. */
  rings: Ring[] = [];
  /** Scorch marks. */
  scorches: Scorch[] = [];
  /** Generator for directions and speeds. */
  private readonly rng: Rng;

  /**
   * Create an empty set of effects.
   *
   * @param seed - Seed of the effects' own generator.
   */
  constructor(seed = 1) {
    this.rng = new Rng(seed);
  }

  /** Remove everything, scorch marks included (a new level). */
  clear(): void {
    this.particles = [];
    this.rings = [];
    this.scorches = [];
  }

  /**
   * Spawn a burst of particles.
   *
   * @param x - Centre X.
   * @param y - Centre Y.
   * @param count - How many.
   * @param speed - Largest speed per tick.
   * @param color - Colour.
   * @param life - Ticks each lives.
   */
  private burst(
    x: number,
    y: number,
    count: number,
    speed: number,
    color: string,
    life: number,
  ): void {
    for (let i = 0; i < count; i++) {
      const angle = this.rng.nextRange(0, 2 * Math.PI);
      const v = this.rng.nextRange(speed / 4, speed);
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * v,
        vy: Math.sin(angle) * v,
        life,
        maxLife: life,
        color,
        size: this.rng.nextRange(1, 3),
      });
    }
  }

  /**
   * Spawn a ring.
   *
   * @param x - Centre X.
   * @param y - Centre Y.
   * @param radius - Final radius.
   * @param color - Colour.
   * @param life - Ticks it lives.
   */
  private ring(x: number, y: number, radius: number, color: string, life: number): void {
    this.rings.push({ x, y, radius, life, maxLife: life, color });
  }

  /**
   * Turn one tick's events into effects.
   *
   * @param world - The world after the tick (for the tanks' colours).
   * @param events - The tick's events.
   */
  ingest(world: World, events: readonly GameEvent[]): void {
    for (const event of events) {
      switch (event.type) {
        case 'fire': {
          const color = KIND_COLORS[(world.tanks[event.tank] as Tank).kind];
          this.ring(event.x, event.y, 10, color, 8);
          break;
        }
        case 'bounce':
          this.burst(event.x, event.y, 3, 1.5, SPARK, 10);
          break;
        case 'bullet-expired':
          this.burst(event.x, event.y, 4, 1, PALETTE.muted, 12);
          break;
        case 'bullet-clash':
          this.ring(event.x, event.y, 16, SPARK, 12);
          this.burst(event.x, event.y, 8, 2, SPARK, 14);
          break;
        case 'mine-exploded':
          this.ring(event.x, event.y, MINE_BLAST_RADIUS, FLAME, 24);
          this.burst(event.x, event.y, 24, 3.5, FLAME, 30);
          this.scorches.push({ x: event.x, y: event.y, radius: MINE_BLAST_RADIUS * 0.45 });
          break;
        case 'crate-destroyed':
          this.burst(
            (event.col + 0.5) * TILE_SIZE,
            (event.row + 0.5) * TILE_SIZE,
            10,
            2,
            PALETTE.crate,
            24,
          );
          break;
        case 'kill':
          this.ring(event.x, event.y, TANK_RADIUS * 3, FLAME, 20);
          this.burst(event.x, event.y, 18, 3, FLAME, 26);
          this.scorches.push({ x: event.x, y: event.y, radius: TANK_RADIUS * 1.3 });
          break;
        case 'mine-placed':
          break;
      }
    }
  }

  /** Advance every particle and ring by one tick and drop the expired ones. */
  update(): void {
    for (const particle of this.particles) {
      particle.x += particle.vx;
      particle.y += particle.vy;
      particle.life -= 1;
    }
    for (const ring of this.rings) {
      ring.life -= 1;
    }
    this.particles = this.particles.filter((particle) => particle.life > 0);
    this.rings = this.rings.filter((ring) => ring.life > 0);
  }
}
