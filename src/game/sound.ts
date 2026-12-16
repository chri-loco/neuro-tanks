/**
 * The game's sounds: menu clicks, the title theme, engines, shots, bounces, mines, explosions,
 * jingles at the end of a level, and the mute switch.
 *
 * @remarks
 * The session talks to a {@link SoundSink}; tests and the GIF capture use {@link SILENT}. The real
 * sink, {@link Sound}, builds its audio graph on {@link Sound.unlock}, called on the first key
 * press or click, because browsers keep audio suspended until a user gesture. Before that every
 * call is a no-op, except that the wish for music is remembered: the theme starts with the
 * first gesture if the menu is still up.
 *
 * Graph: everything goes through a master gain (0 when muted) to the speakers; under it, a
 * music bus (replaced each time the theme restarts, so a fading theme never overlaps a new one),
 * a sound-effects bus, and two engine drones (the player's tank, and the enemies together) whose
 * pitch and volume follow how fast the tanks move. Sounds of world events come from the events
 * the engine records each tick (`World.events`); mines beep once when they arm.
 *
 * The mute switch (M) is remembered in `localStorage` under {@link MUTE_KEY}.
 *
 * @packageDocumentation
 */

import { MINE_ARM_TICKS } from '../engine/specs.ts';
import { PLAYER_TEAM } from '../engine/types.ts';
import type { GameEvent, World } from '../engine/types.ts';
import { CLEARED, DEFEATED, GAME_OVER, playScore, THEME, VICTORY } from './music.ts';
import type { Score } from './music.ts';
import { Synth } from './synth.ts';
import type { AudioLike, GainLike, OscillatorLike } from './synth.ts';

/** A menu sound. */
export type UiCue = 'move' | 'confirm';

/** A piece played once at the end of a level or a run. */
export type Jingle = 'cleared' | 'victory' | 'defeated' | 'gameover';

/** What the session asks of the sound. */
export interface SoundSink {
  /** Whether the sound is off. */
  readonly muted: boolean;
  /** Switch the sound off or back on. */
  toggleMute(): void;
  /**
   * A menu sound.
   *
   * @param cue - Moving through the menu, or confirming.
   */
  ui(cue: UiCue): void;
  /**
   * Whether the title theme should play.
   *
   * @param on - `true` in the menu.
   */
  music(on: boolean): void;
  /**
   * Play a jingle.
   *
   * @param jingle - Which one.
   */
  jingle(jingle: Jingle): void;
  /**
   * The sounds of one tick of play.
   *
   * @param world - The world after the tick.
   * @param events - What happened during it.
   */
  events(world: World, events: readonly GameEvent[]): void;
  /**
   * Follow the tanks' movement with the engine drones, once per tick of play.
   *
   * @param world - The world after the tick, or `null` to silence the engines.
   */
  engines(world: World | null): void;
}

/** A sink that plays nothing (tests, GIF capture). */
export const SILENT: SoundSink = {
  muted: true,
  toggleMute: () => undefined,
  ui: () => undefined,
  music: () => undefined,
  jingle: () => undefined,
  events: () => undefined,
  engines: () => undefined,
};

/** `localStorage` key of the mute switch. */
export const MUTE_KEY = 'neuro-tanks.muted';

/** Master volume when not muted. */
export const MASTER_VOLUME = 0.6;

/** The part of `Storage` used for the mute switch. */
export interface StorageLike {
  /**
   * Read a value.
   *
   * @param key - The key.
   * @returns The value, or `null`.
   */
  getItem(key: string): string | null;
  /**
   * Write a value.
   *
   * @param key - The key.
   * @param value - The value.
   */
  setItem(key: string, value: string): void;
}

/** Jingle → score. */
const JINGLES: Readonly<Record<Jingle, Score>> = {
  cleared: CLEARED,
  victory: VICTORY,
  defeated: DEFEATED,
  gameover: GAME_OVER,
};

/** An engine drone: a sawtooth through a low-pass filter into its own gain. */
interface Drone {
  /** The tone. */
  readonly osc: OscillatorLike;
  /** Its volume. */
  readonly volume: GainLike;
}

/** What exists once the audio is unlocked. */
interface Graph {
  /** The synthesizer. */
  readonly synth: Synth;
  /** Everything goes through it. */
  readonly master: GainLike;
  /** Sound effects and jingles. */
  readonly sfx: GainLike;
  /** The player's engine. */
  readonly player: Drone;
  /** The enemies' engines together. */
  readonly enemies: Drone;
}

