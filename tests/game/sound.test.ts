import { describe, expect, it } from 'vitest';

import type { GameEvent, World } from '../../src/engine/types.ts';
import { MINE_ARM_TICKS } from '../../src/engine/specs.ts';
import { scoreBeats, THEME } from '../../src/game/music.ts';
import { MASTER_VOLUME, MUTE_KEY, SILENT, Sound } from '../../src/game/sound.ts';
import type { StorageLike } from '../../src/game/sound.ts';
import { makeWorld, MIXED, tank } from '../engine/fixtures.ts';
import { FakeAudio, FakeGain, FakeOscillator } from './fake-audio.ts';

/** An in-memory storage. */
class MemoryStorage implements StorageLike {
  /** The values. */
  readonly values = new Map<string, string>();

  /**
   * Read.
   *
   * @param key - Key.
   * @returns Value or `null`.
   */
  getItem(key: string): string | null {
    return this.values.get(key) ?? null;
  }

  /**
   * Write.
   *
   * @param key - Key.
   * @param value - Value.
   */
  setItem(key: string, value: string): void {
    this.values.set(key, value);
  }
}

/**
 * A sound on a fake context, unlocked, with the theme off unless asked.
 *
 * @param music - Whether the theme should play.
 * @returns The sound, its context and its storage.
 */
function unlocked(music = false): { sound: Sound; ctx: FakeAudio; storage: MemoryStorage } {
  const ctx = new FakeAudio();
  const storage = new MemoryStorage();
  const sound = new Sound(() => ctx, storage);
  sound.music(music);
  sound.unlock();
  return { sound, ctx, storage };
}

/**
 * The gain node the first created node of a kind feeds, through any filter.
 *
 * @param ctx - The context.
 * @returns The master gain (the first gain created).
 */
function master(ctx: FakeAudio): FakeGain {
  return ctx.nodes.find((n): n is FakeGain => n instanceof FakeGain) as FakeGain;
}

/**
 * The two engine drones (the first two oscillators created).
 *
 * @param ctx - The context.
 * @returns Player's and enemies' oscillators and their gains.
 */
function drones(ctx: FakeAudio): { osc: FakeOscillator; volume: FakeGain }[] {
  const [player, enemies] = ctx.oscillators();
  return [player, enemies].map((osc) => {
    const filter = osc?.outputs[0] as FakeGain;
    return { osc: osc as FakeOscillator, volume: filter.outputs[0] as FakeGain };
  });
}

/**
 * Oscillators and noise players made since a given node count.
 *
 * @param ctx - The context.
 * @param from - Node count before.
 * @returns Counts.
 */
function made(ctx: FakeAudio, from: number): { tones: FakeOscillator[]; noises: number } {
  const fresh = ctx.nodes.slice(from);
  return {
    tones: fresh.filter((n): n is FakeOscillator => n instanceof FakeOscillator),
    noises: fresh.filter((n) => n.kind === 'source').length,
  };
}

describe('SILENT', () => {
  it('accepts every call and plays nothing', () => {
    const world = makeWorld(MIXED);
    SILENT.toggleMute();
    SILENT.ui('move');
    SILENT.music(true);
    SILENT.jingle('victory');
    SILENT.events(world, []);
    SILENT.engines(world);
    expect(SILENT.muted).toBe(true);
  });
});

describe('Sound before the first gesture', () => {
  it('creates no audio context and ignores every call', () => {
    let created = 0;
    const sound = new Sound(() => {
      created++;
      return null;
    }, null);
    const world = makeWorld(MIXED);
    sound.ui('confirm');
    sound.jingle('cleared');
    sound.events(world, [{ type: 'bounce', bullet: 1, x: 0, y: 0 }]);
    sound.engines(world);
    sound.engines(null);
    sound.music(true);
    sound.update();
    sound.toggleMute();
    expect(created).toBe(0);
    expect(sound.muted).toBe(true);
  });

  it('stays silent when the browser has no Web Audio API', () => {
    let created = 0;
    const sound = new Sound(() => {
      created++;
      return null;
    }, null);
    sound.unlock();
    sound.unlock();
    sound.ui('move');
    expect(created).toBe(2);
  });
});

