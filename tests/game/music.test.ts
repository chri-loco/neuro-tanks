import { describe, expect, it } from 'vitest';

import {
  CLEARED,
  DEFEATED,
  GAME_OVER,
  hz,
  parseNotes,
  pitch,
  playScore,
  scoreBeats,
  THEME,
  VICTORY,
} from '../../src/game/music.ts';
import type { Score } from '../../src/game/music.ts';
import { Synth } from '../../src/game/synth.ts';
import { FakeAudio, FakeFilter, FakeNode } from './fake-audio.ts';

describe('pitch and hz', () => {
  it('reads note names into MIDI numbers', () => {
    expect([pitch('A4'), pitch('C#5'), pitch('Bb3'), pitch('C-1'), pitch('B9')]).toEqual([
      69, 73, 58, 0, 131,
    ]);
  });

  it('refuses what is not a note', () => {
    expect(() => pitch('H2')).toThrow('not a note: H2');
    expect(() => pitch('A')).toThrow();
  });

  it('turns MIDI numbers into equal-tempered hertz', () => {
    expect(hz(69)).toBe(440);
    expect(hz(81)).toBeCloseTo(880);
    expect(hz(60)).toBeCloseTo(261.63, 2);
  });
});

describe('parseNotes', () => {
  it('reads notes and rests with their lengths', () => {
    expect(parseNotes(' A4:.75  -:1 D5:2 ')).toEqual([
      { pitch: 69, beats: 0.75 },
      { pitch: null, beats: 1 },
      { pitch: 74, beats: 2 },
    ]);
  });

  it('refuses a missing, zero or unreadable length', () => {
    expect(() => parseNotes('A4')).toThrow('bad length in A4');
    expect(() => parseNotes('A4:0')).toThrow();
    expect(() => parseNotes('A4:x')).toThrow();
  });
});

describe('the pieces', () => {
  it.each([
    ['THEME', THEME, 32],
    ['CLEARED', CLEARED, 4],
    ['VICTORY', VICTORY, 10],
    ['DEFEATED', DEFEATED, 6],
    ['GAME_OVER', GAME_OVER, 10],
  ] as const)('%s: every voice and the drums last the same %i beats', (_name, score, beats) => {
    expect(scoreBeats(score)).toBe(beats);
    for (const voice of score.voices) {
      expect(parseNotes(voice.notes).reduce((sum, note) => sum + note.beats, 0)).toBe(beats);
    }
    if (score.drums !== undefined) {
      expect(score.drums.length / 2).toBe(beats);
    }
  });

  it('the theme has eight bars of four beats', () => {
    expect(scoreBeats(THEME)).toBe(8 * 4);
  });

  it('counts the drums when they outlast the voices', () => {
    const score: Score = {
      bpm: 120,
      voices: [{ wave: 'sine', gain: 1, notes: 'A4:1' }],
      drums: 'K---',
    };
    expect(scoreBeats(score)).toBe(2);
  });
});

describe('playScore', () => {
  it('schedules every note and drum hit, and returns when the piece ends', () => {
    const ctx = new FakeAudio();
    const synth = new Synth(ctx);
    const out = new FakeNode('bus');
    const score: Score = {
      bpm: 120,
      voices: [
        { wave: 'triangle', gain: 0.2, notes: 'A4:1 -:1 A5:1' },
        { wave: 'square', gain: 0.1, cutoff: 1000, notes: 'D3:3' },
      ],
      drums: 'KSH-x-',
    };
    const end = playScore(synth, score, 10, out);
    expect(end).toBe(11.5);
    const oscillators = ctx.oscillators();
    // A4, A5, D3, and the kick.
    expect(oscillators.map((o) => o.type)).toEqual(['triangle', 'triangle', 'square', 'sine']);
    expect(oscillators.map((o) => o.started)).toEqual([10, 11, 10, 10]);
    expect(oscillators[1]?.frequency.calls[0]).toEqual(['set', 880, 11]);
    expect(oscillators[0]?.stopped).toBeCloseTo(10 + 0.5 * 0.92 + 0.02);
    // Snare and hat are noise.
    expect(ctx.sources().map((s) => s.started)).toEqual([10.25, 10.5]);
    const filters = ctx.nodes.filter((n): n is FakeFilter => n instanceof FakeFilter);
    expect(filters.map((f) => f.type)).toEqual(['lowpass', 'bandpass', 'highpass']);
  });

  it('plays the whole theme in about 16.6 seconds', () => {
    const ctx = new FakeAudio();
    const end = playScore(new Synth(ctx), THEME, 0, new FakeNode('bus'));
    expect(end).toBeCloseTo((32 * 60) / 116);
    expect(ctx.oscillators().length).toBeGreaterThan(80);
  });
});