/** The real sound, on the Web Audio API. */
export class Sound implements SoundSink {
  /** Whether the sound is off. */
  muted: boolean;
  /** Creates the audio context, or `null` when the browser has none. */
  private readonly create: () => AudioLike | null;
  /** Where the mute switch is remembered, or `null`. */
  private readonly storage: StorageLike | null;
  /** The audio graph, once unlocked. */
  private graph: Graph | null = null;
  /** Whether the title theme should play. */
  private musicWanted = true;
  /** The theme's bus while it plays, or `null`. */
  private musicBus: GainLike | null = null;
  /** When the scheduled theme ends, audio-clock seconds. */
  private musicEnd = 0;
  /** Tank positions at the previous tick of play, by id. */
  private readonly last = new Map<number, { x: number; y: number }>();

  /**
   * Create the sound, silent until {@link unlock}.
   *
   * @param create - Creates the audio context (`new AudioContext()`), or returns `null`.
   * @param storage - Where to remember the mute switch, or `null`.
   */
  constructor(create: () => AudioLike | null, storage: StorageLike | null) {
    this.create = create;
    this.storage = storage;
    this.muted = storage?.getItem(MUTE_KEY) === '1';
  }

  /** Build the audio graph (first call) and resume the context; call it on a user gesture. */
  unlock(): void {
    if (this.graph === null) {
      const ctx = this.create();
      if (ctx === null) {
        return;
      }
      const synth = new Synth(ctx);
      const master = ctx.createGain();
      master.gain.value = this.muted ? 0 : MASTER_VOLUME;
      master.connect(ctx.destination);
      const sfx = ctx.createGain();
      sfx.gain.value = 1;
      sfx.connect(master);
      this.graph = {
        synth,
        master,
        sfx,
        player: this.drone(ctx, master, 300),
        enemies: this.drone(ctx, master, 220),
      };
    }
    const { synth } = this.graph;
    if (synth.ctx.state === 'suspended') {
      void synth.ctx.resume();
    }
    this.update();
  }

  /**
   * Make an engine drone, silent until {@link engines} moves it.
   *
   * @param ctx - The audio context.
   * @param out - Where it goes.
   * @param cutoff - Low-pass cutoff in hertz.
   * @returns The drone.
   */
  private drone(ctx: AudioLike, out: GainLike, cutoff: number): Drone {
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.value = 40;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = cutoff;
    const volume = ctx.createGain();
    volume.gain.value = 0;
    osc.connect(filter);
    filter.connect(volume);
    volume.connect(out);
    osc.start();
    return { osc, volume };
  }

  /** Switch the sound off or back on, and remember it. */
  toggleMute(): void {
    this.muted = !this.muted;
    this.storage?.setItem(MUTE_KEY, this.muted ? '1' : '0');
    if (this.graph !== null) {
      const { master, synth } = this.graph;
      master.gain.setTargetAtTime(this.muted ? 0 : MASTER_VOLUME, synth.now, 0.03);
    }
  }

  /**
   * Whether the title theme should play; it starts or fades out on the next {@link update}.
   *
   * @param on - `true` in the menu.
   */
  music(on: boolean): void {
    this.musicWanted = on;
    this.update();
  }

  /** Keep the theme going: start it, schedule its next loop, or fade it out. Call every frame. */
  update(): void {
    const graph = this.graph;
    if (graph === null) {
      return;
    }
    const { synth, master } = graph;
    const now = synth.now;
    if (!this.musicWanted) {
      if (this.musicBus !== null) {
        this.musicBus.gain.setTargetAtTime(0, now, 0.15);
        this.musicBus = null;
      }
      return;
    }
    if (this.musicBus === null) {
      this.musicBus = synth.ctx.createGain();
      this.musicBus.gain.value = 0.55;
      this.musicBus.connect(master);
      this.musicEnd = now + 0.1;
    }
    // Schedule the next loop a second ahead, so it joins the current one without a gap.
    if (this.musicEnd - now < 1) {
      this.musicEnd = playScore(synth, THEME, this.musicEnd, this.musicBus);
    }
  }

  /**
   * Play a jingle on the effects bus.
   *
   * @param jingle - Which one.
   */
  jingle(jingle: Jingle): void {
    if (this.graph !== null) {
      const { synth, sfx } = this.graph;
      playScore(synth, JINGLES[jingle], synth.now + 0.05, sfx);
    }
  }

  /**
   * A menu sound: a short blip to move, two rising notes to confirm.
   *
   * @param cue - Which one.
   */
  ui(cue: UiCue): void {
    if (this.graph === null) {
      return;
    }
    const { synth, sfx } = this.graph;
    const at = synth.now;
    if (cue === 'move') {
      synth.tone({ at, freq: 660, duration: 0.05, gain: 0.08 }, sfx);
    } else {
      synth.tone({ at, freq: 523, duration: 0.07, gain: 0.1 }, sfx);
      synth.tone({ at: at + 0.07, freq: 784, duration: 0.12, gain: 0.1 }, sfx);
    }
  }

