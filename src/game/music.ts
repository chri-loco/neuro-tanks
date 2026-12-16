/**
 * Music: the title theme and the end-of-level jingles, written as text and played by {@link Synth}.
 *
 * @remarks
 * Every piece is original and written here note by note; nothing is sampled or downloaded. A
 * voice is a string of `NOTE:beats` tokens (`A4:.75 D5:1 -:1`, where `-` is a rest and `#`/`b`
 * are sharps and flats); drums are a string of eighth notes (`K` kick, `S` snare, `H` hat, `-`
 * rest). {@link playScore} schedules a whole piece on the audio clock and returns when it ends,
 * which is how the title theme is looped.
 *
 * @packageDocumentation
 */

import type { NodeLike, Synth } from './synth.ts';

/** One voice of a piece. */
export interface Voice {
  /** Waveform. */
  readonly wave: OscillatorType;
  /** Peak volume of each note. */
  readonly gain: number;
  /** Low-pass cutoff in hertz, or none. */
  readonly cutoff?: number;
  /** The notes, as `NOTE:beats` tokens. */
  readonly notes: string;
}

/** A piece of music. */
export interface Score {
  /** Tempo, beats per minute. */
  readonly bpm: number;
  /** The voices, played together. */
  readonly voices: readonly Voice[];
  /** Drum pattern in eighth notes, or none. */
  readonly drums?: string;
}

/** A parsed note. */
export interface Note {
  /** MIDI pitch, or `null` for a rest. */
  readonly pitch: number | null;
  /** Length in beats. */
  readonly beats: number;
}

/** Semitones above C of each note letter. */
const LETTERS = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 } as const;

/** A note letter. */
type Letter = keyof typeof LETTERS;

/**
 * MIDI pitch of a note name.
 *
 * @param name - `A4`, `C#5`, `Bb3`.
 * @returns The MIDI number (A4 = 69).
 * @throws {Error} When the name is not a note.
 */
