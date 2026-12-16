import { describe, expect, it } from 'vitest';

import { rulePolicy } from '../../src/ai/policy.ts';
import type { Level } from '../../src/engine/level.ts';
import { IDLE } from '../../src/engine/types.ts';
import type { Action, GameEvent, Tank, World } from '../../src/engine/types.ts';
import type { Command, PlayerInput } from '../../src/game/input.ts';
import {
  BRIEFING_TICKS,
  MIN_SKIP_TICKS,
  RESULT_TICKS,
  roster,
  Session,
  START_LIVES,
} from '../../src/game/session.ts';
import type { Jingle, SoundSink, UiCue } from '../../src/game/sound.ts';
import { makeLevel, OPEN } from '../engine/fixtures.ts';
import { fakeContext } from './fake-canvas.ts';

/** A scripted input: queue commands, set the action the human's tank takes. */
class ScriptedInput implements PlayerInput {
  /** Commands for the next tick. */
  queued: Command[] = [];
  /** Action returned for the human's tank. */
  action: Action = IDLE;
  /** Times `clearPending` was called. */
  cleared = 0;

  /**
   * Hand over the queued commands.
   *
   * @returns The commands.
   */
  takeCommands(): Command[] {
    const taken = this.queued;
    this.queued = [];
    return taken;
  }

  /**
   * The scripted action.
   *
   * @returns The action.
   */
  playerAction(): Action {
    return this.action;
  }

  /** Count the calls. */
  clearPending(): void {
    this.cleared++;
  }
}

/** Two small levels: one sentry, then a sentry and a rover. */
const LEVELS: Level[] = [
  makeLevel(OPEN, ['sentry'], 'one'),
  makeLevel(
    ['############', '#..........#', '#.P......E.#', '#.........E#', '############'],
    ['sentry', 'rover'],
    'two',
  ),
];

/**
 * A session and its input.
 *
 * @returns Both.
 */
function setup(): { session: Session; input: ScriptedInput } {
  const input = new ScriptedInput();
  return { session: new Session(LEVELS, input), input };
}

/**
 * Run ticks, optionally with one command on the first.
 *
 * @param session - The session.
 * @param input - Its input.
 * @param ticks - How many.
 * @param command - Command queued before the first tick.
 */
function run(session: Session, input: ScriptedInput, ticks: number, command?: Command): void {
  if (command !== undefined) {
    input.queued.push(command);
  }
  for (let i = 0; i < ticks; i++) {
    session.tick();
  }
}

/**
 * Get a session from the menu into play on the first level.
 *
 * @returns The session and its input, in `playing`.
 */
function playing(): { session: Session; input: ScriptedInput } {
  const ctx = setup();
  run(ctx.session, ctx.input, 1, 'confirm');
  run(ctx.session, ctx.input, BRIEFING_TICKS);
  return ctx;
}

/**
 * Destroy every tank of one side in the current world.
 *
 * @param session - The session.
 * @param player - `true` for the human's tank, `false` for every enemy.
 */
function wipe(session: Session, player: boolean): void {
  for (const tank of session.world?.tanks ?? []) {
    if ((tank.id === 0) === player) {
      tank.alive = false;
    }
  }
}

/**
 * Text drawn by one render.
 *
 * @param session - The session.
 * @returns The texts.
 */
function drawn(session: Session): string[] {
  const rec = fakeContext();
  session.render(rec.ctx);
  return rec.texts();
}

describe('roster', () => {
  it('counts the enemies by chassis, in order of appearance', () => {
    expect(roster(LEVELS[1] as Level)).toBe('1 × Sentry, 1 × Rover');
    expect(
      roster(
        makeLevel(
          OPEN.map((row) => row.replace('.E', 'EE')),
          ['rover', 'rover'],
        ),
      ),
    ).toBe('2 × Rover');
    expect(roster(LEVELS[1] as Level, 'hard')).toBe('2 × Neuro (Neural · Hard)');
  });
});

describe('Session: neural enemies', () => {
  it('puts the chosen network on the neuro chassis for every enemy', () => {
    const { session, input } = setup();
    expect(session.opponents).toBe('rules');
    session.menu = { ...session.menu, opponents: 2 };
    expect(session.opponents).toBe('medium');
    run(session, input, 1, 'confirm');
    const enemies = (session.world?.tanks ?? []).filter((tank) => tank.id !== 0);
    expect(enemies.length).toBeGreaterThan(0);
    expect(enemies.every((tank) => tank.kind === 'neuro')).toBe(true);
    run(session, input, BRIEFING_TICKS + 120);
    expect(session.world?.tick).toBeGreaterThan(0);
  });
});