describe('Sound.unlock', () => {
  it('builds the graph once, resumes a suspended context, and starts the wanted theme', () => {
    const ctx = new FakeAudio();
    const sound = new Sound(() => ctx, null);
    sound.unlock();
    expect(ctx.resumed).toBe(1);
    expect(master(ctx).gain.value).toBe(MASTER_VOLUME);
    expect(master(ctx).outputs).toEqual([ctx.destination]);
    const [player, enemies] = drones(ctx);
    expect([player?.osc.type, player?.osc.started, player?.volume.gain.value]).toEqual([
      'sawtooth',
      0,
      0,
    ]);
    expect(enemies?.osc.type).toBe('sawtooth');
    // The theme is scheduled from the start: far more tones than the two drones.
    expect(ctx.oscillators().length).toBeGreaterThan(80);
    const count = ctx.nodes.length;
    sound.unlock();
    expect(ctx.resumed).toBe(1);
    expect(ctx.nodes.length).toBe(count);
  });

  it('starts muted when the switch was saved off', () => {
    const ctx = new FakeAudio();
    const storage = new MemoryStorage();
    storage.setItem(MUTE_KEY, '1');
    const sound = new Sound(() => ctx, storage);
    expect(sound.muted).toBe(true);
    sound.unlock();
    expect(master(ctx).gain.value).toBe(0);
  });
});

describe('Sound: mute', () => {
  it('fades the master volume and remembers the switch', () => {
    const { sound, ctx, storage } = unlocked();
    sound.toggleMute();
    expect([sound.muted, storage.getItem(MUTE_KEY), master(ctx).gain.lastTarget()]).toEqual([
      true,
      '1',
      0,
    ]);
    sound.toggleMute();
    expect([sound.muted, storage.getItem(MUTE_KEY), master(ctx).gain.lastTarget()]).toEqual([
      false,
      '0',
      MASTER_VOLUME,
    ]);
  });
});

describe('Sound: the theme', () => {
  it('loops a second before the end, fades out when not wanted, and restarts on a new bus', () => {
    const { sound, ctx } = unlocked(true);
    const length = (scoreBeats(THEME) * 60) / THEME.bpm;
    const first = ctx.nodes.length;
    ctx.currentTime = length - 2;
    sound.update();
    expect(ctx.nodes.length).toBe(first);
    ctx.currentTime = length - 0.5;
    sound.update();
    const second = ctx.nodes.length;
    expect(second).toBeGreaterThan(first);
    const bus = ctx.nodes.find(
      (n): n is FakeGain => n instanceof FakeGain && n.gain.value === 0.55,
    ) as FakeGain;
    sound.music(false);
    expect(bus.gain.lastTarget()).toBe(0);
    sound.update();
    expect(ctx.nodes.length).toBe(second);
    sound.music(true);
    const buses = ctx.nodes.filter((n) => n instanceof FakeGain && n.gain.value === 0.55);
    expect(buses).toHaveLength(2);
  });
});

describe('Sound: cues', () => {
  it('blips to move through the menu and plays two rising notes to confirm', () => {
    const { sound, ctx } = unlocked();
    let from = ctx.nodes.length;
    sound.ui('move');
    expect(made(ctx, from).tones).toHaveLength(1);
    from = ctx.nodes.length;
    sound.ui('confirm');
    const tones = made(ctx, from).tones;
    expect(tones.map((t) => t.frequency.calls[0]?.[1])).toEqual([523, 784]);
  });

  it.each(['cleared', 'victory', 'defeated', 'gameover'] as const)(
    'plays the %s jingle',
    (jingle) => {
      const { sound, ctx } = unlocked();
      const from = ctx.nodes.length;
      sound.jingle(jingle);
      expect(made(ctx, from).tones.length).toBeGreaterThan(3);
    },
  );
});

