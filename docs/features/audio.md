# Sound and music (M6)

The game has sound: a title theme, menu clicks, engines, shots, bounces, mines, explosions and a
jingle at the end of each level or run. Every sound is synthesized in the browser with the Web
Audio API; there are no audio files, and the music is written note by note in the source, so
there is nothing to license.

```mermaid
flowchart LR
    Session[src/game/session.ts] -->|ui · music · jingle · events · engines| Sink{{SoundSink}}
    Sink --> Sound[src/game/sound.ts]
    Sound --> Music[src/game/music.ts] --> Synth[src/game/synth.ts]
    Sound --> Synth
    Synth --> WebAudio[(AudioContext)]
```

## What you hear

| When                                   | Sound                                                                                    |
| -------------------------------------- | ---------------------------------------------------------------------------------------- |
| Menu up (after the first key or click) | The title theme: an eight-bar march in D major, looped (≈16.6 s at 116 bpm)              |
| Moving through the menu / starting     | A short blip / two rising notes                                                          |
| Playing                                | The player's engine (pitch and volume rise with speed); a lower drone for moving enemies |
| A shot                                 | A noise crack with a falling tone; the player's shots are louder than the enemies'       |
| A bounce / two bullets colliding       | A short high ping / a small pop                                                          |
| A mine placed / armed                  | A low thunk / two short beeps when it arms, one second later                             |
| A mine blast / a tank destroyed        | Long and short explosions (noise sweeping down plus a low thump)                         |
| The player's tank destroyed            | The explosion plus a falling wail                                                        |
| Level cleared / campaign cleared       | A short rising fanfare / a longer one                                                    |
| Destroyed / game over                  | A slow sliding fall / a longer descent in D minor                                        |

**M** switches the sound off and on, from any screen; the choice is kept in `localStorage`
(`neuro-tanks.muted`). The HUD ends with "M mute", or "M sound on" while muted.

## Modules

| Module              | Logic                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/game/synth.ts` | The primitives. `Synth.tone` plays an oscillator (square, triangle, sawtooth or sine), optionally gliding in pitch and through a low-pass filter; `Synth.noise` plays a shared one-second noise buffer through a filter that can sweep. Both use `envelope`: from silence to the peak in a few milliseconds, then an exponential decay to silence, so nothing clicks. The noise comes from a fixed linear congruential sequence (`noiseSamples`), the same on every run. The module talks to `AudioLike`, the small part of the Web Audio API it needs, so tests use a recording fake.                                                                                                                        |
| `src/game/music.ts` | The pieces as text: each voice is a string of `NOTE:beats` tokens (`A4:.75 D5:1 -:1`), drums a string of eighth notes (`K` kick, `S` snare, `H` hat). `pitch` and `hz` turn names into equal-tempered frequencies; `parseNotes` refuses malformed tokens; `playScore` schedules a whole piece on the audio clock and returns its end, which is how the theme loops without a gap. `THEME` (melody, counter-melody, bass, drums), `CLEARED`, `VICTORY`, `DEFEATED` and `GAME_OVER` are original.                                                                                                                                                                                                               |
| `src/game/sound.ts` | `SoundSink` is what the session calls; `SILENT` plays nothing (tests, GIF capture). `Sound` builds the graph on `unlock()`: a master gain (0 when muted) to the speakers, an effects bus, a music bus made anew each time the theme starts (a fading theme never overlaps a new one), and two engine drones (sawtooth through a low-pass filter) that run all the time at zero volume until the tanks move. `events` maps each engine event of a tick to a sound and beeps for mines that reached their arming age; `engines` compares each tank's position with the previous tick to get its speed. `update`, called every frame, schedules the next loop of the theme a second before the current one ends. |

The session (`src/game/session.ts`) owns the cues: a blip for each menu move and a confirm when a
run starts, the theme only in the menu, the engines and event sounds on every tick of play and
silence in any other mode, the jingle of each ending mode, and M from any screen. The entry point
(`src/game/main.ts`) plugs in a `Sound` on a real `AudioContext` (`createAudio`, `null` where the
browser has none) and `localStorage` (`storageOf`, `null` where reading it throws), and calls
`unlock` on the first key press or click.

## Why it works this way

- **Browsers keep audio suspended until a user gesture.** The theme cannot start when the page
  opens; it starts with the first key press or click while the menu is up. Before that, every
  sound call is a no-op.
- **Sounds follow the simulation's events, not the frames.** The session feeds the sink once per
  fixed tick, with the events the engine already records for the renderer, so several ticks in one
  frame still make every shot heard. The engine stays untouched and deterministic: audio lives in
  `src/game/` only.
- **The demo and the GIF.** A demo starts past the menu, so it plays no theme but has every effect
  once a key is pressed. The frame-by-frame capture used for the README GIF has no sound at all.

## Limits

- No positional audio: an enemy shot across the arena sounds as loud as one next to you (only the
  player's own shots are louder).
- The theme schedules a whole loop at once; when it fades out, those notes keep running into the
  silenced bus until their scheduled end, at most one loop later.
- Sound is verified by tests on a recording fake (what is scheduled, when, at which pitch and
  volume) and by ear; there is no automated check of how it sounds.