export function pitch(name: string): number {
  const match = /^([A-G])([#b]?)(-?\d)$/.exec(name);
  if (match === null) {
    throw new Error(`not a note: ${name}`);
  }
  // The pattern guarantees a letter and an octave.
  const letter = match[1] as Letter;
  const shift = match[2] === '#' ? 1 : match[2] === 'b' ? -1 : 0;
  return 12 * (Number(match[3]) + 1) + LETTERS[letter] + shift;
}

/**
 * Frequency of a MIDI pitch, equal temperament.
 *
 * @param midi - MIDI number.
 * @returns Hertz (A4 = 440).
 */
export function hz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/**
 * Parse a voice.
 *
 * @param text - `NOTE:beats` tokens separated by spaces; `-` is a rest.
 * @returns The notes in order.
 * @throws {Error} On a malformed token or a length that is not positive.
 */
export function parseNotes(text: string): Note[] {
  return text
    .trim()
    .split(/\s+/)
    .map((token) => {
      const [name = '', length = ''] = token.split(':');
      const beats = Number(length);
      if (!(beats > 0)) {
        throw new Error(`bad length in ${token}`);
      }
      return { pitch: name === '-' ? null : pitch(name), beats };
    });
}

/**
 * Length of a piece.
 *
 * @param score - The piece.
 * @returns Beats until its last voice or drum hit ends.
 */
export function scoreBeats(score: Score): number {
  const voices = score.voices.map((voice) =>
    parseNotes(voice.notes).reduce((sum, note) => sum + note.beats, 0),
  );
  return Math.max(...voices, (score.drums?.length ?? 0) / 2);
}

/**
 * Schedule a whole piece on the audio clock.
 *
 * @param synth - The synthesizer.
 * @param score - The piece.
 * @param at - Start, audio-clock seconds.
 * @param out - Where it goes (a bus).
 * @returns When it ends, audio-clock seconds.
 */
export function playScore(synth: Synth, score: Score, at: number, out: NodeLike): number {
  const beat = 60 / score.bpm;
  for (const voice of score.voices) {
    let time = at;
    for (const note of parseNotes(voice.notes)) {
      if (note.pitch !== null) {
        synth.tone(
          {
            at: time,
            freq: hz(note.pitch),
            duration: note.beats * beat * 0.92,
            gain: voice.gain,
            wave: voice.wave,
            attack: 0.012,
            ...(voice.cutoff === undefined ? {} : { cutoff: voice.cutoff }),
          },
          out,
        );
      }
      time += note.beats * beat;
    }
  }
  const drums = score.drums ?? '';
  for (let i = 0; i < drums.length; i++) {
    const hit = drums.charAt(i);
    const time = at + (i * beat) / 2;
    if (hit === 'K') {
      synth.tone({ at: time, freq: 150, to: 45, duration: 0.16, gain: 0.5, wave: 'sine' }, out);
    } else if (hit === 'S') {
      synth.noise({ at: time, duration: 0.11, gain: 0.22, filter: 'bandpass', freq: 1800 }, out);
    } else if (hit === 'H') {
      synth.noise({ at: time, duration: 0.04, gain: 0.07, filter: 'highpass', freq: 7000 }, out);
    }
  }
  return at + scoreBeats(score) * beat;
}

/** The title theme: an eight-bar march in D major, looped while the menu is up. */
export const THEME: Score = {
  bpm: 116,
  voices: [
    {
      wave: 'square',
      gain: 0.1,
      cutoff: 2600,
      notes: [
        'A4:.75 A4:.25 D5:1 F#5:1 A5:1',
        'G5:1.5 F#5:.5 E5:1 D5:1',
        'F#5:.75 E5:.25 D5:1 B4:1 D5:1',
        'E5:2 C#5:1 A4:1',
        'A4:.75 A4:.25 D5:1 F#5:1 A5:1',
        'B5:1.5 A5:.5 G5:1 B5:1',
        'A5:.75 G5:.25 F#5:1 E5:1 C#5:1',
        'D5:3 -:1',
      ].join(' '),
    },
    {
      wave: 'triangle',
      gain: 0.08,
      notes: 'F#4:2 A4:2 B4:2 A4:2 D4:2 G4:2 C#4:2 E4:2 F#4:2 A4:2 D5:2 B4:2 C#5:2 A4:2 F#4:3 -:1',
    },
    {
      wave: 'triangle',
      gain: 0.22,
      notes: [
        'D3:1 A2:1 D3:1 A2:1',
        'G2:1 D3:1 D3:1 A2:1',
        'B2:1 F#2:1 G2:1 D3:1',
        'A2:1 E3:1 A2:1 C#3:1',
        'D3:1 A2:1 D3:1 A2:1',
        'G2:1 D3:1 G2:1 B2:1',
        'A2:1 E3:1 A2:1 A2:1',
        'D3:1 A2:1 D3:2',
      ].join(' '),
    },
  ],
  drums: 'K-S-K-SH'.repeat(7) + 'K-S-KSSS',
};

/** A level cleared: a short rising fanfare. */
export const CLEARED: Score = {
  bpm: 180,
  voices: [
    { wave: 'square', gain: 0.12, cutoff: 3000, notes: 'D5:.5 F#5:.5 A5:.5 D6:2.5' },
    { wave: 'triangle', gain: 0.09, notes: 'A4:.5 D5:.5 F#5:.5 A5:2.5' },
    { wave: 'triangle', gain: 0.22, notes: 'D3:1.5 D3:2.5' },
  ],
  drums: 'K-K-S---',
};

/** The whole campaign cleared: a longer fanfare. */
export const VICTORY: Score = {
  bpm: 150,
  voices: [
    {
      wave: 'square',
      gain: 0.12,
      cutoff: 3000,
      notes: 'A4:.5 D5:.5 F#5:.5 A5:1.5 G5:.5 B5:.5 A5:2 F#5:.5 A5:.5 D6:3',
    },
    { wave: 'triangle', gain: 0.09, notes: 'F#4:3 G4:1 F#4:2 A4:1 F#5:3' },
    { wave: 'triangle', gain: 0.22, notes: 'D3:3 G2:1 D3:2 A2:1 D3:3' },
  ],
  drums: 'K-S-K-S-K-S-K-S-K---',
};

/** The player's tank destroyed: a slow sliding fall. */
export const DEFEATED: Score = {
  bpm: 120,
  voices: [
    { wave: 'sawtooth', gain: 0.18, cutoff: 900, notes: 'A4:1 G#4:1 G4:1 F#4:3' },
    { wave: 'triangle', gain: 0.3, notes: 'D3:3 D2:3' },
  ],
};

/** No lives left: a longer descent in D minor. */
export const GAME_OVER: Score = {
  bpm: 90,
  voices: [
    {
      wave: 'sawtooth',
      gain: 0.18,
      cutoff: 800,
      notes: 'D5:1 C5:1 Bb4:1 A4:1 G4:1 F4:1 E4:1 D4:3',
    },
    { wave: 'triangle', gain: 0.3, notes: 'D3:4 Bb2:2 A2:1 D2:3' },
  ],
};