describe('Sound.events', () => {
  /**
   * Nodes made for some events on a fresh world.
   *
   * @param events - The events.
   * @param edit - Changes to the world first.
   * @returns What was made.
   */
  function play(
    events: GameEvent[],
    edit: (world: World) => void = () => undefined,
  ): ReturnType<typeof made> {
    const { sound, ctx } = unlocked();
    const world = makeWorld(MIXED);
    edit(world);
    const from = ctx.nodes.length;
    sound.events(world, events);
    return made(ctx, from);
  }

  it('fires louder for the player than for an enemy', () => {
    const peak = (tank: number): number | undefined =>
      play([{ type: 'fire', tank, bullet: 1, x: 0, y: 0 }]).tones[0]?.frequency.calls.length;
    const player = play([{ type: 'fire', tank: 0, bullet: 1, x: 0, y: 0 }]);
    const enemy = play([{ type: 'fire', tank: 1, bullet: 1, x: 0, y: 0 }]);
    const unknown = play([{ type: 'fire', tank: 99, bullet: 1, x: 0, y: 0 }]);
    expect([player.noises, player.tones.length]).toEqual([1, 1]);
    expect(peak(0)).toBe(2);
    const volume = (r: ReturnType<typeof made>): unknown =>
      (r.tones[0]?.outputs[0] as FakeGain).gain.calls[1]?.[1];
    expect(volume(player)).toBeCloseTo(0.12);
    expect(volume(enemy)).toBeCloseTo(0.072);
    expect(volume(unknown)).toBeCloseTo(0.072);
  });

  it('gives each event its sound, and the expiry of a bullet none', () => {
    const at = { x: 0, y: 0 };
    expect(play([{ type: 'bounce', bullet: 1, ...at }])).toMatchObject({ noises: 0 });
    expect(play([{ type: 'bounce', bullet: 1, ...at }]).tones).toHaveLength(1);
    expect(play([{ type: 'bullet-clash', a: 1, b: 2, ...at }]).noises).toBe(1);
    expect(play([{ type: 'mine-placed', tank: 0, mine: 1, ...at }]).tones).toHaveLength(1);
    expect(play([{ type: 'mine-exploded', mine: 1, ...at }])).toMatchObject({ noises: 1 });
    expect(play([{ type: 'crate-destroyed', col: 1, row: 1 }]).noises).toBe(1);
    expect(play([{ type: 'bullet-expired', bullet: 1, ...at }])).toEqual({ tones: [], noises: 0 });
  });

  it('adds a falling wail when the player is the one destroyed', () => {
    const kill = (victim: number): GameEvent => ({
      type: 'kill',
      killer: 1,
      victim,
      cause: 'bullet',
      friendly: false,
      self: false,
      x: 0,
      y: 0,
    });
    expect(play([kill(1)]).tones).toHaveLength(1);
    expect(play([kill(0)]).tones.map((t) => t.type)).toEqual(['sine', 'sawtooth']);
    expect(play([kill(42)]).tones).toHaveLength(1);
  });

  it('beeps twice when a mine arms, once', () => {
    const mine =
      (age: number, alive = true) =>
      (world: World) => {
        world.mines.push({ id: 1, owner: 0, team: 0, x: 60, y: 60, age, alive });
      };
    expect(play([], mine(MINE_ARM_TICKS)).tones).toHaveLength(2);
    expect(play([], mine(MINE_ARM_TICKS + 1)).tones).toHaveLength(0);
    expect(play([], mine(MINE_ARM_TICKS, false)).tones).toHaveLength(0);
  });
});

describe('Sound.engines', () => {
  it("raises the player's engine with its speed and the enemies' with how many move", () => {
    const { sound, ctx } = unlocked();
    const [player, enemies] = drones(ctx);
    const world = makeWorld(MIXED);
    sound.engines(world);
    // First tick: nothing known about the last position, so idle.
    expect(player?.volume.gain.lastTarget()).toBeCloseTo(0.03);
    expect(enemies?.volume.gain.lastTarget()).toBe(0);
    const me = tank(world, 0);
    me.x += me.spec.speed / 60;
    const enemy = tank(world, 1);
    enemy.x += enemy.spec.speed / 60;
    sound.engines(world);
    expect(player?.volume.gain.lastTarget()).toBeCloseTo(0.1);
    expect(player?.osc.frequency.lastTarget()).toBeCloseTo(80);
    expect(enemies?.volume.gain.lastTarget()).toBeCloseTo(0.025);
    me.alive = false;
    sound.engines(world);
    expect(player?.volume.gain.lastTarget()).toBe(0);
    sound.engines(null);
    expect(enemies?.volume.gain.lastTarget()).toBe(0);
  });

  it('leaves fixed turrets out of the enemy drone', () => {
    const { sound, ctx } = unlocked();
    const [, enemies] = drones(ctx);
    const world = makeWorld(MIXED);
    const turret = tank(world, 1);
    (turret as { spec: { speed: number } }).spec = { ...turret.spec, speed: 0 };
    sound.engines(world);
    for (const t of world.tanks) {
      t.x += 1;
    }
    sound.engines(world);
    expect(enemies?.volume.gain.lastTarget()).toBeCloseTo(0.025);
  });
});