  /**
   * The sounds of one tick of play.
   *
   * @param world - The world after the tick.
   * @param events - What happened during it.
   */
  events(world: World, events: readonly GameEvent[]): void {
    if (this.graph === null) {
      return;
    }
    const { synth, sfx } = this.graph;
    const at = synth.now;
    for (const event of events) {
      switch (event.type) {
        case 'fire': {
          const loud = world.tanks[event.tank]?.team === PLAYER_TEAM ? 1 : 0.6;
          synth.noise({ at, duration: 0.09, gain: 0.3 * loud, freq: 3000, to: 400 }, sfx);
          synth.tone({ at, freq: 420, to: 110, duration: 0.08, gain: 0.12 * loud }, sfx);
          break;
        }
        case 'bounce':
          synth.tone(
            { at, freq: 1500, to: 1100, duration: 0.05, gain: 0.06, wave: 'triangle' },
            sfx,
          );
          break;
        case 'bullet-clash':
          synth.noise({ at, duration: 0.07, gain: 0.18, filter: 'bandpass', freq: 2200 }, sfx);
          break;
        case 'mine-placed':
          synth.tone({ at, freq: 180, to: 90, duration: 0.12, gain: 0.2, wave: 'triangle' }, sfx);
          break;
        case 'mine-exploded':
          synth.noise({ at, duration: 0.9, gain: 0.6, freq: 1800, to: 80, attack: 0.005 }, sfx);
          synth.tone({ at, freq: 90, to: 30, duration: 0.6, gain: 0.5, wave: 'sine' }, sfx);
          break;
        case 'crate-destroyed':
          synth.noise({ at, duration: 0.18, gain: 0.2, filter: 'bandpass', freq: 600 }, sfx);
          break;
        case 'kill': {
          synth.noise({ at, duration: 0.6, gain: 0.45, freq: 2400, to: 120 }, sfx);
          synth.tone({ at, freq: 120, to: 40, duration: 0.45, gain: 0.35, wave: 'sine' }, sfx);
          if (world.tanks[event.victim]?.team === PLAYER_TEAM) {
            synth.tone({ at, freq: 600, to: 80, duration: 0.7, gain: 0.12, wave: 'sawtooth' }, sfx);
          }
          break;
        }
        case 'bullet-expired':
          break;
      }
    }
    for (const mine of world.mines) {
      if (mine.alive && mine.age === MINE_ARM_TICKS) {
        synth.tone({ at, freq: 1320, duration: 0.06, gain: 0.07 }, sfx);
        synth.tone({ at: at + 0.09, freq: 1320, duration: 0.06, gain: 0.07 }, sfx);
      }
    }
  }

  /**
   * Follow the tanks' movement: the player's engine rises with its speed, the enemies' drone
   * with how many of them are moving.
   *
   * @param world - The world after the tick, or `null` to silence both engines.
   */
  engines(world: World | null): void {
    const graph = this.graph;
    if (world === null) {
      this.last.clear();
      if (graph !== null) {
        graph.player.volume.gain.setTargetAtTime(0, graph.synth.now, 0.05);
        graph.enemies.volume.gain.setTargetAtTime(0, graph.synth.now, 0.05);
      }
      return;
    }
    let player = 0;
    let playerAlive = false;
    let moving = 0;
    for (const tank of world.tanks) {
      const before = this.last.get(tank.id);
      this.last.set(tank.id, { x: tank.x, y: tank.y });
      if (!tank.alive || tank.spec.speed === 0) {
        continue;
      }
      const step = before === undefined ? 0 : Math.hypot(tank.x - before.x, tank.y - before.y);
      const fraction = Math.min(1, (step * 60) / tank.spec.speed);
      if (tank.team === PLAYER_TEAM) {
        player = fraction;
        playerAlive = true;
      } else if (fraction > 0.1) {
        moving += 1;
      }
    }
    if (graph === null) {
      return;
    }
    const at = graph.synth.now;
    graph.player.osc.frequency.setTargetAtTime(42 + 38 * player, at, 0.08);
    graph.player.volume.gain.setTargetAtTime(playerAlive ? 0.03 + 0.07 * player : 0, at, 0.08);
    graph.enemies.osc.frequency.setTargetAtTime(34 + 4 * Math.min(moving, 3), at, 0.1);
    graph.enemies.volume.gain.setTargetAtTime(0.025 * Math.min(moving, 3), at, 0.1);
  }
}