describe('Session: menu and briefing', () => {
  it('opens on the menu and starts the campaign at level 1 with full lives', () => {
    const { session, input } = setup();
    expect(session.mode).toBe('menu');
    run(session, input, 1, 'down');
    run(session, input, 1, 'confirm');
    expect(session.mode).toBe('briefing');
    expect(session.levelIndex).toBe(0);
    expect(session.lives).toBe(START_LIVES);
    expect(session.world?.tanks).toHaveLength(2);
  });

  it('can start from a chosen level', () => {
    const { session, input } = setup();
    input.queued.push('down', 'right', 'confirm', 'down');
    session.tick();
    expect(session.levelIndex).toBe(1);
    expect(session.level.id).toBe('two');
  });

  it('starts the level after the briefing, or on confirm after a short delay', () => {
    const { session, input } = setup();
    run(session, input, 1, 'confirm');
    run(session, input, 1, 'confirm');
    expect(session.mode).toBe('briefing');
    run(session, input, MIN_SKIP_TICKS);
    run(session, input, 1, 'confirm');
    expect(session.mode).toBe('playing');
    expect(input.cleared).toBe(1);
    const timed = setup();
    run(timed.session, timed.input, 1, 'confirm');
    run(timed.session, timed.input, BRIEFING_TICKS - 1);
    expect(timed.session.mode).toBe('briefing');
    run(timed.session, timed.input, 1);
    expect(timed.session.mode).toBe('playing');
  });

  it('goes back to the menu from a briefing on quit', () => {
    const { session, input } = setup();
    run(session, input, 1, 'confirm');
    run(session, input, 1, 'quit');
    expect(session.mode).toBe('menu');
  });
});

describe('Session: playing', () => {
  it('steps the world with the human input and the rule bots', () => {
    const { session, input } = playing();
    input.action = { ...IDLE, moveX: 1 };
    const tank = session.world?.tanks[0] as Tank;
    const x = tank.x;
    run(session, input, 10);
    expect(session.world?.tick).toBe(10);
    expect(tank.x).toBeGreaterThan(x);
  });

  it('pauses, resumes, and quits from the pause', () => {
    const { session, input } = playing();
    run(session, input, 1, 'pause');
    expect(session.mode).toBe('paused');
    run(session, input, 5);
    expect(session.world?.tick).toBe(0);
    run(session, input, 1, 'pause');
    expect(session.mode).toBe('playing');
    run(session, input, 1, 'pause');
    run(session, input, 1, 'quit');
    expect(session.mode).toBe('menu');
  });

  it('clears a level, then briefs the next one', () => {
    const { session, input } = playing();
    wipe(session, false);
    run(session, input, 1);
    expect(session.mode).toBe('cleared');
    run(session, input, RESULT_TICKS);
    expect(session.mode).toBe('briefing');
    expect(session.levelIndex).toBe(1);
    expect(session.attempt).toBe(0);
  });

  it('ends in victory after the last level, then returns to the menu on confirm', () => {
    const { session, input } = playing();
    for (const level of LEVELS) {
      expect(session.level).toBe(level);
      wipe(session, false);
      run(session, input, 1);
      run(session, input, MIN_SKIP_TICKS);
      run(session, input, 1, 'confirm');
      run(session, input, BRIEFING_TICKS);
    }
    expect(session.mode).toBe('victory');
    run(session, input, MIN_SKIP_TICKS + 5);
    expect(session.mode).toBe('victory');
    run(session, input, 1, 'confirm');
    expect(session.mode).toBe('menu');
  });

  it('costs a life on defeat and retries the level with a new seed', () => {
    const { session, input } = playing();
    const firstSeed = session.world?.tanks[0]?.x;
    wipe(session, true);
    run(session, input, 1);
    expect(session.mode).toBe('defeated');
    expect(session.lives).toBe(START_LIVES - 1);
    run(session, input, RESULT_TICKS);
    expect(session.mode).toBe('briefing');
    expect(session.attempt).toBe(1);
    expect(session.world?.tanks[0]?.x).not.toBe(firstSeed);
  });

  it('counts losing both sides at once as a defeat, and ends the game without lives', () => {
    const { session, input } = playing();
    session.lives = 1;
    wipe(session, true);
    wipe(session, false);
    run(session, input, 1);
    expect(session.mode).toBe('defeated');
    run(session, input, RESULT_TICKS);
    expect(session.mode).toBe('gameover');
    run(session, input, 1, 'quit');
    expect(session.mode).toBe('menu');
  });
});

describe('Session: render', () => {
  it('draws the menu, then each banner over the arena', () => {
    const { session, input } = setup();
    expect(drawn(session)).toContain('NEURO TANKS');
    run(session, input, 1, 'confirm');
    expect(drawn(session)).toEqual(expect.arrayContaining(['LEVEL 1', 'Enemies: 1 × Sentry']));
    run(session, input, BRIEFING_TICKS);
    expect(drawn(session)).not.toContain('LEVEL 1');
    run(session, input, 1, 'pause');
    expect(drawn(session)).toContain('PAUSED');
    run(session, input, 1, 'pause');
    wipe(session, false);
    run(session, input, 1);
    expect(drawn(session)).toEqual(expect.arrayContaining(['CLEARED', 'Next: level 2']));
    run(session, input, RESULT_TICKS + BRIEFING_TICKS);
    wipe(session, false);
    run(session, input, 1);
    expect(drawn(session)).toContain('Last arena down');
    run(session, input, RESULT_TICKS);
    expect(drawn(session)).toEqual(
      expect.arrayContaining(['ALL CLEAR', 'Every arena cleared with 3 of 3 lives']),
    );
  });

  it('explains a defeat, a self-inflicted one included, and the end of the game', () => {
    const { session, input } = playing();
    wipe(session, true);
    run(session, input, 1);
    expect(drawn(session)).toEqual(
      expect.arrayContaining(['DESTROYED', 'An enemy got you', 'Lives left: 2']),
    );
    run(session, input, RESULT_TICKS + BRIEFING_TICKS);
    session.lives = 1;
    const player = session.world?.tanks[0] as Tank;
    player.stats.selfKills = 1;
    player.alive = false;
    run(session, input, 1);
    expect(drawn(session)).toEqual(
      expect.arrayContaining(['Your own shot came back for you', 'No lives left']),
    );
    run(session, input, RESULT_TICKS);
    expect(drawn(session)).toEqual(expect.arrayContaining(['GAME OVER', 'Reached level 1 of 2']));
  });
});

describe("a pilot in the player's seat", () => {
  it("drives the player's tank instead of the input, from start()", () => {
    const input = new ScriptedInput();
    let asked = 0;
    input.playerAction = (): Action => {
      asked++;
      return IDLE;
    };
    const session = new Session(LEVELS, input, rulePolicy('warden'));
    session.start(1, 'rules');
    expect([session.mode, session.levelIndex, session.opponents]).toEqual(['briefing', 1, 'rules']);
    expect(session.menu.level).toBe(1);
    run(session, input, BRIEFING_TICKS);
    const pose = (): string => {
      const tank = session.world?.tanks[0];
      return tank === undefined ? '' : [tank.x, tank.y, tank.hull, tank.turret].join(',');
    };
    const before = pose();
    run(session, input, 120);
    expect(asked).toBe(0);
    expect(pose()).not.toBe(before);
  });

  it('hands the tank back to the human once Q reaches the menu, from any screen', () => {
    for (const ticks of [1, BRIEFING_TICKS + 30]) {
      const input = new ScriptedInput();
      let asked = 0;
      input.playerAction = (): Action => {
        asked++;
        return IDLE;
      };
      const session = new Session(LEVELS, input, rulePolicy('warden'));
      session.start(0, 'rules');
      expect(session.demo).toBe(true);
      run(session, input, ticks);
      expect(drawn(session).some((t) => t.startsWith('Demo:') || t.startsWith('DEMO'))).toBe(true);
      run(session, input, 1, 'quit');
      expect([session.mode, session.demo]).toEqual(['menu', false]);
      // The next run from the menu is the human's.
      run(session, input, 1, 'confirm');
      expect(drawn(session)).toContain('Click or press Enter to start');
      run(session, input, BRIEFING_TICKS + 5);
      expect(asked).toBeGreaterThan(0);
      expect(drawn(session).some((t) => t.startsWith('WASD'))).toBe(true);
    }
  });

  it('drops the pilot when a demo run ends at the menu by itself', () => {
    const input = new ScriptedInput();
    const session = new Session(LEVELS, input, rulePolicy('warden'));
    session.start(0, 'rules');
    session.mode = 'gameover';
    run(session, input, 1, 'confirm');
    expect(session.mode).toBe('gameover');
    run(session, input, MIN_SKIP_TICKS);
    run(session, input, 1, 'confirm');
    expect([session.mode, session.demo]).toEqual(['menu', false]);
  });

  it('start() picks the enemies as the menu does', () => {
    const { session } = setup();
    session.start(0, 'hard');
    expect(session.opponents).toBe('hard');
    expect(session.menu.opponents).toBe(3);
  });
});

describe('Session: sound', () => {
  /** A sink that records what the session asks for. */
  class RecordingSink implements SoundSink {
    /** Whether muted. */
    muted = false;
    /** Every call, as `name:argument`. */
    readonly calls: string[] = [];

    /** Record a mute switch. */
    toggleMute(): void {
      this.muted = !this.muted;
      this.calls.push('mute');
    }

    /**
     * Record a menu cue.
     *
     * @param cue - Cue.
     */
    ui(cue: UiCue): void {
      this.calls.push(`ui:${cue}`);
    }

    /**
     * Record the theme wish.
     *
     * @param on - On.
     */
    music(on: boolean): void {
      this.calls.push(`music:${String(on)}`);
    }

    /**
     * Record a jingle.
     *
     * @param jingle - Jingle.
     */
    jingle(jingle: Jingle): void {
      this.calls.push(`jingle:${jingle}`);
    }

    /**
     * Record the events of a tick.
     *
     * @param _world - World.
     * @param events - Events.
     */
    events(_world: World, events: readonly GameEvent[]): void {
      this.calls.push(`events:${String(events.length)}`);
    }

    /**
     * Record an engine update.
     *
     * @param world - World or `null`.
     */
    engines(world: World | null): void {
      this.calls.push(world === null ? 'engines:off' : 'engines');
    }
  }

  /**
   * A session with a recording sink.
   *
   * @returns Session, input and sink.
   */
  function withSink(): { session: Session; input: ScriptedInput; sink: RecordingSink } {
    const { session, input } = setup();
    const sink = new RecordingSink();
    session.sound = sink;
    return { session, input, sink };
  }

  it('blips through the menu, confirms the start and stops the theme for the briefing', () => {
    const { session, input, sink } = withSink();
    input.queued.push('down', 'right', 'up', 'pause');
    run(session, input, 1);
    expect(sink.calls).toEqual(['ui:move', 'ui:move', 'ui:move']);
    sink.calls.length = 0;
    run(session, input, 1, 'confirm');
    expect(sink.calls).toEqual(['ui:confirm', 'music:false', 'engines:off']);
  });

  it('runs the engines and the event sounds every tick of play, and silences them on pause', () => {
    const { session, input, sink } = withSink();
    run(session, input, 1, 'confirm');
    run(session, input, BRIEFING_TICKS);
    sink.calls.length = 0;
    run(session, input, 2);
    expect(sink.calls.filter((c) => c === 'engines')).toHaveLength(2);
    expect(sink.calls.filter((c) => c.startsWith('events:'))).toHaveLength(2);
    run(session, input, 1, 'pause');
    expect(sink.calls.slice(-2)).toEqual(['music:false', 'engines:off']);
  });

  it('plays the jingle of each ending and the theme back in the menu', () => {
    const { session, input, sink } = withSink();
    run(session, input, 1, 'confirm');
    run(session, input, BRIEFING_TICKS);
    wipe(session, false);
    run(session, input, 1);
    expect(sink.calls).toContain('jingle:cleared');
    run(session, input, RESULT_TICKS + BRIEFING_TICKS);
    wipe(session, true);
    run(session, input, 1);
    expect(sink.calls).toContain('jingle:defeated');
    session.lives = 0;
    run(session, input, RESULT_TICKS);
    expect(sink.calls).toContain('jingle:gameover');
    run(session, input, 1, 'quit');
    expect(sink.calls.at(-2)).toBe('music:true');
  });

  it('switches the sound with M from any screen, and the HUD offers to switch it back', () => {
    const { session, input, sink } = withSink();
    run(session, input, 1, 'mute');
    expect(sink.calls).toEqual(['mute']);
    run(session, input, 1, 'confirm');
    run(session, input, BRIEFING_TICKS);
    expect(drawn(session).some((t) => t.endsWith('M sound on'))).toBe(true);
    run(session, input, 1, 'mute');
    expect(drawn(session).some((t) => t.endsWith('M mute'))).toBe(true);
  });
});
